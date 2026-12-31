using System.Text;
using System.Text.Json;

namespace RonSijm.Slopsidian.Services;

public sealed record VaultAdapterText(string Root, VaultFile File, string? Content, bool HasBom, string Version, string Identity);
public sealed record WriteAdapterTextRequest(string Root, string Path, string Content, string? Version, string? Identity, JsonElement Options = default);

public sealed partial class VaultService
{
    private bool HiddenAdapterText(string full) => FileOperationRelativePath(full).Split('/').Any(segment => segment.StartsWith('.'));

    private async Task<byte[]> ReadAdapterTextBytesAsync(FileStream stream, string full, CancellationToken cancellationToken)
    {
        // Preserve the established visible text contract, which is not the 16 MiB binary/path limit.
        if (HiddenAdapterText(full)) { return await ReadAdapterBytesAsync(stream, cancellationToken); }
        if (stream.Length > Array.MaxLength) { throw new VaultException("This text file exceeds the native runtime's array capacity.", StatusCodes.Status413PayloadTooLarge); }
        var bytes = new byte[checked((int)stream.Length)];
        await stream.ReadExactlyAsync(bytes, cancellationToken);
        if (stream.Length != bytes.Length) { throw new VaultException("The adapter text file changed while reading it.", StatusCodes.Status409Conflict); }
        return bytes;
    }

    private VaultAdapterText AdapterText(string full, byte[] bytes, IReadOnlyList<AdapterParent> parents, FileIdentity identity, bool inspect)
    {
        var bom = bytes.AsSpan().StartsWith(Encoding.UTF8.Preamble);
        string? content = null;
        if (!inspect)
        {
            try { content = Utf8.GetString(bytes, bom ? 3 : 0, bytes.Length - (bom ? 3 : 0)); }
            catch (DecoderFallbackException) { throw new VaultException("The adapter file is not valid UTF-8. Use readBinary for its original bytes: " + FileOperationRelativePath(full), StatusCodes.Status422UnprocessableEntity); }
        }
        return new VaultAdapterText(RequireRoot(), Describe(RequireRoot(), full), content, bom, Version(bytes), AdapterVersionIdentity(parents, identity));
    }

    public async Task<VaultAdapterText> ReadAdapterTextAsync(string root, string path, bool inspect, CancellationToken cancellationToken = default)
    {
        await gate.WaitAsync(cancellationToken);
        try
        {
            RequireFileOperationRoot(root);
            var full = Resolve(path, allowHidden: true);
            RequireFileOperationFile(full);
            var parents = AdapterParents(full);
            await using var stream = OpenFileOperationStream(full, false);
            var identity = AdapterIdentity(stream.SafeFileHandle);
            var bytes = await ReadAdapterTextBytesAsync(stream, full, cancellationToken);
            VerifyAdapterParents(parents);
            if (AdapterIdentity(full) != identity) { throw AdapterConflict("The adapter text file was replaced while reading."); }
            return AdapterText(full, bytes, parents, identity, inspect);
        }
        finally { gate.Release(); }
    }

    public async Task<VaultAdapterText> WriteAdapterTextAsync(WriteAdapterTextRequest request, bool create, CancellationToken cancellationToken = default)
    {
        var options = ParseWriteOptions(request.Options);
        byte[] content;
        try { content = Utf8.GetBytes(request.Content ?? throw new VaultException("Adapter content must be a string.")); }
        catch (EncoderFallbackException) { throw new VaultException("Adapter content must be a valid Unicode string."); }
        await gate.WaitAsync(cancellationToken);
        try
        {
            RequireFileOperationRoot(request.Root);
            var full = Resolve(request.Path, allowHidden: true);
            var parent = Path.GetDirectoryName(full)!;
            ValidateFileOperationDirectory(parent);
            if (HiddenAdapterText(full) && content.Length > MaximumBinaryBytes) { throw new VaultException("Hidden adapter text supports at most 16 MiB including its BOM.", StatusCodes.Status413PayloadTooLarge); }
            byte[]? before = null;
            FileIdentity? expectedIdentity = null;
            if (create)
            {
                if (request.Version is not null || request.Identity is not null) { throw new VaultException("A new adapter file must not carry an existing version or identity."); }
                if (Path.Exists(full)) { throw AdapterConflict("A file or folder already exists at that path."); }
            }
            else
            {
                RequireFileOperationVersion(request.Version);
                if (string.IsNullOrEmpty(request.Identity)) { throw new VaultException("Saving adapter text requires its last-read identity.", StatusCodes.Status428PreconditionRequired); }
                RequireFileOperationFile(full);
                var previousParents = AdapterParents(full);
                await using var stream = OpenFileOperationStream(full, false);
                expectedIdentity = AdapterIdentity(stream.SafeFileHandle);
                before = await ReadAdapterTextBytesAsync(stream, full, cancellationToken);
                VerifyAdapterParents(previousParents);
                if (Version(before) != request.Version || AdapterVersionIdentity(previousParents, expectedIdentity.Value) != request.Identity) { throw AdapterConflict("The adapter text file or an ancestor changed on disk."); }
            }
            byte[] bytes = content;
            if (HiddenAdapterText(full) && bytes.Length > MaximumBinaryBytes) { throw new VaultException("Hidden adapter text supports at most 16 MiB including its BOM.", StatusCodes.Status413PayloadTooLarge); }
            CreateFileOperationDirectories(parent, [], cancellationToken);
            var parents = AdapterParents(full);
            try { await AtomicWriteAsync(full, bytes, !create, cancellationToken, before, writeOptions: options, expectedIdentity: expectedIdentity, beforeCommit: () => { RequireFileOperationRoot(request.Root); VerifyAdapterParents(parents); }); }
            catch (WritePreconditionException exception) { throw AdapterConflict("The adapter text file changed before saving. " + exception.Message); }
            try
            {
                VerifyAdapterParents(parents);
                await using var saved = OpenFileOperationStream(full, false);
                var identity = AdapterIdentity(saved.SafeFileHandle);
                var actual = await ReadAdapterTextBytesAsync(saved, full, cancellationToken);
                if (!actual.AsSpan().SequenceEqual(bytes) || AdapterIdentity(full) != identity) { throw new IOException("Saved adapter text bytes or identity changed before acknowledgement."); }
                return AdapterText(full, actual, parents, identity, false);
            }
            catch (Exception exception)
            {
                logger.LogError(exception, "Adapter text saved at {Path}, but acknowledgement failed", full);
                throw new VaultException("Adapter text was saved, but its final identity or metadata could not be confirmed. Inspect the file before retrying: " + request.Path, StatusCodes.Status500InternalServerError);
            }
        }
        finally { gate.Release(); }
    }
}
