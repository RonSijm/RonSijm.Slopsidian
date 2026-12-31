using System.Runtime.InteropServices;
using System.Security.Cryptography;
using Microsoft.Win32.SafeHandles;

namespace RonSijm.Slopsidian.Services;

public sealed partial class VaultService
{
    private sealed record CopyIdentity(uint Volume, uint High, uint Low);
    private sealed record CopyInput(string Path, FileStream Stream, long Length, string Version);
    private sealed record CopyOutput(string Path, string Version, DateTime Created, CopyIdentity? Identity);
    private sealed record CopyDirectory(string Path, DateTime Created, CopyIdentity? Identity);

    public async Task<CopyVaultEntryResult> CopyEntryAsync(CopyVaultEntryRequest request, CancellationToken cancellationToken = default)
    {
        await gate.WaitAsync(cancellationToken);
        var inputs = new List<CopyInput>();
        var outputs = new List<CopyOutput>();
        var created = new List<CopyDirectory>();
        string? staging = null;
        var committed = false;
        try
        {
            var root = RequireFileOperationRoot(request.Root);
            if (request.Kind is not ("file" or "folder")) { throw new VaultException("Choose a file or folder to copy."); }
            var folder = request.Kind == "folder";
            var source = Resolve(request.Path);
            var destination = Resolve(request.NewPath);
            if (folder) { RequireFolder(source); } else { RequireFileOperationFile(source); }
            if (FileOperationPathsOverlap(source, destination)) { throw new VaultException("A copy must not overlap its source or a parent folder.", StatusCodes.Status409Conflict); }
            RequireCopyDestination(destination);
            var sourcePath = FileOperationRelativePath(source);
            var destinationPath = FileOperationRelativePath(destination);
            var tree = folder ? EnumerateFolderTree(source) : new FolderTree([source], [], new FileInfo(source).Length);
            RequireCopyNames(tree);
            IReadOnlyList<FolderManifestEntry>? reviewedManifest = null;
            if (folder && (request.Manifest is not null || request.Folders is not null))
            {
                reviewedManifest = RequireManifest(request.Manifest, sourcePath);
                CompareRemovalDirectories(tree, sourcePath, request.Folders
                    ?? throw new VaultException("The reviewed copy's descendant folders are required.", StatusCodes.Status428PreconditionRequired), "copy");
            }
            if (folder && request.Version is not null || !folder && (request.Manifest is not null || request.Folders is not null)
                || !folder && request.Version is { Length: 0 })
            {
                throw new VaultException("Supply a reviewed file version or complete folder manifest and directories for this copy.", StatusCodes.Status428PreconditionRequired);
            }
            var sourceCreated = folder ? Directory.GetCreationTimeUtc(source) : File.GetCreationTimeUtc(source);
            var sourceDirectories = folder ? tree.Directories.Prepend(source).Select(ReadCopyDirectory).ToArray() : [];
            long total = 0;
            foreach (var path in tree.Files.Order(StringComparer.Ordinal))
            {
                cancellationToken.ThrowIfCancellationRequested();
                EnsureNotLinked(path);
                var stream = OpenFileOperationStream(path, false);
                try
                {
                    var fingerprint = await ReadCopyFingerprintAsync(stream, FolderOperationByteLimit - total, cancellationToken);
                    total += fingerprint.Length;
                    inputs.Add(new CopyInput(path, stream, fingerprint.Length, fingerprint.Version));
                }
                catch { await stream.DisposeAsync(); throw; }
            }
            await VerifyCopySourceAsync(source, folder, tree, inputs, sourceDirectories, sourceCreated, cancellationToken);
            // Bind the earlier client review to the actual locked source bytes, before creating any staging output.
            if (!folder && request.Version is not null && inputs[0].Version != request.Version)
            {
                throw new VaultException("The reviewed copy source changed. Review copies again; nothing was copied.", StatusCodes.Status409Conflict);
            }
            if (reviewedManifest is not null)
            {
                var expected = reviewedManifest.ToDictionary(entry => entry.Path, entry => entry.Version, StringComparer.Ordinal);
                if (inputs.Count != expected.Count || inputs.Any(input => !expected.TryGetValue(FileOperationRelativePath(input.Path), out var version) || version != input.Version))
                {
                    throw new VaultException("The reviewed copy folder changed. Review copies again; nothing was copied.", StatusCodes.Status409Conflict);
                }
                CompareRemovalDirectories(EnumerateFolderTree(source), sourcePath, request.Folders!, "copy");
            }
            var parent = Path.GetDirectoryName(destination)!;
            staging = Path.Combine(parent, ".vault-copy-" + Guid.NewGuid().ToString("N") + ".tmp");
            if (folder)
            {
                MakeCopyDirectory(staging, created);
                foreach (var directory in tree.Directories.OrderBy(path => path.Length).ThenBy(path => path, StringComparer.Ordinal))
                {
                    MakeCopyDirectory(staging + directory[source.Length..], created);
                }
            }
            foreach (var input in inputs)
            {
                var target = folder ? staging + input.Path[source.Length..] : staging;
                EnsureNotLinked(target);
                await using (var output = new FileStream(target, FileMode.CreateNew, FileAccess.ReadWrite, FileShare.Read, 65536, FileOptions.Asynchronous))
                {
                    outputs.Add(new CopyOutput(target, input.Version, File.GetCreationTimeUtc(target), null));
                    outputs[^1] = outputs[^1] with { Identity = ReadCopyIdentity(output.SafeFileHandle) };
                    input.Stream.Position = 0;
                    var buffer = new byte[65536];
                    long written = 0;
                    while (written < input.Length)
                    {
                        var count = await input.Stream.ReadAsync(buffer.AsMemory(0, (int)Math.Min(buffer.Length, input.Length - written)), cancellationToken);
                        if (count == 0) { throw new VaultException("A source file was shortened while copying. No copy was published.", StatusCodes.Status409Conflict); }
                        await output.WriteAsync(buffer.AsMemory(0, count), cancellationToken);
                        written += count;
                    }
                    if (input.Stream.Length != input.Length) { throw new VaultException("A source file grew while copying. No copy was published.", StatusCodes.Status409Conflict); }
                    await output.FlushAsync(cancellationToken);
                }
            }
            await VerifyCopySourceAsync(source, folder, tree, inputs, sourceDirectories, sourceCreated, cancellationToken);
            RequireCopyDestination(destination);
            foreach (var directory in created) { VerifyCopyDirectory(directory); }
            foreach (var output in outputs)
            {
                EnsureNotLinked(output.Path);
                await using var verify = OpenFileOperationStream(output.Path, false);
                var fingerprint = await ReadCopyFingerprintAsync(verify, FolderOperationByteLimit, cancellationToken);
                if (File.GetCreationTimeUtc(output.Path) != output.Created || fingerprint.Version != output.Version || OperatingSystem.IsWindows() && ReadCopyIdentity(verify.SafeFileHandle) != output.Identity)
                {
                    throw new VaultException("A staged copy changed before it could be published; inspect the retained copy.", StatusCodes.Status409Conflict);
                }
            }
            cancellationToken.ThrowIfCancellationRequested();
            if (folder) { Directory.Move(staging, destination); } else { File.Move(staging, destination, false); }
            committed = true;
            var copiedFiles = tree.Files.Select(path => folder ? destinationPath + FileOperationRelativePath(path)[sourcePath.Length..] : destinationPath).ToArray();
            var copiedFolders = folder ? tree.Directories.Select(path => destinationPath + FileOperationRelativePath(path)[sourcePath.Length..]).Prepend(destinationPath).ToArray() : [];
            try { return new CopyVaultEntryResult(Scan(root), sourcePath, destinationPath, folder, copiedFiles, copiedFolders); }
            catch (Exception error) { throw new VaultException("The copy was created at '" + destinationPath + "', but its inventory could not refresh. The source and copy were retained: " + error.Message, StatusCodes.Status500InternalServerError); }
        }
        catch (Exception error) when (!committed)
        {
            var failures = await CleanupCopyAsync(outputs, created);
            if (failures.Count > 0)
            {
                throw new VaultException("Copying failed (" + error.Message + "). The source was not changed. Some staged entries were changed or could not be removed; inspect '" + (staging is null ? request.NewPath : FileOperationRelativePath(staging)) + "': " + string.Join("; ", failures), StatusCodes.Status500InternalServerError);
            }
            throw;
        }
        finally
        {
            foreach (var input in inputs) { await input.Stream.DisposeAsync(); }
            gate.Release();
        }
    }

    private void RequireCopyDestination(string destination)
    {
        EnsureNotLinked(destination);
        var parent = Path.GetDirectoryName(destination)!;
        ValidateFileOperationDirectory(parent);
        if (!Directory.Exists(parent)) { throw new VaultException("Choose an existing destination folder.", StatusCodes.Status404NotFound); }
        if (Directory.EnumerateFileSystemEntries(parent).Any(path => string.Equals(Path.GetFileName(path), Path.GetFileName(destination), StringComparison.OrdinalIgnoreCase)))
        {
            throw new VaultException("A file or folder already occupies the copy destination. Nothing was overwritten.", StatusCodes.Status409Conflict);
        }
    }

    private static void RequireCopyNames(FolderTree tree)
    {
        if (tree.Bytes > FolderOperationByteLimit) { throw new VaultException("Copy operations support at most " + FolderOperationByteLimit / 1024 / 1024 + " MiB.", StatusCodes.Status413PayloadTooLarge); }
        var seen = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        if (tree.Files.Concat(tree.Directories).Any(path => !seen.Add(path))) { throw new VaultException("The source contains ambiguous paths that differ only by case.", StatusCodes.Status409Conflict); }
    }

    private static async Task<(long Length, string Version)> ReadCopyFingerprintAsync(FileStream stream, long remaining, CancellationToken cancellationToken)
    {
        if (stream.Length > remaining) { throw new VaultException("The source exceeds the supported copy byte limit.", StatusCodes.Status413PayloadTooLarge); }
        stream.Position = 0;
        using var hash = IncrementalHash.CreateHash(HashAlgorithmName.SHA256);
        var chunk = new byte[65536];
        long length = 0;
        int count;
        while ((count = await stream.ReadAsync(chunk, cancellationToken)) > 0)
        {
            length += count;
            if (length > remaining) { throw new VaultException("The source grew beyond the supported copy byte limit.", StatusCodes.Status413PayloadTooLarge); }
            hash.AppendData(chunk, 0, count);
        }
        return (length, Convert.ToHexString(hash.GetHashAndReset()).ToLowerInvariant());
    }

    private async Task VerifyCopySourceAsync(string source, bool folder, FolderTree expected, IReadOnlyList<CopyInput> inputs, IReadOnlyList<CopyDirectory> directories, DateTime created, CancellationToken cancellationToken)
    {
        EnsureNotLinked(source);
        var current = folder ? EnumerateFolderTree(source) : new FolderTree([source], [], new FileInfo(source).Length);
        RequireCopyNames(current);
        if ((folder ? Directory.GetCreationTimeUtc(source) : File.GetCreationTimeUtc(source)) != created
            || !current.Files.Order(StringComparer.Ordinal).SequenceEqual(expected.Files.Order(StringComparer.Ordinal))
            || !current.Directories.Order(StringComparer.Ordinal).SequenceEqual(expected.Directories.Order(StringComparer.Ordinal)))
        {
            throw new VaultException("The source tree changed while preparing its copy. No copy was published.", StatusCodes.Status409Conflict);
        }
        foreach (var directory in directories) { VerifyCopyDirectory(directory); }
        foreach (var input in inputs)
        {
            EnsureNotLinked(input.Path);
            using var currentFile = OpenFileOperationStream(input.Path, false);
            if (currentFile.Length != input.Length || OperatingSystem.IsWindows() && ReadCopyIdentity(currentFile.SafeFileHandle) != ReadCopyIdentity(input.Stream.SafeFileHandle)
                || !OperatingSystem.IsWindows() && (await ReadCopyFingerprintAsync(currentFile, FolderOperationByteLimit, cancellationToken)).Version != input.Version)
            {
                throw new VaultException("A source file was replaced while copying. No copy was published.", StatusCodes.Status409Conflict);
            }
        }
    }

    private static void MakeCopyDirectory(string path, List<CopyDirectory> created)
    {
        EnsureNotLinked(path);
        if (Path.Exists(path)) { throw new VaultException("A staged copy folder already exists.", StatusCodes.Status409Conflict); }
        Directory.CreateDirectory(path);
        created.Add(new CopyDirectory(path, Directory.GetCreationTimeUtc(path), null));
        created[^1] = ReadCopyDirectory(path);
    }

    private static async Task<List<string>> CleanupCopyAsync(IReadOnlyList<CopyOutput> files, IReadOnlyList<CopyDirectory> folders)
    {
        var failures = new List<string>();
        foreach (var file in files.Reverse())
        {
            try
            {
                EnsureNotLinked(file.Path);
                if (!File.Exists(file.Path)) { continue; }
                if (!OperatingSystem.IsWindows()) { throw new IOException("Handle-bound staged-copy removal is unavailable; the partial copy was retained."); }
                await using var stream = OpenFileOperationStream(file.Path, false, deletable: true);
                var fingerprint = await ReadCopyFingerprintAsync(stream, FolderOperationByteLimit, CancellationToken.None);
                if (file.Identity is null || ReadCopyIdentity(stream.SafeFileHandle) != file.Identity || File.GetCreationTimeUtc(file.Path) != file.Created || fingerprint.Version != file.Version) { throw new IOException("A newer or partial staged file was retained."); }
                var disposition = new FileDispositionInformation { DeleteFile = true };
                if (!SetFileInformationByHandle(stream.SafeFileHandle, FileDispositionInformationClass, ref disposition, (uint)Marshal.SizeOf<FileDispositionInformation>())) { throw new IOException("The owned staged file could not be removed."); }
            }
            catch (Exception error) { failures.Add(file.Path + ": " + error.Message); }
        }
        foreach (var folder in folders.Reverse())
        {
            try
            {
                EnsureNotLinked(folder.Path);
                if (!Directory.Exists(folder.Path)) { continue; }
                if (OperatingSystem.IsWindows())
                {
                    using var handle = OpenCopyDirectory(folder.Path, true);
                    if (folder.Identity is null || ReadCopyIdentity(handle) != folder.Identity || Directory.GetCreationTimeUtc(folder.Path) != folder.Created) { throw new IOException("A replacement staged folder was retained."); }
                    var disposition = new FileDispositionInformation { DeleteFile = true };
                    if (!SetFileInformationByHandle(handle, FileDispositionInformationClass, ref disposition, (uint)Marshal.SizeOf<FileDispositionInformation>())) { throw new IOException("The owned staged folder is not empty or could not be removed."); }
                }
                else
                {
                    if (Directory.GetCreationTimeUtc(folder.Path) != folder.Created) { throw new IOException("A replacement staged folder was retained."); }
                    Directory.Delete(folder.Path, false);
                }
            }
            catch (Exception error) { failures.Add(folder.Path + ": " + error.Message); }
        }
        return failures;
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct CopyFileInformation
    {
        public uint Attributes;
        public System.Runtime.InteropServices.ComTypes.FILETIME Creation, Access, Write;
        public uint Volume, SizeHigh, SizeLow, Links, IndexHigh, IndexLow;
    }
    [DllImport("kernel32.dll", SetLastError = true)]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static extern bool GetFileInformationByHandle(SafeFileHandle file, out CopyFileInformation information);
    private static CopyIdentity? ReadCopyIdentity(SafeFileHandle handle)
    {
        if (!OperatingSystem.IsWindows()) { return null; }
        if (!GetFileInformationByHandle(handle, out var information) || (information.Attributes & (uint)FileAttributes.ReparsePoint) != 0) { throw new IOException("A copy entry's handle identity could not be verified."); }
        return new CopyIdentity(information.Volume, information.IndexHigh, information.IndexLow);
    }
    private static CopyDirectory ReadCopyDirectory(string path)
    {
        EnsureNotLinked(path);
        if (!OperatingSystem.IsWindows()) { return new CopyDirectory(path, Directory.GetCreationTimeUtc(path), null); }
        using var handle = OpenCopyDirectory(path, false);
        return new CopyDirectory(path, Directory.GetCreationTimeUtc(path), ReadCopyIdentity(handle));
    }
    private static void VerifyCopyDirectory(CopyDirectory expected)
    {
        var current = ReadCopyDirectory(expected.Path);
        if (current.Created != expected.Created || current.Identity != expected.Identity) { throw new IOException("A folder in the copy operation was replaced; its newer contents were retained."); }
    }
    [DllImport("kernel32.dll", EntryPoint = "CreateFileW", CharSet = CharSet.Unicode, SetLastError = true)]
    private static extern SafeFileHandle OpenCopyDirectoryHandle(string name, uint access, uint share, IntPtr security, uint creation, uint flags, IntPtr template);
    private static SafeFileHandle OpenCopyDirectory(string path, bool remove)
    {
        var handle = OpenCopyDirectoryHandle(path, 0x80u | (remove ? 0x10000u : 0u), 7, IntPtr.Zero, 3, 0x02200000, IntPtr.Zero);
        if (handle.IsInvalid) { handle.Dispose(); throw new IOException("A copy folder could not be opened for identity verification."); }
        return handle;
    }
}
