namespace RonSijm.Slopsidian.Services;

public sealed partial class VaultService
{
    public async Task<TrashVaultFolderResult> TrashFolderAsync(TrashVaultFolderRequest request, CancellationToken cancellationToken = default)
    {
        await gate.WaitAsync(cancellationToken);
        try
        {
            var directory = RequireFileOperationRoot(request.Root);
            if (string.IsNullOrWhiteSpace(request.Path) || request.Path is "/" or ".")
            {
                throw new VaultException("The vault root cannot be moved to trash.", StatusCodes.Status403Forbidden);
            }

            var source = Resolve(request.Path);
            RequireFolder(source);
            var sourcePath = FileOperationRelativePath(source);
            var manifest = RequireManifest(request.Manifest, sourcePath);
            var folders = request.Folders ?? throw new VaultException("The reviewed descendant folders, including empty folders, are required.", StatusCodes.Status428PreconditionRequired);
            CompareRemovalDirectories(EnumerateFolderTree(source), sourcePath, folders);
            await VerifyFolderAsync(source, sourcePath, manifest, null, cancellationToken);
            CompareRemovalDirectories(EnumerateFolderTree(source), sourcePath, folders);

            var trash = Path.Combine(directory, ".trash");
            ValidateFileOperationDirectory(trash);
            var name = Path.GetFileName(source);
            var destination = Path.Combine(trash, name);
            EnsureNotLinked(destination);
            while (Path.Exists(destination))
            {
                cancellationToken.ThrowIfCancellationRequested();
                destination = Path.Combine(trash, name + "." + Guid.NewGuid().ToString("N"));
                EnsureNotLinked(destination);
            }

            var created = new List<string>();
            try
            {
                CreateFileOperationDirectories(trash, created, cancellationToken);
                cancellationToken.ThrowIfCancellationRequested();
                EnsureNotLinked(source);
                EnsureNotLinked(destination);
                Directory.Move(source, destination);
            }
            catch
            {
                RemoveFileOperationDirectories(created);
                throw;
            }

            var storedPath = FileOperationRelativePath(destination);
            try
            {
                await VerifyFolderAsync(destination, storedPath, manifest, sourcePath, cancellationToken, allowHidden: true);
                CompareRemovalDirectories(EnumerateFolderTree(destination), storedPath,
                    folders.Select(path => storedPath + path[sourcePath.Length..]).ToArray());
            }
            catch (Exception exception)
            {
                logger.LogError(exception, "Folder trash verification stopped after moving {Source} to {Destination}", sourcePath, storedPath);
                throw new VaultException("The folder moved to '" + storedPath + "', but its contents could not be confirmed afterwards. The trash folder was retained; inspect both locations before retrying.", StatusCodes.Status500InternalServerError);
            }

            return new TrashVaultFolderResult(Scan(directory), sourcePath, storedPath, manifest.Select(entry => entry.Path).ToArray());
        }
        finally
        {
            gate.Release();
        }
    }

    private void CompareRemovalDirectories(FolderTree tree, string folder, IReadOnlyList<string> expected, string operation = "removal")
    {
        if (expected.Count > FolderOperationEntryLimit || expected.Any(path => string.IsNullOrEmpty(path) || !path.StartsWith(folder + "/", StringComparison.Ordinal))
            || expected.Distinct(StringComparer.OrdinalIgnoreCase).Count() != expected.Count)
        {
            throw new VaultException("The reviewed descendant folder list is invalid.", StatusCodes.Status428PreconditionRequired);
        }

        var actual = tree.Directories.Select(FileOperationRelativePath).Order(StringComparer.Ordinal);
        if (!actual.SequenceEqual(expected.Order(StringComparer.Ordinal), StringComparer.Ordinal))
        {
            throw new VaultException("The descendant folders, including empty folders, changed after " + operation + " was reviewed. Nothing was " + (operation == "removal" ? "removed" : operation == "copy" ? "copied" : "moved") + "; refresh and review again.", StatusCodes.Status409Conflict);
        }
    }
}
