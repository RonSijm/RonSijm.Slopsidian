using System.Security.Cryptography;
using System.Text;
using System.Text.Json;

namespace RonSijm.Slopsidian.Services;

public sealed partial class VaultService
{
    private sealed record TrashItemTicket(string Root, VaultTrashItem Entry, FileIdentity RootId, FileIdentity TrashId, FileIdentity EntryId, DateTime Created, long Sequence);
    private sealed record TrashItemSnapshot(VaultTrashItemInspection Inspection, Dictionary<string, FileIdentity> Identities);
    private sealed class TrashItemsReviewState(string root, string folder, FileIdentity rootId, FileIdentity folderId, Dictionary<string, (TrashItemTicket Ticket, TrashItemSnapshot Snapshot, VaultTrashItemReviewItem Item)> items, long sequence)
    {
        public readonly string Root = root, Folder = folder;
        public readonly FileIdentity RootId = rootId, FolderId = folderId;
        public readonly DateTime Created = DateTime.UtcNow;
        public readonly long Sequence = sequence;
        public readonly Dictionary<string, (TrashItemTicket Ticket, TrashItemSnapshot Snapshot, VaultTrashItemReviewItem Item)> Items = items;
        public readonly HashSet<string> Used = new(StringComparer.Ordinal);
        public bool Retired;
    }
    private readonly Dictionary<string, TrashItemTicket> trashItemTickets = new(StringComparer.Ordinal);
    private readonly Dictionary<string, TrashItemsReviewState> trashItemReviews = new(StringComparer.Ordinal);
    private long trashItemOrder;

    private void PruneTrashItems()
    {
        var cutoff = DateTime.UtcNow.AddMinutes(-10);
        foreach (var key in trashItemTickets.Where(p => p.Value.Created < cutoff).Select(p => p.Key).ToArray()) trashItemTickets.Remove(key);
        foreach (var key in trashItemReviews.Where(p => p.Value.Created < cutoff).Select(p => p.Key).ToArray()) trashItemReviews.Remove(key);
        foreach (var key in trashItemTickets.OrderBy(p => p.Value.Sequence).Take(Math.Max(0, trashItemTickets.Count - 4096)).Select(p => p.Key).ToArray()) trashItemTickets.Remove(key);
        foreach (var key in trashItemReviews.OrderBy(p => p.Value.Sequence).Take(Math.Max(0, trashItemReviews.Count - 128)).Select(p => p.Key).ToArray()) trashItemReviews.Remove(key);
    }
    private TrashItemTicket RequireTrashItem(string root, string path, string token)
    {
        PruneTrashItems();
        if (string.IsNullOrEmpty(token) || string.IsNullOrEmpty(path) || !trashItemTickets.TryGetValue(token, out var ticket) || ticket.Root != root || ticket.Entry.Path != path) throw TrashChanged("This trash item is expired, foreign or no longer the listed item.");
        return ticket;
    }
    private void CheckTrashItemRoots(TrashItemTicket ticket)
    {
        if (RequireFileOperationRoot(ticket.Root) != ticket.Root || TrashIdentity(ticket.Root) != ticket.RootId || TrashIdentity(Path.Combine(ticket.Root, ".trash")) != ticket.TrashId)
            throw TrashChanged("The selected vault or its trash folder was replaced.");
    }
    public async Task<VaultTrashItemListing> ListTrashItemsAsync(string? expectedRoot, CancellationToken cancellationToken = default)
    {
        await gate.WaitAsync(cancellationToken);
        try
        {
            var root = RequireFileOperationRoot(expectedRoot); var rootId = TrashIdentity(root); PruneTrashItems();
            var trash = Path.Combine(root, ".trash"); EnsureNotLinked(trash);
            if (!Path.Exists(trash)) return new(root, [], 0, true, MaximumBinaryBytes, FolderOperationByteLimit);
            ValidateFileOperationDirectory(trash);
            if (!Directory.Exists(trash)) throw TrashChanged("The vault .trash path is not a folder.");
            var trashId = TrashIdentity(trash); var entries = new List<VaultTrashItem>(); var names = new HashSet<string>(StringComparer.OrdinalIgnoreCase); var ignored = 0; var count = 0;
            foreach (var path in Directory.EnumerateFileSystemEntries(trash))
            {
                cancellationToken.ThrowIfCancellationRequested();
                if (++count > 4096) throw new VaultException("Vault trash has more than 4096 root entries; no entries were changed.", StatusCodes.Status413PayloadTooLarge);
                var name = Path.GetFileName(path);
                if (!names.Add(name)) throw TrashChanged("Vault trash contains ambiguous case-insensitive names.");
                var attributes = File.GetAttributes(path);
                if ((attributes & FileAttributes.ReparsePoint) != 0) { ignored++; continue; }
                try { _ = Resolve(name); } catch (VaultException) { ignored++; continue; }
                var folder = (attributes & FileAttributes.Directory) != 0;
                var size = folder ? (long?)null : new FileInfo(path).Length;
                if (size > FolderOperationByteLimit) { ignored++; continue; }
                if (entries.Count >= 500) throw new VaultException("Vault trash contains more than 500 available files/folders; no entries were changed.", StatusCodes.Status413PayloadTooLarge);
                var mtime = new DateTimeOffset(File.GetLastWriteTimeUtc(path)).ToUnixTimeMilliseconds();
                var entry = new VaultTrashItem(".trash/" + name, name, folder ? "folder" : "file", size, mtime, Guid.NewGuid().ToString("N"));
                trashItemTickets[entry.Token] = new(root, entry, rootId, trashId, TrashIdentity(path), DateTime.UtcNow, ++trashItemOrder); entries.Add(entry);
            }
            PruneTrashItems();
            return new(root, entries.OrderBy(e => e.Name, StringComparer.OrdinalIgnoreCase).ThenBy(e => e.Name, StringComparer.Ordinal).ToArray(), ignored, true, MaximumBinaryBytes, FolderOperationByteLimit);
        }
        finally { gate.Release(); }
    }

    private async Task<TrashItemSnapshot> CaptureTrashItemAsync(TrashItemTicket ticket, CancellationToken cancellationToken, string? movedTo = null)
    {
        CheckTrashItemRoots(ticket);
        var itemPath = movedTo ?? ticket.Entry.Path; var source = Resolve(itemPath, true); var folder = ticket.Entry.Kind == "folder";
        if (TrashIdentity(source) != ticket.EntryId || Directory.Exists(source) != folder) throw TrashChanged("The listed trash file or folder was replaced.");
        if (movedTo is null && new DateTimeOffset(File.GetLastWriteTimeUtc(source)).ToUnixTimeMilliseconds() != ticket.Entry.Mtime) throw TrashChanged("The listed trash item changed.");
        var tree = folder ? EnumerateFolderTree(source) : new FolderTree([source], [], new FileInfo(source).Length);
        if (tree.Bytes > FolderOperationByteLimit) throw new VaultException("Trash recovery supports at most 512 MiB per reviewed batch.", StatusCodes.Status413PayloadTooLarge);
        var ids = new Dictionary<string, FileIdentity>(StringComparer.Ordinal) { [""] = ticket.EntryId };
        var names = new HashSet<string>(StringComparer.OrdinalIgnoreCase); var files = new List<VaultTrashFileVersion>(); var stamps = new Dictionary<string, (long Size, long Mtime)>();
        foreach (var directory in tree.Directories)
        {
            var suffix = directory[source.Length..];
            if (!names.Add(suffix)) throw TrashChanged("The tree contains ambiguous names.");
            ids[suffix] = TrashIdentity(directory);
        }
        string? content = null; var hasBom = false;
        foreach (var path in tree.Files.Order(StringComparer.Ordinal))
        {
            cancellationToken.ThrowIfCancellationRequested();
            RequireFileOperationFile(path);
            var suffix = path[source.Length..];
            if (!names.Add(suffix)) throw TrashChanged("The tree contains ambiguous names.");
            var identity = TrashIdentity(path);
            await using var stream = OpenFileOperationStream(path, false);
            if (SystemTrash.IdentityOf(stream.SafeFileHandle) != identity) throw TrashChanged("A file was replaced while its checked handle opened.");
            var length = stream.Length; var mtime = File.GetLastWriteTimeUtc(stream.SafeFileHandle).Ticks;
            if (!folder && length != ticket.Entry.Size) throw TrashChanged("The listed trash file size changed.");
            var version = Convert.ToHexStringLower(await SHA256.HashDataAsync(stream, cancellationToken));
            ids[suffix] = identity; stamps[path] = (length, mtime);
            files.Add(new(FileOperationRelativePath(path), version, length));
            if (!folder && length <= TrashRecoveryBytes && Path.GetExtension(path).Equals(".md", StringComparison.OrdinalIgnoreCase))
            {
                var bytes = await ReadFileOperationBytesAsync(stream, cancellationToken);
                try { var document = Document(path, bytes); content = document.Content; hasBom = document.HasBom; }
                catch (DecoderFallbackException) { /* Exact bytes remain available as a binary file. */ }
            }
        }
        var folders = tree.Directories.Select(FileOperationRelativePath).Order(StringComparer.Ordinal).ToArray();
        var after = folder ? EnumerateFolderTree(source) : new FolderTree([source], [], new FileInfo(source).Length);
        if (!after.Files.Order(StringComparer.Ordinal).SequenceEqual(tree.Files.Order(StringComparer.Ordinal), StringComparer.Ordinal)
            || !after.Directories.Order(StringComparer.Ordinal).SequenceEqual(tree.Directories.Order(StringComparer.Ordinal), StringComparer.Ordinal)) throw TrashChanged("The complete trash tree changed while inspecting.");
        foreach (var pair in ids) if (TrashIdentity(source + pair.Key) != pair.Value) throw TrashChanged("A file or empty folder identity changed while inspecting.");
        foreach (var pair in stamps) { var info = new FileInfo(pair.Key); if (info.Length != pair.Value.Size || info.LastWriteTimeUtc.Ticks != pair.Value.Mtime) throw TrashChanged("Trash bytes changed while inspecting."); }
        CheckTrashItemRoots(ticket);
        var fingerprint = folder ? Version(Encoding.UTF8.GetBytes(JsonSerializer.Serialize(new
        {
            Files = files.Select(f => new { Path = f.Path[itemPath.Length..], f.Version, f.Size }),
            Folders = folders.Select(p => p[itemPath.Length..])
        }))) : files[0].Version;
        return new(new(ticket.Root, ticket.Entry, fingerprint, files, folders, content, hasBom), ids);
    }
    private static void CompareTrashItem(TrashItemSnapshot expected, TrashItemSnapshot actual)
    {
        if (expected.Inspection.Version != actual.Inspection.Version || expected.Identities.Count != actual.Identities.Count
            || expected.Identities.Any(p => !actual.Identities.TryGetValue(p.Key, out var id) || id != p.Value)) throw TrashChanged("The reviewed trash bytes, directory list or physical identities changed.");
    }
    public async Task<VaultTrashItemInspection> InspectTrashItemAsync(string? expectedRoot, string path, string token, CancellationToken cancellationToken = default)
    {
        await gate.WaitAsync(cancellationToken);
        try { var root = RequireFileOperationRoot(expectedRoot); return (await CaptureTrashItemAsync(RequireTrashItem(root, path, token), cancellationToken)).Inspection; }
        finally { gate.Release(); }
    }
    public async Task<VaultTrashItemCopy> CopyTrashItemAsync(string? expectedRoot, string path, string token, string version, CancellationToken cancellationToken = default)
    {
        await gate.WaitAsync(cancellationToken);
        try
        {
            var root = RequireFileOperationRoot(expectedRoot); var ticket = RequireTrashItem(root, path, token);
            if (ticket.Entry.Kind != "file") throw new VaultException("Download copy applies to a single file; folder originals remain in trash.", StatusCodes.Status400BadRequest);
            if (ticket.Entry.Size > MaximumBinaryBytes) throw new VaultException("Exact copy downloads support files up to 16 MiB. Native reviewed restoration supports larger trees.", StatusCodes.Status413PayloadTooLarge);
            var inspected = await CaptureTrashItemAsync(ticket, cancellationToken);
            if (inspected.Inspection.Version != version) throw TrashChanged("The inspected file bytes changed before downloading.");
            var source = Resolve(path, true); byte[] bytes;
            await using (var stream = OpenFileOperationStream(source, false))
            {
                if (SystemTrash.IdentityOf(stream.SafeFileHandle) != ticket.EntryId || stream.Length > MaximumBinaryBytes) throw TrashChanged("The copy source changed.");
                bytes = await ReadFileOperationBytesAsync(stream, cancellationToken);
            }
            if (Version(bytes) != version || TrashIdentity(source) != ticket.EntryId) throw TrashChanged("The exact copy bytes or identity changed.");
            CheckTrashItemRoots(ticket); return new(root, ticket.Entry, version, Convert.ToBase64String(bytes));
        }
        finally { gate.Release(); }
    }
    private void TrashItemDestinationAbsent(string parent, string name)
    {
        ValidateFileOperationDirectory(parent);
        if (!Directory.Exists(parent)) throw TrashChanged("The restore destination folder is missing.");
        if (Directory.EnumerateFileSystemEntries(parent).Any(p => Path.GetFileName(p).Equals(name, StringComparison.OrdinalIgnoreCase))) throw TrashChanged("A file or folder occupies the restore destination; nothing will be overwritten or merged.");
        EnsureNotLinked(Path.Combine(parent, name));
    }
    public async Task<VaultTrashItemsReview> ReviewTrashItemsAsync(VaultTrashItemsReviewRequest request, CancellationToken cancellationToken = default)
    {
        await gate.WaitAsync(cancellationToken);
        try
        {
            var root = RequireFileOperationRoot(request.Root); var rootId = TrashIdentity(root); PruneTrashItems();
            if (request.Entries is not { Count: >= 1 and <= 20 }) throw new VaultException("Select 1–20 distinct listed trash files or folders.");
            if (string.IsNullOrWhiteSpace(request.Folder) || request.Entries.Any(e => e is null || string.IsNullOrEmpty(e.Path) || string.IsNullOrEmpty(e.Token))) throw new VaultException("Choose an existing folder and exact listed trash items.");
            var parent = request.Folder == "/" ? root : Resolve(request.Folder); ValidateFileOperationDirectory(parent);
            if (!Directory.Exists(parent)) throw TrashChanged("Choose an existing restore folder.");
            var parentId = TrashIdentity(parent); var names = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
            var items = new Dictionary<string, (TrashItemTicket, TrashItemSnapshot, VaultTrashItemReviewItem)>(StringComparer.Ordinal);
            long totalBytes = 0; var totalFiles = 0; var totalEntries = 0;
            foreach (var selected in request.Entries)
            {
                var ticket = RequireTrashItem(root, selected.Path, selected.Token);
                if (items.ContainsKey(selected.Path) || !names.Add(ticket.Entry.Name)) throw new VaultException("The selected trash roots contain duplicate destinations.");
                var snapshot = await CaptureTrashItemAsync(ticket, cancellationToken); var inspection = snapshot.Inspection;
                totalBytes += inspection.Files.Sum(f => f.Size); totalFiles += inspection.Files.Count; totalEntries += inspection.Files.Count + inspection.Folders.Count;
                if (totalBytes > FolderOperationByteLimit || totalFiles > FolderOperationFileLimit || totalEntries > FolderOperationEntryLimit) throw new VaultException("A recovery review supports at most 4096 files, 16384 entries and 512 MiB of saved bytes.", StatusCodes.Status413PayloadTooLarge);
                TrashItemDestinationAbsent(parent, ticket.Entry.Name);
                var item = new VaultTrashItemReviewItem(selected.Path, FileOperationRelativePath(Path.Combine(parent, ticket.Entry.Name)), ticket.Entry.Kind, inspection.Version, inspection.Files, inspection.Folders);
                items.Add(selected.Path, (ticket, snapshot, item));
            }
            var token = Guid.NewGuid().ToString("N"); var folder = parent == root ? "/" : FileOperationRelativePath(parent);
            trashItemReviews[token] = new(root, folder, rootId, parentId, items, ++trashItemOrder); PruneTrashItems();
            return new(root, token, folder, items.Values.Select(x => x.Item3).ToArray());
        }
        finally { gate.Release(); }
    }
    public async Task<VaultTrashItemRestoreResult> RestoreTrashItemAsync(VaultTrashRestoreRequest request, CancellationToken cancellationToken = default)
    {
        await gate.WaitAsync(cancellationToken);
        try
        {
            var root = RequireFileOperationRoot(request.Root); PruneTrashItems();
            if (string.IsNullOrEmpty(request.Token) || string.IsNullOrEmpty(request.Path)) throw new VaultException("An exact restore review and item are required.");
            if (!trashItemReviews.TryGetValue(request.Token, out var review) || review.Root != root || review.Retired || review.Used.Contains(request.Path) || !review.Items.TryGetValue(request.Path, out var selected)) throw TrashChanged("The restore review is expired, foreign, retired or already consumed.");
            var parent = review.Folder == "/" ? root : Resolve(review.Folder); var moved = false;
            try
            {
                void Roots()
                {
                    if (TrashIdentity(root) != review.RootId || TrashIdentity(parent) != review.FolderId) throw TrashChanged("The reviewed vault or destination folder was replaced.");
                }
                Roots();
                // Every remaining member is checked before any member of this request moves.
                foreach (var member in review.Items.Where(p => !review.Used.Contains(p.Key)).Select(p => p.Value))
                {
                    CompareTrashItem(member.Snapshot, await CaptureTrashItemAsync(member.Ticket, cancellationToken));
                    TrashItemDestinationAbsent(parent, member.Ticket.Entry.Name);
                }
                Roots(); CheckTrashItemRoots(selected.Ticket); TrashItemDestinationAbsent(parent, selected.Ticket.Entry.Name);
                var source = Resolve(selected.Item.TrashPath, true); var destination = Resolve(selected.Item.NewPath);
                if (TrashIdentity(source) != selected.Ticket.EntryId) throw TrashChanged("The checked restore source was replaced.");
                review.Used.Add(request.Path); cancellationToken.ThrowIfCancellationRequested();
                if (selected.Item.Kind == "folder") Directory.Move(source, destination); else File.Move(source, destination, false);
                moved = true;
                CompareTrashItem(selected.Snapshot, await CaptureTrashItemAsync(selected.Ticket, cancellationToken, selected.Item.NewPath)); Roots();
                var files = selected.Item.Files.Select(f => f with { Path = selected.Item.NewPath + f.Path[selected.Item.TrashPath.Length..] }).ToArray();
                var folders = selected.Item.Folders.Select(p => selected.Item.NewPath + p[selected.Item.TrashPath.Length..]).ToArray();
                return new(Scan(root), selected.Item.TrashPath, selected.Item.NewPath, selected.Item.Kind, selected.Item.Version, files, folders);
            }
            catch (Exception error)
            {
                review.Retired = true;
                if (moved) { logger.LogError(error, "Trash restore moved {Source} to {Destination} but acknowledgement failed", selected.Item.TrashPath, selected.Item.NewPath); throw new VaultException("The item moved from '" + selected.Item.TrashPath + "' to '" + selected.Item.NewPath + "', but its complete contents could not be acknowledged. Both locations must be inspected; this review is retired and no data was removed from the destination.", StatusCodes.Status500InternalServerError); }
                throw;
            }
        }
        finally { gate.Release(); }
    }
}
