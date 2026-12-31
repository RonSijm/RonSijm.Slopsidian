using System.ComponentModel;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.Json;

if (args.Length != 2 || !OperatingSystem.IsWindows()) throw new ArgumentException("Supply an owned Windows process specification and fresh output directory.");
var options = new JsonSerializerOptions { PropertyNamingPolicy = JsonNamingPolicy.CamelCase, PropertyNameCaseInsensitive = true };
var spec = JsonSerializer.Deserialize<Specification>(await File.ReadAllTextAsync(args[0]), options) ?? throw new InvalidDataException("Missing process spec.");
var output = Path.GetFullPath(args[1]);
var clock = Stopwatch.StartNew();
var tracked = new List<Tracked>();
await using var journal = new StreamWriter(new FileStream(Path.Combine(output, "kernel-timeline.jsonl"), FileMode.CreateNew, FileAccess.Write, FileShare.Read), new UTF8Encoding(false)) { AutoFlush = true };
async Task Emit(object value)
{
    var fields = JsonSerializer.SerializeToElement(value, options).EnumerateObject().ToDictionary(property => property.Name, property => (object?)property.Value.Clone());
    fields["observerElapsedMs"] = clock.Elapsed.TotalMilliseconds;
    fields["utc"] = DateTime.UtcNow.ToString("O");
    await journal.WriteLineAsync(JsonSerializer.Serialize(fields, options));
}
Task Save(string name, object value) => File.WriteAllTextAsync(Path.Combine(output, name), JsonSerializer.Serialize(value, options), new UTF8Encoding(false));
try
{
    foreach (var actor in spec.Actors)
    {
        if (actor.Pid <= 0 || tracked.Any(item => item.Pid == actor.Pid)) throw new InvalidDataException("Invalid or repeated owned PID.");
        var process = Process.GetProcessById(actor.Pid);
        try
        {
            // Retaining the kernel object removes PID reuse and CIM caching from exit observations.
            var handle = process.Handle;
            if (!Native.GetProcessTimes(handle, out var created, out _, out _, out _) || created <= 0) throw new Win32Exception(Marshal.GetLastWin32Error());
            var entry = new Tracked(process, handle, actor.Pid, actor.Roles, created);
            tracked.Add(entry);
            await Emit(new { kind = "attached", actor.Pid, actor.Roles, createdFileTime = entry.CreatedFileTime.ToString(), entry.CreatedUtc, identity = "retained process kernel object; GetProcessTimes creation FILETIME decimal string", waitResult = Native.WaitForSingleObject(handle, 0) });
        }
        catch { process.Dispose(); throw; }
    }
    await Save("kernel-observer-ready.json", new { status = "observing", spec.SourceFingerprint, spec.Nonce, actors = tracked.Select(actor => new { actor.Pid, actor.Roles, createdFileTime = actor.CreatedFileTime.ToString(), actor.CreatedUtc }) });
    int remaining;
    do
    {
        remaining = 0;
        foreach (var actor in tracked.Where(actor => !actor.Exited))
        {
            var result = Native.WaitForSingleObject(actor.Handle, 0);
            if (result == 0)
            {
                if (!Native.GetProcessTimes(actor.Handle, out var creation, out var exit, out _, out _) || creation != actor.CreatedFileTime) throw new Win32Exception(Marshal.GetLastWin32Error());
                if (!Native.GetExitCodeProcess(actor.Handle, out var code)) throw new Win32Exception(Marshal.GetLastWin32Error());
                actor.Exited = true;
                actor.ExitCode = code;
                actor.ExitFileTime = exit > creation ? exit : null;
                actor.ObservedExitMs = clock.Elapsed.TotalMilliseconds;
                await Emit(new { kind = "kernel-signalled", actor.Pid, actor.Roles, createdFileTime = actor.CreatedFileTime.ToString(), actor.CreatedUtc, actor.LastUnsignalledMs, actor.ObservedExitMs, actor.ExitCode, exitFileTime = actor.ExitFileTime?.ToString(), exitUtc = actor.ExitFileTime is long time ? DateTime.FromFileTimeUtc(time).ToString("O") : null, exactExitTimeAvailable = actor.ExitFileTime is not null });
            }
            else if (result == 0x102) { remaining++; actor.LastUnsignalledMs = clock.Elapsed.TotalMilliseconds; }
            else throw new Win32Exception(Marshal.GetLastWin32Error(), "Unexpected retained process wait result " + result);
        }
        if (remaining == 0) break;
        await Task.Delay(25);
    } while (clock.Elapsed.TotalSeconds < 35);
    var summary = new { status = remaining == 0 ? "all-owned-kernel-handles-signalled" : "observer-deadline-unresolved", spec.SourceFingerprint, spec.Nonce, elapsedMs = clock.Elapsed.TotalMilliseconds, actors = tracked.Select(actor => new { actor.Pid, actor.Roles, createdFileTime = actor.CreatedFileTime.ToString(), actor.CreatedUtc, actor.Exited, actor.ExitCode, exitFileTime = actor.ExitFileTime?.ToString(), actor.LastUnsignalledMs, actor.ObservedExitMs }) };
    await Emit(new { kind = "summary", summary }); await Save("kernel-observer-summary.json", summary);
    return remaining == 0 ? 0 : 2;
}
finally { foreach (var actor in tracked) actor.Process.Dispose(); }

record Actor(int Pid, string[] Roles);
record Specification(string SourceFingerprint, string Nonce, Actor[] Actors);
sealed class Tracked(Process process, nint handle, int pid, string[] roles, long createdFileTime)
{
    public Process Process { get; } = process;
    public nint Handle { get; } = handle;
    public int Pid { get; } = pid;
    public string[] Roles { get; } = roles;
    public long CreatedFileTime { get; } = createdFileTime;
    public string CreatedUtc { get; } = DateTime.FromFileTimeUtc(createdFileTime).ToString("O");
    public bool Exited { get; set; }
    public uint? ExitCode { get; set; }
    public long? ExitFileTime { get; set; }
    public double LastUnsignalledMs { get; set; }
    public double? ObservedExitMs { get; set; }
}
static class Native
{
    [DllImport("kernel32.dll", SetLastError = true)] public static extern uint WaitForSingleObject(nint handle, uint milliseconds);
    [DllImport("kernel32.dll", SetLastError = true)] [return: MarshalAs(UnmanagedType.Bool)] public static extern bool GetProcessTimes(nint handle, out long creation, out long exit, out long kernel, out long user);
    [DllImport("kernel32.dll", SetLastError = true)] [return: MarshalAs(UnmanagedType.Bool)] public static extern bool GetExitCodeProcess(nint handle, out uint exitCode);
}
