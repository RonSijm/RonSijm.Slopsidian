using System.Diagnostics;
using System.Text;
using System.Text.Json;

if (args.Length != 2) throw new ArgumentException("Supply exact owned process spec and fresh output directory.");
var options = new JsonSerializerOptions { PropertyNamingPolicy = JsonNamingPolicy.CamelCase, PropertyNameCaseInsensitive = true };
var spec = JsonSerializer.Deserialize<Specification>(await File.ReadAllTextAsync(args[0]), options) ?? throw new InvalidDataException("Missing process spec.");
var output = Path.GetFullPath(args[1]);
var clock = Stopwatch.StartNew();
var tracked = new List<Tracked>();
await using var journal = new StreamWriter(Path.Combine(output, "process-timeline.jsonl"), false, new UTF8Encoding(false)) { AutoFlush = true };
async Task Emit(object value)
{
    var fields = JsonSerializer.SerializeToElement(value, options).EnumerateObject().ToDictionary(property => property.Name, property => (object?)property.Value.Clone());
    fields["observerElapsedMs"] = clock.Elapsed.TotalMilliseconds;
    fields["utc"] = DateTime.UtcNow.ToString("O");
    await journal.WriteLineAsync(JsonSerializer.Serialize(fields, options));
}
async Task Save(string name, object value)
{
    var path = Path.Combine(output, name);
    var temporary = path + ".writing";
    await File.WriteAllTextAsync(temporary, JsonSerializer.Serialize(value, options), new UTF8Encoding(false));
    File.Move(temporary, path);
}
try
{
    foreach (var actor in spec.Actors)
    {
        if (actor.Pid <= 0) throw new InvalidDataException("Invalid owned PID.");
        try
        {
            var process = Process.GetProcessById(actor.Pid);
            process.EnableRaisingEvents = true;
            _ = process.Handle; // Retain the exact kernel object, independently of PID reuse/CIM caching.
            var creation = process.StartTime.ToUniversalTime().ToString("O");
            tracked.Add(new Tracked(process, actor.Pid, actor.Roles, creation));
            await Emit(new { kind = "attached", actor.Pid, actor.Roles, createdUtc = creation, hasExited = process.HasExited, identity = "retained System.Diagnostics.Process kernel handle plus StartTimeUtc" });
        }
        catch (Exception error) { await Emit(new { kind = "attach-failed", actor.Pid, actor.Roles, error = error.ToString() }); }
    }
    await Save("process-observer-ready.json", new { status = "observing", spec.SourceFingerprint, actors = tracked.Select(actor => new { actor.Pid, actor.Roles, actor.CreatedUtc }) });
    int remaining;
    do
    {
        remaining = 0;
        foreach (var actor in tracked.Where(actor => !actor.Exited))
        {
            if (actor.Process.HasExited)
            {
                actor.Exited = true;
                await Emit(new { kind = "exited", actor.Pid, actor.Roles, actor.CreatedUtc, exitUtc = actor.Process.ExitTime.ToUniversalTime().ToString("O"), exitCode = actor.Process.ExitCode });
            }
            else
            {
                remaining++;
                await Emit(new { kind = "alive", actor.Pid, actor.Roles, actor.CreatedUtc });
            }
        }
        if (remaining == 0) break;
        await Task.Delay(100);
    } while (clock.Elapsed.TotalSeconds < 35);
    var summary = new { status = remaining == 0 ? "all-owned-kernel-handles-exited" : "observer-deadline-unresolved", elapsedMs = clock.Elapsed.TotalMilliseconds, actors = tracked.Select(actor => new { actor.Pid, actor.Roles, actor.CreatedUtc, actor.Exited }) };
    await Emit(new { kind = "summary", summary }); await Save("process-observer-summary.json", summary);
    return remaining == 0 ? 0 : 2;
}
finally { foreach (var actor in tracked) actor.Process.Dispose(); }

record Actor(int Pid, string[] Roles);
record Specification(string SourceFingerprint, Actor[] Actors);
sealed class Tracked(Process process, int pid, string[] roles, string createdUtc)
{
    public Process Process { get; } = process;
    public int Pid { get; } = pid;
    public string[] Roles { get; } = roles;
    public string CreatedUtc { get; } = createdUtc;
    public bool Exited { get; set; }
}
