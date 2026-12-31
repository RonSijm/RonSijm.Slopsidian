using System.ComponentModel;
using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.Security.AccessControl;
using Microsoft.Win32.SafeHandles;

namespace RonSijm.Slopsidian.Services;

public sealed record PrepareAdapterOperationRequest(string Root, string Operation, string Path, string? NewPath = null, bool Recursive = false);
public sealed record CommitAdapterOperationRequest(string Root, string Token);
public sealed record AdapterOperationFile(string Path, string Version, long Size);
public sealed record AdapterOperationReview(string Root, string Token, string Operation, string Path, string? NewPath, bool Folder, IReadOnlyList<AdapterOperationFile> Files, IReadOnlyList<string> Folders);
public sealed record AdapterOperationResult(string Root, string Token, string Operation, string Path, string? NewPath, bool Folder, VaultSnapshot Snapshot, string? RecycledPath = null);

public sealed partial class VaultService
{
    private sealed record AdapterWitness(string Path, FileIdentity? Identity);
    private sealed record AdapterOperationEntry(string Path, string Full, FileIdentity Identity, string Version, long Size);
    private sealed record AdapterOperationPlan(AdapterOperationReview Review, string Epoch, string Source, string? Destination,
        IReadOnlyList<AdapterOperationEntry> Files, IReadOnlyList<AdapterWitness> Directories, IReadOnlyList<AdapterWitness> Parents, DateTime At);
    private readonly Dictionary<string, AdapterOperationPlan> adapterOperations = new(StringComparer.Ordinal);
    private string adapterOperationEpoch = Guid.NewGuid().ToString("N");
    private void RetireAdapterOperations() { adapterOperations.Clear(); adapterOperationEpoch = Guid.NewGuid().ToString("N"); }
    private static VaultException AdapterConflict(string detail) => new(detail + " Refresh the adapter paths before retrying; newer entries were retained.", StatusCodes.Status409Conflict);

    private static async Task<string> AdapterFingerprintAsync(FileStream stream, CancellationToken cancellationToken)
    {
        var length = stream.Length;
        if (length > FolderOperationByteLimit) { throw new VaultException("Adapter mutations support at most 512 MiB of file data per operation.", StatusCodes.Status413PayloadTooLarge); }
        stream.Position = 0;
        var version = Convert.ToHexStringLower(await SHA256.HashDataAsync(stream, cancellationToken));
        if (stream.Length != length || stream.Position != length) { throw AdapterConflict("An adapter file changed while it was hashed."); }
        return version;
    }

    private IReadOnlyList<AdapterWitness> AdapterOperationParents(string source, string? destination)
    {
        var paths = FileOperationDirectoryChain(Path.GetDirectoryName(source)!).Concat(destination is null ? [] : FileOperationDirectoryChain(Path.GetDirectoryName(destination)!));
        return paths.Distinct(StringComparer.Ordinal).Select(path =>
        {
            EnsureNotLinked(path);
            if (File.Exists(path)) { throw AdapterConflict("A file occupies a required adapter parent folder."); }
            return new AdapterWitness(path, Directory.Exists(path) ? AdapterIdentity(path) : null);
        }).ToArray();
    }

    private static void VerifyAdapterWitness(AdapterWitness witness)
    {
        EnsureNotLinked(witness.Path);
        if (witness.Identity is null ? Path.Exists(witness.Path) : !Directory.Exists(witness.Path) || AdapterIdentity(witness.Path) != witness.Identity)
        { throw AdapterConflict("An adapter ancestor or directory was replaced, created or removed: " + witness.Path); }
    }

    private void VerifyAdapterOperationTree(AdapterOperationPlan plan, string? relocated = null)
    {
        if (plan.Review.Operation == "mkdir") { if (Path.Exists(plan.Source)) { throw AdapterConflict("The adapter directory destination appeared after review."); } return; }
        var source = relocated ?? plan.Source;
        string Map(string path) => source + path[plan.Source.Length..];
        var tree = plan.Review.Folder ? EnumerateFolderTree(source, true) : new FolderTree([source], [], new FileInfo(source).Length);
        if (!tree.Files.ToHashSet(StringComparer.Ordinal).SetEquals(plan.Files.Select(file => Map(file.Full)))
            || !tree.Directories.Append(plan.Review.Folder ? source : "").Where(path => path.Length > 0).ToHashSet(StringComparer.Ordinal)
                .SetEquals(plan.Directories.Select(entry => Map(entry.Path)))) { throw AdapterConflict("The complete adapter tree changed after review."); }
        foreach (var directory in plan.Directories) { VerifyAdapterWitness(directory with { Path = Map(directory.Path) }); }
        foreach (var file in plan.Files)
        {
            var full = Map(file.Full);
            RequireFileOperationFile(full);
            if (AdapterIdentity(full) != file.Identity) { throw AdapterConflict("An adapter file was replaced: " + file.Path); }
        }
    }

    public async Task<AdapterOperationReview> PrepareAdapterOperationAsync(PrepareAdapterOperationRequest request, CancellationToken cancellationToken = default)
    {
        await gate.WaitAsync(cancellationToken);
        try
        {
            RequireFileOperationRoot(request.Root);
            if (!OperatingSystem.IsWindows()) { throw new VaultException("Checked native adapter mutations require the Windows host.", StatusCodes.Status501NotImplemented); }
            if (request.Operation is not ("mkdir" or "remove" or "rmdir" or "rename" or "copy" or "trash-local" or "trash-system")) { throw new VaultException("Choose a supported adapter operation."); }
            if (string.IsNullOrWhiteSpace(request.Path) || request.Path is "/" or ".") { throw new VaultException("The selected vault root cannot be mutated.", StatusCodes.Status403Forbidden); }
            var source = Resolve(request.Path, allowHidden: true);
            EnsureNotLinked(source);
            var folder = request.Operation == "mkdir" || Directory.Exists(source);
            if (request.Operation == "mkdir" && Path.Exists(source)) { throw AdapterConflict("The adapter directory destination already exists."); }
            if (!folder) { RequireFileOperationFile(source); }
            if (request.Operation == "remove" && folder || request.Operation == "rmdir" && !folder) { throw new VaultException("Use remove for files and rmdir for folders."); }
            string? destination = null;
            if (request.Operation is "rename" or "copy")
            {
                if (string.IsNullOrWhiteSpace(request.NewPath) || request.NewPath is "/" or ".") { throw new VaultException("Use a non-root adapter destination.", StatusCodes.Status403Forbidden); }
                destination = Resolve(request.NewPath, allowHidden: true);
            }
            else if (request.NewPath is not null) { throw new VaultException("This adapter operation has no destination parameter."); }
            if (request.Operation == "trash-local") { destination = Resolve(".trash/" + Guid.NewGuid().ToString("N") + "-" + Path.GetFileName(source), allowHidden: true); }
            var same = destination is not null && string.Equals(source, destination, StringComparison.OrdinalIgnoreCase);
            if (destination is not null)
            {
                EnsureNotLinked(destination);
                if (folder && !same && FileOperationPathsOverlap(source, destination)) { throw new VaultException("Adapter source and destination trees must not overlap.", StatusCodes.Status409Conflict); }
                if (Path.Exists(destination) && !(request.Operation == "rename" && same && AdapterIdentity(source) == AdapterIdentity(destination))) { throw AdapterConflict("The adapter destination already exists."); }
            }
            var parents = AdapterOperationParents(source, destination);
            var tree = request.Operation == "mkdir" ? new FolderTree([], [], 0) : folder ? EnumerateFolderTree(source, true) : new FolderTree([source], [], new FileInfo(source).Length);
            if (request.Operation == "rmdir" && !request.Recursive && (tree.Files.Count > 0 || tree.Directories.Count > 0)) { throw AdapterConflict("The adapter folder is not empty. Pass recursive to remove its reviewed contents."); }
            var directories = (folder && request.Operation != "mkdir" ? tree.Directories.Prepend(source) : []).Select(path => new AdapterWitness(path, AdapterIdentity(path))).ToArray();
            var files = new List<AdapterOperationEntry>();
            foreach (var path in tree.Files.Order(StringComparer.Ordinal))
            {
                await using var stream = OpenFileOperationStream(path, false);
                var identity = AdapterIdentity(stream.SafeFileHandle);
                files.Add(new AdapterOperationEntry(FileOperationRelativePath(path), path, identity, await AdapterFingerprintAsync(stream, cancellationToken), stream.Length));
                if (AdapterIdentity(path) != identity) { throw AdapterConflict("An adapter file was replaced while reviewing it."); }
            }
            var token = Guid.NewGuid().ToString("N");
            var review = new AdapterOperationReview(RequireRoot(), token, request.Operation, FileOperationRelativePath(source), destination is null ? null : FileOperationRelativePath(destination), folder,
                files.Select(file => new AdapterOperationFile(file.Path, file.Version, file.Size)).ToArray(), directories.Select(entry => FileOperationRelativePath(entry.Path)).ToArray());
            var plan = new AdapterOperationPlan(review, adapterOperationEpoch, source, destination, files, directories, parents, DateTime.UtcNow);
            foreach (var witness in parents) { VerifyAdapterWitness(witness); }
            VerifyAdapterOperationTree(plan);
            foreach (var key in adapterOperations.Where(pair => DateTime.UtcNow - pair.Value.At > TimeSpan.FromMinutes(10)).Select(pair => pair.Key).ToArray()) { adapterOperations.Remove(key); }
            while (adapterOperations.Count >= 32) { adapterOperations.Remove(adapterOperations.First().Key); }
            adapterOperations.Add(token, plan);
            return review;
        }
        catch (Exception exception) when (exception is IOException or UnauthorizedAccessException)
        { throw new VaultException("The adapter paths could not be reviewed: " + exception.Message, exception is UnauthorizedAccessException ? StatusCodes.Status403Forbidden : StatusCodes.Status409Conflict); }
        finally { gate.Release(); }
    }

    [DllImport("kernel32.dll", EntryPoint = "CreateFileW", CharSet = CharSet.Unicode, SetLastError = true)]
    private static extern SafeFileHandle OpenAdapterDirectory(string path, uint access, uint share, IntPtr security, uint disposition, uint flags, IntPtr template);
    [DllImport("kernel32.dll", EntryPoint = "SetFileInformationByHandle", SetLastError = true)]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static extern bool RenameAdapterHandle(SafeFileHandle file, int informationClass, IntPtr information, uint size);
    [DllImport("kernel32.dll", EntryPoint = "CreateDirectoryW", CharSet = CharSet.Unicode, SetLastError = true)]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static extern bool CreateAdapterDirectory(string path, IntPtr security);

    private static void CreateAdapterDirectoryNew(string path)
    {
        if (!CreateAdapterDirectory(path, IntPtr.Zero))
        {
            var error = Marshal.GetLastWin32Error();
            throw new VaultException("The adapter directory could not be created exclusively: " + new Win32Exception(error).Message, error == 5 ? StatusCodes.Status403Forbidden : StatusCodes.Status409Conflict);
        }
    }

    private static SafeFileHandle AdapterDirectoryHandle(string path, bool deletable)
    {
        var handle = OpenAdapterDirectory(path, 0x80u | (deletable ? 0x10000u : 0u), deletable ? 7u : 3u, IntPtr.Zero, 3, 0x02000000, IntPtr.Zero);
        if (!handle.IsInvalid) { return handle; }
        var error = Marshal.GetLastWin32Error(); handle.Dispose();
        throw new VaultException("The adapter directory could not be locked: " + new Win32Exception(error).Message, error == 5 ? StatusCodes.Status403Forbidden : StatusCodes.Status409Conflict);
    }

    private static void AdapterRenameByHandle(SafeFileHandle handle, string destination)
    {
        // FILE_RENAME_INFO has a BOOLEAN, an aligned HANDLE, a DWORD, then a variable UTF-16 filename.
        var rootOffset = IntPtr.Size;
        var lengthOffset = rootOffset + IntPtr.Size;
        var nameOffset = lengthOffset + 4;
        var bytes = System.Text.Encoding.Unicode.GetBytes(destination);
        var buffer = Marshal.AllocHGlobal(nameOffset + bytes.Length + 2);
        try
        {
            for (var index = 0; index < nameOffset; index++) { Marshal.WriteByte(buffer, index, 0); }
            Marshal.WriteInt32(buffer, lengthOffset, bytes.Length); Marshal.Copy(bytes, 0, buffer + nameOffset, bytes.Length);
            Marshal.WriteInt16(buffer, nameOffset + bytes.Length, 0);
            if (!RenameAdapterHandle(handle, 3, buffer, (uint)(nameOffset + bytes.Length + 2)))
            {
                var error = Marshal.GetLastWin32Error();
                throw new VaultException("The checked adapter entry could not be renamed: " + new Win32Exception(error).Message, error == 5 ? StatusCodes.Status403Forbidden : StatusCodes.Status409Conflict);
            }
            if (!Path.Exists(destination) || AdapterIdentity(destination) != AdapterIdentity(handle))
            { throw new VaultException("The native rename completed, but its exact destination identity could not be confirmed. Inspect source and destination before retrying: " + destination, StatusCodes.Status500InternalServerError); }
        }
        finally { Marshal.FreeHGlobal(buffer); }
    }

    private static void AdapterDeleteByHandle(SafeFileHandle handle)
    {
        var information = new FileDispositionInformation { DeleteFile = true };
        if (!SetFileInformationByHandle(handle, FileDispositionInformationClass, ref information, (uint)Marshal.SizeOf<FileDispositionInformation>()))
        {
            var error = Marshal.GetLastWin32Error();
            throw new VaultException("The checked adapter entry could not be removed: " + new Win32Exception(error).Message, error == 5 ? StatusCodes.Status403Forbidden : StatusCodes.Status409Conflict);
        }
    }

    private async Task VerifyAdapterOperationFilesAsync(AdapterOperationPlan plan, IReadOnlyDictionary<string, FileStream> streams, CancellationToken cancellationToken)
    {
        VerifyAdapterOperationTree(plan);
        foreach (var file in plan.Files)
        {
            var stream = streams[file.Full];
            if (AdapterIdentity(stream.SafeFileHandle) != file.Identity || stream.Length != file.Size || await AdapterFingerprintAsync(stream, cancellationToken) != file.Version)
            { throw AdapterConflict("An adapter file's bytes or identity changed after review: " + file.Path); }
        }
        VerifyAdapterOperationTree(plan);
    }

    public async Task<AdapterOperationResult> CommitAdapterOperationAsync(CommitAdapterOperationRequest request, CancellationToken cancellationToken = default)
    {
        await gate.WaitAsync(cancellationToken);
        var parents = new List<SafeFileHandle>();
        var streams = new Dictionary<string, FileStream>(StringComparer.Ordinal);
        var directoryHandles = new Dictionary<string, SafeFileHandle>(StringComparer.Ordinal);
        var changed = new List<string>();
        string? published = null;
        AdapterOperationPlan? plan = null;
        try
        {
            if (!OperatingSystem.IsWindows()) { throw new VaultException("Checked native adapter mutations require the Windows host.", StatusCodes.Status501NotImplemented); }
            RequireFileOperationRoot(request.Root);
            if (request.Token is null || !adapterOperations.Remove(request.Token, out plan) || plan.Review.Root != RequireRoot() || plan.Epoch != adapterOperationEpoch || DateTime.UtcNow - plan.At > TimeSpan.FromMinutes(10))
            { throw new VaultException("This adapter review is missing, expired or belongs to a previous selection. Prepare it again.", StatusCodes.Status428PreconditionRequired); }
            foreach (var witness in plan.Parents)
            {
                VerifyAdapterWitness(witness);
                if (witness.Identity is null) { continue; }
                var handle = AdapterDirectoryHandle(witness.Path, false); parents.Add(handle);
                if (AdapterIdentity(handle) != witness.Identity) { throw AdapterConflict("An adapter parent was replaced before locking it."); }
            }
            var removing = plan.Review.Operation is "remove" or "rmdir";
            var moving = plan.Review.Operation is "rename" or "trash-local" or "trash-system";
            foreach (var directory in plan.Directories)
            {
                var handle = AdapterDirectoryHandle(directory.Path, removing || moving); directoryHandles.Add(directory.Path, handle);
                if (AdapterIdentity(handle) != directory.Identity) { throw AdapterConflict("An adapter folder was replaced after review."); }
            }
            foreach (var file in plan.Files)
            {
                var share = moving && plan.Review.Folder || plan.Review.Operation == "trash-system" ? FileShare.Read | FileShare.Delete : FileShare.Read;
                var access = FileSystemRights.Read | (removing || moving && !plan.Review.Folder && plan.Review.Operation != "trash-system" ? FileSystemRights.Delete : 0);
                var stream = new FileInfo(file.Full).Create(FileMode.Open, access, share, 65536, FileOptions.Asynchronous, null);
                streams.Add(file.Full, stream);
            }
            await VerifyAdapterOperationFilesAsync(plan, streams, cancellationToken);
            cancellationToken.ThrowIfCancellationRequested();
            if (plan.Review.Operation == "mkdir")
            {
                CreateAdapterOperationParents(plan, parents, changed, cancellationToken);
                CreateAdapterDirectoryNew(plan.Source); changed.Add(plan.Source);
            }
            else if (plan.Review.Operation == "copy")
            {
                published = await CopyAdapterOperationAsync(plan, streams, parents, changed, cancellationToken);
            }
            else if (removing)
            {
                foreach (var file in plan.Files)
                {
                    VerifyAdapterOperationTreeBeforeRemoval(plan, changed);
                    AdapterDeleteByHandle(streams[file.Full].SafeFileHandle); streams[file.Full].Dispose(); changed.Add(file.Full);
                }
                foreach (var directory in plan.Directories.OrderByDescending(entry => entry.Path.Length))
                {
                    VerifyAdapterWitness(directory);
                    AdapterDeleteByHandle(directoryHandles[directory.Path]); directoryHandles[directory.Path].Dispose(); changed.Add(directory.Path);
                }
            }
            else if (plan.Review.Operation == "trash-system")
            {
                foreach (var stream in streams.Values) { stream.Dispose(); }
                foreach (var (path, handle) in directoryHandles) { if (path != plan.Source) { handle.Dispose(); } }
                var sourceIdentity = plan.Review.Folder ? plan.Directories.First(entry => entry.Path == plan.Source).Identity!.Value : plan.Files[0].Identity;
                var recycled = SystemTrash.Move(plan.Source, plan.Files.Sum(file => file.Size), sourceIdentity, _ =>
                {
                    try
                    {
                        foreach (var witness in plan.Parents) { VerifyAdapterWitness(witness); }
                        VerifyAdapterOperationTree(plan);
                        foreach (var file in plan.Files)
                        {
                            using var stream = OpenSystemTrashStream(file.Full);
                            if (AdapterIdentity(stream.SafeFileHandle) != file.Identity || AdapterFingerprintAsync(stream, CancellationToken.None).GetAwaiter().GetResult() != file.Version) { return "An adapter file changed before system trash."; }
                        }
                        return null;
                    }
                    catch (Exception exception) { return exception.Message; }
                });
                changed.Add(plan.Source);
                return new AdapterOperationResult(RequireRoot(), request.Token, plan.Review.Operation, plan.Review.Path, null, plan.Review.Folder, Scan(RequireRoot()), recycled.RecycledPath);
            }
            else
            {
                var destination = plan.Destination!;
                CreateAdapterOperationParents(plan, parents, changed, cancellationToken);
                await VerifyAdapterOperationFilesAsync(plan, streams, cancellationToken);
                var handle = plan.Review.Folder ? directoryHandles[plan.Source] : streams[plan.Source].SafeFileHandle;
                if (plan.Review.Folder)
                {
                    // Windows directory renames cannot keep descendant file/directory handles open.
                    // Keep the original root handle and parent locks, then recheck every byte after moving.
                    foreach (var stream in streams.Values) { stream.Dispose(); }
                    foreach (var (path, child) in directoryHandles) { if (path != plan.Source) { child.Dispose(); } }
                    VerifyAdapterOperationTree(plan);
                }
                var same = string.Equals(plan.Source, destination, StringComparison.OrdinalIgnoreCase);
                if (same && plan.Source != destination)
                {
                    var temporary = Path.Combine(Path.GetDirectoryName(plan.Source)!, ".slopsidian-adapter-move-" + Guid.NewGuid().ToString("N"));
                    AdapterRenameByHandle(handle, temporary); published = temporary;
                    try { AdapterRenameByHandle(handle, destination); }
                    catch
                    {
                        if (!Path.Exists(plan.Source)) { AdapterRenameByHandle(handle, plan.Source); published = null; }
                        throw;
                    }
                }
                else if (plan.Source != destination) { AdapterRenameByHandle(handle, destination); }
                published = destination;
                VerifyAdapterOperationTree(plan, destination);
                foreach (var file in plan.Files)
                {
                    if (!plan.Review.Folder)
                    {
                        if (await AdapterFingerprintAsync(streams[file.Full], cancellationToken) != file.Version) { throw new IOException("Moved adapter bytes could not be confirmed."); }
                    }
                    else
                    {
                        await using var saved = OpenFileOperationStream(destination + file.Full[plan.Source.Length..], false);
                        if (AdapterIdentity(saved.SafeFileHandle) != file.Identity || await AdapterFingerprintAsync(saved, cancellationToken) != file.Version) { throw new IOException("Moved adapter bytes could not be confirmed."); }
                    }
                }
                if (Path.Exists(plan.Source) && (!same || AdapterIdentity(plan.Source) != AdapterIdentity(handle))) { throw new IOException("A new entry appeared at the previous source path during rename."); }
            }
            if (removing && Path.Exists(plan.Source)) { throw new IOException("An entry still exists at the removed adapter source; inspect the current path."); }
            var snapshot = Scan(RequireRoot());
            return new AdapterOperationResult(RequireRoot(), request.Token, plan.Review.Operation, plan.Review.Path, plan.Review.NewPath, plan.Review.Folder, snapshot);
        }
        catch (Exception exception) when (changed.Count > 0 || published is not null)
        {
            throw new VaultException("The adapter operation changed storage but could not fully acknowledge its outcome. Do not retry blindly. Changed: " + Summarize(changed.Select(FileOperationRelativePath).ToArray())
                + ". Published or moved path: " + (published is null ? "none" : FileOperationRelativePath(published)) + ". Inspect source and destination: " + exception.Message, StatusCodes.Status500InternalServerError);
        }
        catch (Exception exception) when (exception is IOException or UnauthorizedAccessException)
        { throw new VaultException("The checked adapter operation was refused before committing: " + exception.Message, exception is UnauthorizedAccessException ? StatusCodes.Status403Forbidden : StatusCodes.Status409Conflict); }
        finally
        {
            foreach (var stream in streams.Values) { stream.Dispose(); }
            foreach (var handle in directoryHandles.Values) { handle.Dispose(); }
            foreach (var handle in parents.AsEnumerable().Reverse()) { handle.Dispose(); }
            gate.Release();
        }
    }

    private void VerifyAdapterOperationTreeBeforeRemoval(AdapterOperationPlan plan, IReadOnlyList<string> removed)
    {
        foreach (var witness in plan.Parents) { VerifyAdapterWitness(witness); }
        foreach (var directory in plan.Directories) { VerifyAdapterWitness(directory); }
        var tree = plan.Review.Folder ? EnumerateFolderTree(plan.Source, true) : new FolderTree(File.Exists(plan.Source) ? [plan.Source] : [], [], 0);
        if (!tree.Files.ToHashSet(StringComparer.Ordinal).SetEquals(plan.Files.Select(file => file.Full).Except(removed))) { throw AdapterConflict("An adapter tree changed during permanent removal."); }
        foreach (var file in plan.Files.Where(file => !removed.Contains(file.Full))) { if (AdapterIdentity(file.Full) != file.Identity) { throw AdapterConflict("An adapter file was replaced during removal."); } }
    }

    private void CreateAdapterOperationParents(AdapterOperationPlan plan, List<SafeFileHandle> locks, List<string> changed, CancellationToken cancellationToken)
    {
        foreach (var witness in plan.Parents)
        {
            cancellationToken.ThrowIfCancellationRequested();
            if (witness.Identity is not null) { VerifyAdapterWitness(witness); continue; }
            VerifyAdapterWitness(witness); CreateAdapterDirectoryNew(witness.Path); changed.Add(witness.Path);
            var handle = AdapterDirectoryHandle(witness.Path, false); locks.Add(handle);
            if (AdapterIdentity(handle) != AdapterIdentity(witness.Path)) { throw AdapterConflict("A newly created adapter parent was replaced."); }
        }
    }

    private async Task<string> CopyAdapterOperationAsync(AdapterOperationPlan plan, IReadOnlyDictionary<string, FileStream> streams, List<SafeFileHandle> parents, List<string> changed, CancellationToken cancellationToken)
    {
        if (!OperatingSystem.IsWindows()) { throw new VaultException("Checked native adapter mutations require the Windows host.", StatusCodes.Status501NotImplemented); }
        CreateAdapterOperationParents(plan, parents, changed, cancellationToken);
        var destination = plan.Destination!;
        if (Path.Exists(destination)) { throw AdapterConflict("The adapter copy destination appeared after review."); }
        var temporary = Path.Combine(Path.GetDirectoryName(destination)!, ".slopsidian-adapter-copy-" + Guid.NewGuid().ToString("N"));
        var outputs = new List<(string Path, FileIdentity Identity, string? Version)>();
        var directories = new List<(string Path, FileIdentity Identity)>();
        try
        {
            if (plan.Review.Folder)
            {
                CreateAdapterDirectoryNew(temporary); directories.Add((temporary, AdapterIdentity(temporary)));
                foreach (var entry in plan.Directories.Where(entry => entry.Path != plan.Source).OrderBy(entry => entry.Path.Length))
                {
                    var path = temporary + entry.Path[plan.Source.Length..]; CreateAdapterDirectoryNew(path); directories.Add((path, AdapterIdentity(path)));
                }
            }
            foreach (var file in plan.Files)
            {
                var path = plan.Review.Folder ? temporary + file.Full[plan.Source.Length..] : temporary;
                await using var output = new FileStream(path, FileMode.CreateNew, FileAccess.ReadWrite, FileShare.Read, 65536, FileOptions.Asynchronous);
                outputs.Add((path, AdapterIdentity(output.SafeFileHandle), null));
                var input = streams[file.Full]; input.Position = 0;
                await input.CopyToAsync(output, cancellationToken); await output.FlushAsync(cancellationToken);
                if (await AdapterFingerprintAsync(output, cancellationToken) != file.Version) { throw new IOException("An adapter staging copy did not match its original bytes."); }
                outputs[^1] = (path, outputs[^1].Identity, file.Version);
            }
            await VerifyAdapterOperationFilesAsync(plan, streams, cancellationToken);
            if (plan.Review.Folder)
            {
                using var handle = AdapterDirectoryHandle(temporary, true); AdapterRenameByHandle(handle, destination);
            }
            else
            {
                using var stream = new FileInfo(temporary).Create(FileMode.Open, FileSystemRights.Read | FileSystemRights.Delete, FileShare.Read, 65536, FileOptions.None, null);
                AdapterRenameByHandle(stream.SafeFileHandle, destination);
            }
            foreach (var output in outputs)
            {
                var path = destination + output.Path[temporary.Length..];
                await using var saved = OpenFileOperationStream(path, false);
                if (AdapterIdentity(saved.SafeFileHandle) != output.Identity || await AdapterFingerprintAsync(saved, cancellationToken) != output.Version) { throw new IOException("Published adapter copy bytes or identity could not be confirmed."); }
            }
            foreach (var directory in directories) { VerifyAdapterWitness(new AdapterWitness(destination + directory.Path[temporary.Length..], directory.Identity)); }
            await VerifyAdapterOperationFilesAsync(plan, streams, cancellationToken);
            return destination;
        }
        catch (Exception exception)
        {
            var remaining = new List<string>();
            foreach (var (path, identity, version) in outputs.AsEnumerable().Reverse())
            {
                try { if (File.Exists(path)) { if (AdapterIdentity(path) != identity || version is null) { throw new IOException("Staging file identity changed or its partial bytes are unconfirmed."); } using var stream = OpenFileOperationStream(path, false, true); if (await AdapterFingerprintAsync(stream, CancellationToken.None) != version) { throw new IOException("Staging bytes were changed externally."); } AdapterDeleteByHandle(stream.SafeFileHandle); } }
                catch { remaining.Add(path); }
            }
            foreach (var (path, identity) in directories.AsEnumerable().Reverse())
            {
                try { if (Directory.Exists(path)) { if (AdapterIdentity(path) != identity) { throw new IOException("Staging directory identity changed."); } using var handle = AdapterDirectoryHandle(path, true); AdapterDeleteByHandle(handle); } }
                catch { remaining.Add(path); }
            }
            if (Path.Exists(destination) || remaining.Count > 0) { throw new VaultException("The adapter copy may have published bytes or left staging entries. Inspect '" + FileOperationRelativePath(destination) + "' and: " + Summarize(remaining.Select(FileOperationRelativePath).ToArray()) + ". " + exception.Message, StatusCodes.Status500InternalServerError); }
            throw;
        }
    }
}
