namespace RonSijm.Slopsidian.Services;

public sealed record VaultNativeTarget(string Root, string Path, string FullPath, VaultAdapterStat Stat);

public sealed partial class VaultService
{
    // Resolve metadata only. Opening a native application belongs to the authenticated desktop host.
    public async Task<VaultNativeTarget> GetNativeTargetAsync(string expectedRoot, string path, CancellationToken cancellationToken = default)
    {
        await gate.WaitAsync(cancellationToken);
        try
        {
            var directory = RequireFileOperationRoot(expectedRoot);
            if (path is null || path.Contains('\\') || path == "/")
            {
                throw new VaultException("Use a relative vault path, or an empty path for the vault root.");
            }
            var fullPath = Resolve(path, allowRoot: true);
            ValidateFileOperationDirectory(path.Length == 0 ? fullPath : System.IO.Path.GetDirectoryName(fullPath)!);
            EnsureNotLinked(fullPath);
            FileSystemInfo info;
            if (Directory.Exists(fullPath)) { info = new DirectoryInfo(fullPath); }
            else if (File.Exists(fullPath)) { info = new FileInfo(fullPath); }
            else { throw new VaultException("The selected file or folder no longer exists.", StatusCodes.Status404NotFound); }
            var stat = new VaultAdapterStat(info is DirectoryInfo ? "folder" : "file",
                new DateTimeOffset(info.CreationTimeUtc).ToUnixTimeMilliseconds(),
                new DateTimeOffset(info.LastWriteTimeUtc).ToUnixTimeMilliseconds(), info is FileInfo file ? file.Length : 0);
            return new VaultNativeTarget(directory, path, fullPath, stat);
        }
        finally { gate.Release(); }
    }
}
