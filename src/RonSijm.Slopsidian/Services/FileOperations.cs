using System.Text.Json;

namespace RonSijm.Slopsidian.Services;

public sealed record VaultFileInfo(string Root, VaultFile File, string Version);
public sealed record CreateVaultFolderRequest(string? Root, string Path);
public sealed record VaultFileEdit(string Path, string? Version, string Content, bool Create = false);
public sealed record EditVaultFilesRequest(string? Root, IReadOnlyList<VaultFileEdit>? Edits);
public sealed record EditVaultFilesResult(VaultSnapshot Snapshot, IReadOnlyList<VaultDocument> Documents);
public sealed record RenameVaultFileRequest(string? Root, string Path, string NewPath, string? Version, IReadOnlyList<VaultFileEdit>? Edits = null);
public sealed record RenameVaultFileResult(VaultSnapshot Snapshot, string OldPath, string NewPath, IReadOnlyList<VaultDocument> Documents);
public sealed record TrashVaultFileRequest(string? Root, string Path, string? Version, IReadOnlyList<VaultFileEdit>? Edits = null);
public sealed record TrashVaultFileResult(VaultSnapshot Snapshot, string Path, string TrashPath, IReadOnlyList<VaultDocument> Documents);
public sealed record VaultTrashEntry(string Path, string Name, long Size, long Mtime, string Token);
public sealed record VaultTrashListing(string Root, IReadOnlyList<VaultTrashEntry> Entries, int Ignored, bool CanRestore);
public sealed record VaultTrashPreview(string Root, VaultTrashEntry Entry, string Content, string Version, bool HasBom);
public sealed record VaultTrashSelection(string Path, string Token);
public sealed record VaultTrashReviewRequest(string? Root, string Folder, IReadOnlyList<VaultTrashSelection>? Entries);
public sealed record VaultTrashRestoreItem(string TrashPath, string NewPath, string Version);
public sealed record VaultTrashRestoreReview(string Root, string Token, string Folder, IReadOnlyList<VaultTrashRestoreItem> Items);
public sealed record VaultTrashRestoreRequest(string? Root, string Token, string Path);
public sealed record VaultTrashRestoreResult(VaultSnapshot Snapshot, string TrashPath, string NewPath, VaultDocument Document);
public sealed record SystemTrashVaultFileRequest(string? Root, string Path, string? Version);
public sealed record SystemTrashVaultFileResult(VaultSnapshot Snapshot, string Path, string? RecycledPath);
public sealed record SystemTrashVaultFolderRequest(string? Root, string Path, IReadOnlyList<FolderManifestEntry>? Manifest, IReadOnlyList<string>? Folders = null);
public sealed record SystemTrashVaultFolderResult(VaultSnapshot Snapshot, string Path, string? RecycledPath, IReadOnlyList<string> Files);
public sealed record DeleteVaultFileRequest(string? Root, string Path, string? Version);
public sealed record DeleteVaultFileResult(VaultSnapshot Snapshot, string Path);

public sealed record FolderManifestEntry(string Path, string? Version);
public sealed record VaultFolderMove(string OldPath, string NewPath);
public sealed record RenameVaultFolderRequest(string? Root, string Path, string NewPath, IReadOnlyList<FolderManifestEntry>? Manifest, IReadOnlyList<VaultFileEdit>? Edits = null, IReadOnlyList<string>? Folders = null);
public sealed record RenameVaultFolderResult(VaultSnapshot Snapshot, string OldPath, string NewPath, IReadOnlyList<VaultDocument> Documents, IReadOnlyList<VaultFolderMove> Files);
public sealed record DeleteVaultFolderRequest(string? Root, string Path, IReadOnlyList<FolderManifestEntry>? Manifest, IReadOnlyList<string>? Folders = null);
public sealed record DeleteVaultFolderResult(VaultSnapshot Snapshot, string Path, IReadOnlyList<string> DeletedFiles, IReadOnlyList<string> DeletedFolders);
public sealed record TrashVaultFolderRequest(string? Root, string Path, IReadOnlyList<FolderManifestEntry>? Manifest, IReadOnlyList<string>? Folders);
public sealed record TrashVaultFolderResult(VaultSnapshot Snapshot, string Path, string TrashPath, IReadOnlyList<string> Files);
public sealed record ModifyBinaryRequest(string Path, string Base64, string? Root, string? Version, JsonElement Options = default);
public sealed record CopyVaultEntryRequest(string? Root, string Path, string NewPath, string Kind,
    string? Version = null, IReadOnlyList<FolderManifestEntry>? Manifest = null, IReadOnlyList<string>? Folders = null);
public sealed record CopyVaultEntryResult(VaultSnapshot Snapshot, string SourcePath, string Path, bool Folder, IReadOnlyList<string> Files, IReadOnlyList<string> Folders);

public static class VaultFileOperationEndpoints
{
    public static IEndpointRouteBuilder MapVaultFileOperations(this IEndpointRouteBuilder app)
    {
        app.MapGet("/api/files/native-target", (string root, string path, VaultService vault, CancellationToken cancellationToken) => vault.GetNativeTargetAsync(root, path, cancellationToken));
        app.MapGet("/api/files/info", (string? root, string path, VaultService vault, CancellationToken cancellationToken) => vault.GetFileInfoAsync(root, path, cancellationToken));
        app.MapPost("/api/files/folders", (CreateVaultFolderRequest request, VaultService vault, CancellationToken cancellationToken) => vault.CreateFolderAsync(request, cancellationToken));
        app.MapPost("/api/files/edit", (EditVaultFilesRequest request, VaultService vault, CancellationToken cancellationToken) => vault.EditFilesAsync(request, cancellationToken));
        app.MapPost("/api/files/copy", (CopyVaultEntryRequest request, VaultService vault, CancellationToken cancellationToken) => vault.CopyEntryAsync(request, cancellationToken));
        app.MapPost("/api/files/rename", (RenameVaultFileRequest request, VaultService vault, CancellationToken cancellationToken) => vault.RenameFileAsync(request, cancellationToken));
        app.MapPost("/api/files/trash", (TrashVaultFileRequest request, VaultService vault, CancellationToken cancellationToken) => vault.TrashFileAsync(request, cancellationToken));
        app.MapPost("/api/files/folders/trash", (TrashVaultFolderRequest request, VaultService vault, CancellationToken cancellationToken) => vault.TrashFolderAsync(request, cancellationToken));
        app.MapGet("/api/files/trash/list", (string? root, VaultService vault, CancellationToken cancellationToken) => vault.ListTrashAsync(root, cancellationToken));
        app.MapGet("/api/files/trash/preview", (string? root, string path, string token, VaultService vault, CancellationToken cancellationToken) => vault.PreviewTrashAsync(root, path, token, cancellationToken));
        app.MapPost("/api/files/trash/review", (VaultTrashReviewRequest request, VaultService vault, CancellationToken cancellationToken) => vault.ReviewTrashRestoreAsync(request, cancellationToken));
        app.MapPost("/api/files/trash/restore", (VaultTrashRestoreRequest request, VaultService vault, CancellationToken cancellationToken) => vault.RestoreTrashAsync(request, cancellationToken));
        app.MapPost("/api/files/system-trash", (SystemTrashVaultFileRequest request, VaultService vault, CancellationToken cancellationToken) => vault.SystemTrashFileAsync(request, cancellationToken));
        app.MapPost("/api/files/folders/system-trash", (SystemTrashVaultFolderRequest request, VaultService vault, CancellationToken cancellationToken) => vault.SystemTrashFolderAsync(request, cancellationToken));
        app.MapPost("/api/files/delete", (DeleteVaultFileRequest request, VaultService vault, CancellationToken cancellationToken) => vault.DeleteFileAsync(request, cancellationToken));
        app.MapPost("/api/files/folders/rename", (RenameVaultFolderRequest request, VaultService vault, CancellationToken cancellationToken) => vault.RenameFolderAsync(request, cancellationToken));
        app.MapPost("/api/files/folders/delete", (DeleteVaultFolderRequest request, VaultService vault, CancellationToken cancellationToken) => vault.DeleteFolderAsync(request, cancellationToken));
        app.MapPut("/api/binary", (ModifyBinaryRequest request, VaultService vault, CancellationToken cancellationToken) => vault.ModifyBinaryAsync(request, cancellationToken));
        app.MapVaultTrashItems();
        return app;
    }
}
