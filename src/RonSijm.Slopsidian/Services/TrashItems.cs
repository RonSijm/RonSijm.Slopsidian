namespace RonSijm.Slopsidian.Services;

public sealed record VaultTrashItem(string Path, string Name, string Kind, long? Size, long? Mtime, string Token);
public sealed record VaultTrashItemListing(string Root, IReadOnlyList<VaultTrashItem> Entries, int Ignored, bool CanRestore, long MaxCopyBytes, long MaxReviewBytes);
public sealed record VaultTrashFileVersion(string Path, string Version, long Size);
public sealed record VaultTrashItemInspection(string Root, VaultTrashItem Entry, string Version,
    IReadOnlyList<VaultTrashFileVersion> Files, IReadOnlyList<string> Folders, string? Content, bool HasBom);
public sealed record VaultTrashItemCopy(string Root, VaultTrashItem Entry, string Version, string Base64);
public sealed record VaultTrashItemsReviewRequest(string? Root, string Folder, IReadOnlyList<VaultTrashSelection>? Entries);
public sealed record VaultTrashItemReviewItem(string TrashPath, string NewPath, string Kind, string Version,
    IReadOnlyList<VaultTrashFileVersion> Files, IReadOnlyList<string> Folders);
public sealed record VaultTrashItemsReview(string Root, string Token, string Folder, IReadOnlyList<VaultTrashItemReviewItem> Items);
public sealed record VaultTrashItemRestoreResult(VaultSnapshot Snapshot, string TrashPath, string NewPath, string Kind, string Version,
    IReadOnlyList<VaultTrashFileVersion> Files, IReadOnlyList<string> Folders);

public static class VaultTrashItemEndpoints
{
    public static IEndpointRouteBuilder MapVaultTrashItems(this IEndpointRouteBuilder app)
    {
        app.MapGet("/api/files/trash/items/list", (string? root, VaultService vault, CancellationToken ct) => vault.ListTrashItemsAsync(root, ct));
        app.MapGet("/api/files/trash/items/inspect", (string? root, string path, string token, VaultService vault, CancellationToken ct) => vault.InspectTrashItemAsync(root, path, token, ct));
        app.MapGet("/api/files/trash/items/copy", (string? root, string path, string token, string version, VaultService vault, CancellationToken ct) => vault.CopyTrashItemAsync(root, path, token, version, ct));
        app.MapPost("/api/files/trash/items/review", (VaultTrashItemsReviewRequest request, VaultService vault, CancellationToken ct) => vault.ReviewTrashItemsAsync(request, ct));
        app.MapPost("/api/files/trash/items/restore", (VaultTrashRestoreRequest request, VaultService vault, CancellationToken ct) => vault.RestoreTrashItemAsync(request, ct));
        return app;
    }
}
