using System.Text.Json;
using Microsoft.Win32.SafeHandles;

namespace RonSijm.Slopsidian.Services;

public sealed record VaultAdapterFile(string Root, VaultFile File, string Base64, string Version, string Identity);
public sealed record WriteAdapterFileRequest(string Root, string Path, string Base64, string? Version, string? Identity, JsonElement Options = default);

public sealed partial class VaultService
{
    private sealed record AdapterParent(string Path, FileIdentity Identity);

    private static FileIdentity AdapterIdentity(SafeFileHandle handle)
    {
        if (!OperatingSystem.IsWindows()) { throw new VaultException("Checked native adapter files require the Windows host.", StatusCodes.Status501NotImplemented); }
        return SystemTrash.IdentityOf(handle) ?? throw new VaultException("The adapter file identity could not be verified.", StatusCodes.Status409Conflict);
    }

    private static FileIdentity AdapterIdentity(string path)
    {
        EnsureNotLinked(path);
        if (!OperatingSystem.IsWindows()) { throw new VaultException("Checked native adapter files require the Windows host.", StatusCodes.Status501NotImplemented); }
        return SystemTrash.IdentityOfPath(path) ?? throw new VaultException("The adapter path changed or its identity could not be verified.", StatusCodes.Status409Conflict);
    }

    private IReadOnlyList<AdapterParent> AdapterParents(string path) => FileOperationDirectoryChain(Path.GetDirectoryName(path)!)
        .Select(parent => new AdapterParent(parent, AdapterIdentity(parent))).ToArray();

    private static void VerifyAdapterParents(IReadOnlyList<AdapterParent> parents)
    {
        foreach (var parent in parents)
        {
            if (!Directory.Exists(parent.Path) || AdapterIdentity(parent.Path) != parent.Identity)
            {
                throw new VaultException("An adapter parent folder was replaced. Reload before saving; the newer location was retained.", StatusCodes.Status409Conflict);
            }
        }
    }

    private string AdapterVersionIdentity(IReadOnlyList<AdapterParent> parents, FileIdentity file)
    {
        static string Key(FileIdentity value) => $"{value.Volume:x16}{value.IdLow:x16}{value.IdHigh:x16}";
        return Version(Utf8.GetBytes(string.Join('/', parents.Select(parent => Key(parent.Identity)).Prepend(adapterOperationEpoch).Append(Key(file)))));
    }

    private static async Task<byte[]> ReadAdapterBytesAsync(FileStream stream, CancellationToken cancellationToken)
    {
        if (stream.Length > MaximumBinaryBytes) { throw new VaultException("Adapter file transport supports at most 16 MiB.", StatusCodes.Status413PayloadTooLarge); }
        var bytes = new byte[checked((int)stream.Length)];
        await stream.ReadExactlyAsync(bytes, cancellationToken);
        if (stream.Length != bytes.Length) { throw new VaultException("The adapter file changed while reading it.", StatusCodes.Status409Conflict); }
        return bytes;
    }

    private VaultAdapterFile AdapterFile(string full, byte[] bytes, IReadOnlyList<AdapterParent> parents, FileIdentity identity) =>
        new(RequireRoot(), Describe(RequireRoot(), full), Convert.ToBase64String(bytes), Version(bytes), AdapterVersionIdentity(parents, identity));

    public async Task<VaultAdapterFile> ReadAdapterFileAsync(string root, string path, CancellationToken cancellationToken = default)
    {
        await gate.WaitAsync(cancellationToken);
        try
        {
            RequireFileOperationRoot(root);
            var full = Resolve(path, allowHidden: true);
            RequireFileOperationFile(full);
            ValidateFileOperationDirectory(Path.GetDirectoryName(full)!);
            var parents = AdapterParents(full);
            await using var stream = OpenFileOperationStream(full, false);
            var identity = AdapterIdentity(stream.SafeFileHandle);
            var bytes = await ReadAdapterBytesAsync(stream, cancellationToken);
            VerifyAdapterParents(parents);
            if (AdapterIdentity(full) != identity) { throw new VaultException("The adapter file was replaced while reading.", StatusCodes.Status409Conflict); }
            return AdapterFile(full, bytes, parents, identity);
        }
        finally { gate.Release(); }
    }

    public async Task<VaultAdapterFile> WriteAdapterFileAsync(WriteAdapterFileRequest request, bool create, CancellationToken cancellationToken = default)
    {
        var options = ParseWriteOptions(request.Options);
        byte[] bytes;
        try
        {
            if (request.Base64 is null || request.Base64.Length > ((MaximumBinaryBytes + 2) / 3) * 4) { throw new FormatException(); }
            bytes = Convert.FromBase64String(request.Base64);
            if (bytes.Length > MaximumBinaryBytes || Convert.ToBase64String(bytes) != request.Base64) { throw new FormatException(); }
        }
        catch (FormatException) { throw new VaultException("Adapter content must be canonical Base64 within 16 MiB."); }
        await gate.WaitAsync(cancellationToken);
        try
        {
            RequireFileOperationRoot(request.Root);
            var full = Resolve(request.Path, allowHidden: true);
            var parent = Path.GetDirectoryName(full)!;
            ValidateFileOperationDirectory(parent);
            byte[]? before = null;
            FileIdentity? expectedIdentity = null;
            if (create)
            {
                if (request.Version is not null || request.Identity is not null) { throw new VaultException("A new adapter file must not carry an existing version or identity."); }
                if (Path.Exists(full)) { throw new VaultException("A file or folder already exists at that path.", StatusCodes.Status409Conflict); }
            }
            else
            {
                RequireFileOperationVersion(request.Version);
                if (string.IsNullOrEmpty(request.Identity)) { throw new VaultException("Saving an adapter file requires its last-read identity.", StatusCodes.Status428PreconditionRequired); }
                RequireFileOperationFile(full);
                var previousParents = AdapterParents(full);
                await using var stream = OpenFileOperationStream(full, false);
                expectedIdentity = AdapterIdentity(stream.SafeFileHandle);
                before = await ReadAdapterBytesAsync(stream, cancellationToken);
                VerifyAdapterParents(previousParents);
                if (Version(before) != request.Version || AdapterVersionIdentity(previousParents, expectedIdentity.Value) != request.Identity)
                {
                    throw new VaultException("The adapter file or an ancestor changed on disk. Reload it before saving; existing bytes were retained.", StatusCodes.Status409Conflict);
                }
            }
            var created = new List<string>();
            CreateFileOperationDirectories(parent, created, cancellationToken);
            var parents = AdapterParents(full);
            try
            {
                await AtomicWriteAsync(full, bytes, !create, cancellationToken, before, writeOptions: options,
                    expectedIdentity: expectedIdentity, beforeCommit: () => { RequireFileOperationRoot(request.Root); VerifyAdapterParents(parents); });
            }
            catch (WritePreconditionException exception)
            {
                throw new VaultException("The adapter file changed before saving; newer bytes were retained. " + exception.Message, StatusCodes.Status409Conflict);
            }
            // Read the acknowledged location through a checked handle. A late
            // identity/metadata failure must not masquerade as an uncommitted write.
            try
            {
                VerifyAdapterParents(parents);
                await using var saved = OpenFileOperationStream(full, false);
                var savedIdentity = AdapterIdentity(saved.SafeFileHandle);
                var actual = await ReadAdapterBytesAsync(saved, cancellationToken);
                if (!actual.AsSpan().SequenceEqual(bytes)) { throw new IOException("Saved adapter bytes changed before acknowledgement."); }
                return AdapterFile(full, actual, parents, savedIdentity);
            }
            catch (Exception exception)
            {
                logger.LogError(exception, "Adapter bytes saved at {Path}, but acknowledgement failed", full);
                throw new VaultException("Adapter file bytes were saved, but their final identity or metadata could not be confirmed. Inspect the file before retrying: " + request.Path, StatusCodes.Status500InternalServerError);
            }
        }
        finally { gate.Release(); }
    }
}
