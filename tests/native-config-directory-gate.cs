using System.Reflection;
using System.Text.Json;
using Microsoft.Extensions.Logging.Abstractions;
using RonSijm.Slopsidian.Services;

var directory = args[0];
var source = Path.Combine(directory, ".obsidian", "app.json");
var original = await File.ReadAllBytesAsync(source);
var outcomes = new List<object>();
foreach (var operation in new[] { "configuration-read", "configuration-write", "core-read", "workspace-read", "plugin-read", "appearance-read", "adapter-read", "prepare", "commit" })
{
    using var watch = new VaultWatch(NullLogger<VaultWatch>.Instance);
    var vault = new VaultService(NullLogger<VaultService>.Instance, watch);
    var before = await vault.OpenAsync(directory);
    var owner = before.ConfigurationOwner!;
    var review = await vault.PrepareConfigurationDirectoryAsync(new(directory, ".queued", owner));
    var gate = (SemaphoreSlim)typeof(VaultService).GetField("gate", BindingFlags.Instance | BindingFlags.NonPublic)!.GetValue(vault)!;
    await gate.WaitAsync();
    // Queue the real authoritative reselection first, while both tasks must wait.
    var reselection = vault.OpenAsync(directory);
    Task queued;
    using (vault.BeginConfigurationRequest(owner))
    {
        queued = operation switch
        {
            "configuration-read" => vault.ReadConfigurationAsync("app", directory),
            "configuration-write" => vault.WriteConfigurationAsync("app", new(directory, Convert.ToHexStringLower(System.Security.Cryptography.SHA256.HashData(original)), JsonSerializer.SerializeToElement(new { replaced = true }))),
            "core-read" => vault.ReadCorePluginsAsync(),
            "workspace-read" => vault.ReadWorkspaceAsync(expectedRoot: directory),
            "plugin-read" => vault.GetPluginAsync("owned"),
            "appearance-read" => vault.ReadAppearanceCssAsync(directory, ".obsidian/snippets/owned.css"),
            "adapter-read" => vault.ReadAdapterFileAsync(directory, ".obsidian/app.json"),
            "prepare" => vault.PrepareConfigurationDirectoryAsync(new(directory, ".queued", owner)),
            "commit" => vault.CommitConfigurationDirectoryAsync(new(directory, owner, review.Token)),
            _ => throw new Exception("Unknown scenario")
        };
    }
    if (reselection.IsCompleted || queued.IsCompleted) { throw new Exception("The semaphore did not hold both real operations."); }
    gate.Release();
    var after = await reselection;
    if (after.ConfigurationOwner == owner) { throw new Exception("Same-root reselection did not retire the lease."); }
    var refused = false;
    try { await queued; }
    catch (VaultException exception) when (exception.StatusCode == 409) { refused = true; }
    if (!refused) { throw new Exception("A queued old-owner operation crossed the gate: " + operation); }
    if (!(await File.ReadAllBytesAsync(source)).AsSpan().SequenceEqual(original)) { throw new Exception("A queued refusal changed saved bytes."); }
    if (Directory.Exists(Path.Combine(directory, ".queued"))) { throw new Exception("A queued refusal created the new configuration folder."); }
    outcomes.Add(new { operation, oldOwner = owner, currentOwner = after.ConfigurationOwner, refusedBeforeStorage = true });
}
Console.WriteLine(JsonSerializer.Serialize(new { status = "passed", actualServiceCases = outcomes.Count, outcomes }));
