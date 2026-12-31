using System.Security.Cryptography;
using System.Text;
using System.Text.Json;

namespace RonSijm.Slopsidian.Services;

public sealed record PrepareConfigurationDirectoryRequest(string Root, string ConfigDir, string ConfigurationOwner);
public sealed record ConfigurationDirectoryRequest(string Root, string ConfigurationOwner, string Token);
public sealed record ConfigurationDirectoryReview(string Root, string ConfigDir, string ConfigurationOwner, string Token, bool Exists);

public sealed partial class VaultService
{
    private const string DefaultConfigurationDirectory = ".obsidian";
    private string configDir = DefaultConfigurationDirectory;
    private string configurationOwner = Guid.NewGuid().ToString("N");
    private FileIdentity? configurationDirectoryIdentity;
    private readonly AsyncLocal<string?> requestConfigurationOwner = new();
    private readonly Dictionary<string, ConfigurationDirectoryPlan> configurationDirectories = new(StringComparer.Ordinal);
    private sealed record ConfigurationDirectoryEntry(string Path, bool Folder, FileIdentity Identity, string? Version);
    private sealed record ConfigurationDirectoryPlan(ConfigurationDirectoryReview Review, IReadOnlyList<ConfigurationDirectoryEntry> Entries,
        string PersistencePath, byte[]? PersistenceBytes, DateTime At);
    private sealed record ConfigurationDirectoryPreference(int Version, string Root, string ConfigDir);
    private sealed class ConfigurationRequestLease(Action release) : IDisposable { public void Dispose() => release(); }

    public IDisposable BeginConfigurationRequest(string? expectedOwner)
    {
        if (string.IsNullOrWhiteSpace(expectedOwner))
        {
            throw new VaultException("The configuration owner is required. Reload the selected vault before continuing.", StatusCodes.Status428PreconditionRequired);
        }
        var previous = requestConfigurationOwner.Value;
        requestConfigurationOwner.Value = expectedOwner;
        return new ConfigurationRequestLease(() => requestConfigurationOwner.Value = previous);
    }

    private void RequireConfigurationRequestOwner()
    {
        if (requestConfigurationOwner.Value is { } expected && !string.Equals(expected, configurationOwner, StringComparison.Ordinal))
        {
            throw ConfigurationDirectoryChanged("The selected configuration owner changed.");
        }
        if (requestConfigurationOwner.Value is not null) { RequireConfigurationDirectoryIdentity(); }
    }

    private static VaultException ConfigurationDirectoryChanged(string message) => new(message + " Reload before retrying; the previous selection was retained.", StatusCodes.Status409Conflict);

    private void RequireConfigurationDirectoryOwner(string expectedRoot, string expectedOwner)
    {
        RequireCoreRoot(expectedRoot);
        if (!string.Equals(expectedOwner, configurationOwner, StringComparison.Ordinal))
        {
            throw ConfigurationDirectoryChanged("The configuration selection changed after this request was offered.");
        }
    }

    private void RequireConfigurationDirectoryIdentity()
    {
        if (root is null || configurationDirectoryIdentity is null || !OperatingSystem.IsWindows()) { return; }
        var path = Path.Combine(root, configDir);
        EnsureNotLinked(path);
        if (!Directory.Exists(path) || SystemTrash.IdentityOfPath(path) != configurationDirectoryIdentity)
        { throw ConfigurationDirectoryChanged("The selected configuration folder was removed or physically replaced."); }
    }

    private static string ValidateConfigurationDirectoryName(string? value)
    {
        if (value == "") { return DefaultConfigurationDirectory; }
        if (value is null || value.Length is < 2 or > 255 || value[0] != '.' || value is "." or ".."
            || value.EndsWith('.') || value.EndsWith(' ') || value.Any(character => char.IsControl(character) || "*\"\\/<>:|?".Contains(character)))
        {
            throw new VaultException("Use a hidden configuration folder name starting with a dot, without separators, invalid filename characters or trailing dots/spaces.");
        }
        for (var index = 0; index < value.Length; index++)
        {
            if (char.IsHighSurrogate(value[index])) { if (++index >= value.Length || !char.IsLowSurrogate(value[index])) { throw new VaultException("The configuration folder name must contain valid Unicode text."); } }
            else if (char.IsLowSurrogate(value[index])) { throw new VaultException("The configuration folder name must contain valid Unicode text."); }
        }
        return value;
    }

    private string ConfigurationDirectoryPath(string? directory = null, string? selected = null)
    {
        var parent = directory ?? RequireRoot();
        if (selected is null && (directory is null || string.Equals(directory, root, StringComparison.Ordinal))) { RequireConfigurationDirectoryIdentity(); }
        var path = Path.Combine(parent, selected ?? configDir);
        EnsureNotLinked(parent); EnsureNotLinked(path);
        if (File.Exists(path)) { throw ConfigurationDirectoryChanged("A file occupies the selected configuration folder."); }
        return path;
    }

    private static void EnsureOrdinaryDirectoryChain(string directory)
    {
        for (var current = directory; current is not null; current = Path.GetDirectoryName(current))
        {
            EnsureNotLinked(current);
            if (File.Exists(current)) { throw ConfigurationDirectoryChanged("A profile folder was replaced by a file."); }
        }
    }

    private static string? ConfigurationPreferencePath(string directory, bool required)
    {
        var profile = Environment.GetEnvironmentVariable("SLOPSIDIAN_PROFILE");
        if (string.IsNullOrWhiteSpace(profile))
        {
            if (required) { throw new VaultException("This native host has no owned application profile for configuration-folder persistence. Relaunch through the desktop launcher.", StatusCodes.Status501NotImplemented); }
            return null;
        }
        if (!Path.IsPathFullyQualified(profile)) { throw new VaultException("The application profile must be an absolute ordinary directory.", StatusCodes.Status409Conflict); }
        profile = Path.TrimEndingDirectorySeparator(Path.GetFullPath(profile));
        EnsureOrdinaryDirectoryChain(profile);
        if (!Directory.Exists(profile)) { throw new VaultException("The owned application profile is unavailable.", StatusCodes.Status409Conflict); }
        var inside = Path.GetRelativePath(directory, profile);
        if (inside == "." || !Path.IsPathRooted(inside) && inside != ".." && !inside.StartsWith(".." + Path.DirectorySeparatorChar, StringComparison.Ordinal))
        {
            throw new VaultException("Configuration-folder preferences require an application profile outside the selected vault.", StatusCodes.Status409Conflict);
        }
        var identity = OperatingSystem.IsWindows() ? directory.ToUpperInvariant() : directory;
        var folder = Path.Combine(profile, "configuration-directories");
        EnsureOrdinaryDirectoryChain(folder);
        var path = Path.Combine(folder, Convert.ToHexStringLower(SHA256.HashData(Utf8.GetBytes(identity))) + ".json");
        EnsureNotLinked(path);
        if (Directory.Exists(path)) { throw ConfigurationDirectoryChanged("The configuration preference path is a folder."); }
        return path;
    }

    private static ConfigurationDirectoryPreference? ParseConfigurationPreference(byte[]? bytes, string directory)
    {
        if (bytes is null) { return null; }
        ConfigurationDirectoryPreference? value;
        try { value = JsonSerializer.Deserialize<ConfigurationDirectoryPreference>(bytes, WorkspaceJson); }
        catch (JsonException) { throw new VaultException("The configuration-folder preference is invalid JSON; its bytes were retained.", StatusCodes.Status422UnprocessableEntity); }
        if (value is null || value.Version != 1 || !string.Equals(value.Root, directory, OperatingSystem.IsWindows() ? StringComparison.OrdinalIgnoreCase : StringComparison.Ordinal))
        {
            throw new VaultException("The configuration-folder preference does not belong to this vault; its bytes were retained.", StatusCodes.Status409Conflict);
        }
        return value with { ConfigDir = ValidateConfigurationDirectoryName(value.ConfigDir) };
    }

    private static async Task<string> ReadConfigurationDirectorySelectionAsync(string directory, CancellationToken cancellationToken)
    {
        var path = ConfigurationPreferencePath(directory, false);
        var bytes = path is null ? null : await ReadSharedAsync(path, cancellationToken);
        return ParseConfigurationPreference(bytes, directory)?.ConfigDir ?? DefaultConfigurationDirectory;
    }

    private static async Task<IReadOnlyList<ConfigurationDirectoryEntry>> ConfigurationDirectoryEntriesAsync(string path, CancellationToken cancellationToken, List<IDisposable>? leases = null)
    {
        EnsureNotLinked(path);
        if (File.Exists(path)) { throw ConfigurationDirectoryChanged("A file occupies the reviewed configuration folder."); }
        if (!Directory.Exists(path)) { return []; }
        var owned = leases is null;
        leases ??= [];
        try
        {
            var entries = new List<ConfigurationDirectoryEntry>();
            var directories = new Stack<string>(); directories.Push(path);
            long bytes = 0;
            while (directories.TryPop(out var folder))
            {
                cancellationToken.ThrowIfCancellationRequested();
                EnsureNotLinked(folder);
                leases.Add(OpenCommunityDirectory(folder));
                entries.Add(new ConfigurationDirectoryEntry(Path.GetRelativePath(path, folder), true, AdapterIdentity(folder), null));
                foreach (var child in Directory.EnumerateFileSystemEntries(folder).Order(StringComparer.Ordinal))
                {
                    EnsureNotLinked(child);
                    if (Directory.Exists(child)) { directories.Push(child); }
                    else
                    {
                        var stream = OpenCommunityFile(child);
                        leases.Add(stream);
                        bytes += stream.Length;
                        if (bytes > FolderOperationByteLimit) { throw new VaultException("Configuration-folder review supports at most 512 MiB of stored data.", StatusCodes.Status413PayloadTooLarge); }
                        var version = Convert.ToHexStringLower(await SHA256.HashDataAsync(stream, cancellationToken));
                        entries.Add(new ConfigurationDirectoryEntry(Path.GetRelativePath(path, child), false, AdapterIdentity(stream.SafeFileHandle), version));
                    }
                    if (entries.Count + directories.Count > 65536) { throw new VaultException("Configuration-folder review supports at most 65,536 entries.", StatusCodes.Status413PayloadTooLarge); }
                }
            }
            return entries.OrderBy(entry => entry.Path, StringComparer.Ordinal).ToArray();
        }
        finally { if (owned) { for (var index = leases.Count - 1; index >= 0; index--) { leases[index].Dispose(); } } }
    }

    private async Task ValidateConfigurationDirectoryBootAsync(string selectedDirectory, CancellationToken cancellationToken)
    {
        // Read the offered directory explicitly. Do not publish it as the active
        // selection, or write/migrate its documents, merely to validate startup.
        var app = await ReadCoreDocumentAsync("app", cancellationToken, selectedDirectory);
        ValidateConfigurationData(JsonSerializer.SerializeToElement(app.Values));
        _ = await CoreSnapshotAsync(cancellationToken, selectedDirectory);

        var path = CorePath("vault-dotnet-workspace", selectedDirectory);
        if (File.Exists(path))
        {
            var json = await File.ReadAllTextAsync(path, cancellationToken);
            var layout = JsonSerializer.Deserialize<WorkspaceLayout>(json, WorkspaceJson);
            if (layout is null) { throw new VaultException("The saved workspace must contain a layout.", StatusCodes.Status422UnprocessableEntity); }
            ValidateWorkspace(layout);
        }
    }

    public async Task<ConfigurationDirectoryReview> PrepareConfigurationDirectoryAsync(PrepareConfigurationDirectoryRequest request, CancellationToken cancellationToken = default)
    {
        var selected = ValidateConfigurationDirectoryName(request.ConfigDir);
        var leases = new List<IDisposable>();
        await gate.WaitAsync(cancellationToken);
        try
        {
            RequireConfigurationDirectoryOwner(request.Root, request.ConfigurationOwner);
            if (!OperatingSystem.IsWindows()) { throw new VaultException("Handle-guarded configuration-folder changes require the Windows native host.", StatusCodes.Status501NotImplemented); }
            var directory = RequireRoot();
            using var rootLease = OpenCommunityDirectory(directory);
            var persistencePath = ConfigurationPreferencePath(directory, true)!;
            var persistenceBytes = await ReadSharedAsync(persistencePath, cancellationToken);
            _ = ParseConfigurationPreference(persistenceBytes, directory);
            var target = ConfigurationDirectoryPath(directory, selected);
            var entries = await ConfigurationDirectoryEntriesAsync(target, cancellationToken, leases);
            await ValidateConfigurationDirectoryBootAsync(selected, cancellationToken);
            _ = Scan(directory, selected, configurationOwner);
            var review = new ConfigurationDirectoryReview(directory, selected, configurationOwner, Guid.NewGuid().ToString("N"), entries.Count > 0);
            foreach (var key in configurationDirectories.Where(entry => DateTime.UtcNow - entry.Value.At > TimeSpan.FromMinutes(10)).Select(entry => entry.Key).ToArray()) { configurationDirectories.Remove(key); }
            if (configurationDirectories.Count >= 64) { throw ConfigurationDirectoryChanged("Too many configuration-folder reviews are pending."); }
            configurationDirectories.Add(review.Token, new ConfigurationDirectoryPlan(review, entries, persistencePath, persistenceBytes, DateTime.UtcNow));
            return review;
        }
        finally
        {
            for (var index = leases.Count - 1; index >= 0; index--) { leases[index].Dispose(); }
            gate.Release();
        }
    }

    public async Task<object> CancelConfigurationDirectoryAsync(ConfigurationDirectoryRequest request, CancellationToken cancellationToken = default)
    {
        if (string.IsNullOrEmpty(request.Token)) { throw new VaultException("A configuration-folder review token is required."); }
        await gate.WaitAsync(cancellationToken);
        try
        {
            RequireConfigurationDirectoryOwner(request.Root, request.ConfigurationOwner);
            if (!configurationDirectories.Remove(request.Token, out var plan) || plan.Review.Root != request.Root || plan.Review.ConfigurationOwner != request.ConfigurationOwner)
            { throw ConfigurationDirectoryChanged("The configuration-folder review is absent, foreign or already consumed."); }
            return new { cancelled = true };
        }
        finally { gate.Release(); }
    }

    public async Task<VaultSnapshot> CommitConfigurationDirectoryAsync(ConfigurationDirectoryRequest request, CancellationToken cancellationToken = default)
    {
        if (string.IsNullOrEmpty(request.Token)) { throw new VaultException("A configuration-folder review token is required."); }
        var leases = new List<IDisposable>();
        await gate.WaitAsync(cancellationToken);
        try
        {
            RequireConfigurationDirectoryOwner(request.Root, request.ConfigurationOwner);
            if (!configurationDirectories.Remove(request.Token, out var plan) || plan.Review.Root != request.Root || plan.Review.ConfigurationOwner != request.ConfigurationOwner || DateTime.UtcNow - plan.At > TimeSpan.FromMinutes(10))
            { throw ConfigurationDirectoryChanged("The configuration-folder review is absent, retired, expired or already consumed."); }
            var directory = RequireRoot();
            leases.Add(OpenCommunityDirectory(directory));
            var target = ConfigurationDirectoryPath(directory, plan.Review.ConfigDir);
            var entries = await ConfigurationDirectoryEntriesAsync(target, cancellationToken, leases);
            if (!entries.SequenceEqual(plan.Entries)) { throw ConfigurationDirectoryChanged("The reviewed configuration folder changed before relaunch."); }
            await ValidateConfigurationDirectoryBootAsync(plan.Review.ConfigDir, cancellationToken);
            var persistencePath = ConfigurationPreferencePath(directory, true)!;
            if (persistencePath != plan.PersistencePath) { throw ConfigurationDirectoryChanged("The application profile changed before relaunch."); }
            var parent = Path.GetDirectoryName(persistencePath)!;
            Directory.CreateDirectory(parent);
            EnsureOrdinaryDirectoryChain(parent);
            leases.Add(OpenCommunityDirectory(Path.GetDirectoryName(parent)!));
            leases.Add(OpenCommunityDirectory(parent));
            var lockPath = persistencePath + ".lock";
            EnsureNotLinked(lockPath);
            FileStream persistenceLock;
            try { persistenceLock = new FileStream(lockPath, FileMode.OpenOrCreate, FileAccess.ReadWrite, FileShare.None); }
            catch (IOException) { throw ConfigurationDirectoryChanged("Another application is changing this vault's configuration preference."); }
            leases.Add(persistenceLock);
            var previous = await ReadSharedAsync(persistencePath, cancellationToken);
            if (previous is null ? plan.PersistenceBytes is not null : plan.PersistenceBytes is null || !previous.AsSpan().SequenceEqual(plan.PersistenceBytes))
            { throw ConfigurationDirectoryChanged("The saved configuration preference changed after review."); }
            if (!plan.Review.Exists)
            {
                CreateAdapterDirectoryNew(target);
                leases.Add(OpenCommunityDirectory(target));
            }
            RequireConfigurationDirectoryOwner(request.Root, request.ConfigurationOwner);
            var nextOwner = Guid.NewGuid().ToString("N");
            var nextIdentity = AdapterIdentity(target);
            var snapshot = Scan(directory, plan.Review.ConfigDir, nextOwner);
            var bytes = JsonSerializer.SerializeToUtf8Bytes(new ConfigurationDirectoryPreference(1, directory, plan.Review.ConfigDir), WorkspaceJson);
            var temporary = persistencePath + "." + Guid.NewGuid().ToString("N") + ".tmp";
            try
            {
                await File.WriteAllBytesAsync(temporary, bytes, cancellationToken);
                EnsureOrdinaryDirectoryChain(parent); EnsureNotLinked(persistencePath);
                RequireConfigurationDirectoryOwner(request.Root, request.ConfigurationOwner);
                var latest = await ReadSharedAsync(persistencePath, cancellationToken);
                if (latest is null ? previous is not null : previous is null || !latest.AsSpan().SequenceEqual(previous))
                { throw ConfigurationDirectoryChanged("The saved configuration preference changed while committing."); }
                if (previous is null) { File.Move(temporary, persistencePath); }
                else { File.Replace(temporary, persistencePath, null); }
            }
            finally { if (File.Exists(temporary)) { File.Delete(temporary); } }
            configDir = plan.Review.ConfigDir;
            configurationDirectoryIdentity = nextIdentity;
            configurationDirectories.Clear(); configurationOwner = nextOwner;
            RetireAdapterOperations();
            return snapshot;
        }
        finally
        {
            for (var index = leases.Count - 1; index >= 0; index--) { leases[index].Dispose(); }
            gate.Release();
        }
    }
}
