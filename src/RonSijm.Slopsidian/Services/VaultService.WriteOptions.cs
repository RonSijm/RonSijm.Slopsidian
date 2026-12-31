using System.Text.Json;

namespace RonSijm.Slopsidian.Services;

public sealed partial class VaultService
{
    private sealed record NativeWriteOptions(long? Ctime, long? Mtime);

    private static NativeWriteOptions? ParseWriteOptions(JsonElement options)
    {
        if (options.ValueKind == JsonValueKind.Undefined) { return null; }
        if (options.ValueKind != JsonValueKind.Object) { throw new VaultException("Write options must be an object containing only ctime and mtime."); }
        long? ctime = null, mtime = null;
        var names = new HashSet<string>(StringComparer.Ordinal);
        foreach (var property in options.EnumerateObject())
        {
            if (property.Name is not ("ctime" or "mtime") || !names.Add(property.Name)) { throw new VaultException("Unsupported or duplicate write option: " + property.Name); }
            // Match the shared client contract: FILETIME zero is reserved;
            // leave a day for .NET's local DateTimeOffset stat conversion.
            if (property.Value.ValueKind != JsonValueKind.Number || !property.Value.TryGetInt64(out var time) || time < -11644473599999 || time > 253402214399999)
            {
                throw new VaultException("File timestamps must be whole Unix milliseconds from 1601-01-01T00:00:00.001Z through 9999-12-30T23:59:59.999Z.");
            }
            if (property.Name == "ctime") { ctime = time; } else { mtime = time; }
        }
        return ctime is null && mtime is null ? null : new(ctime, mtime);
    }

    private static void ApplyWriteOptions(Microsoft.Win32.SafeHandles.SafeFileHandle handle, NativeWriteOptions options)
    {
        if (options.Ctime is { } ctime) { File.SetCreationTimeUtc(handle, DateTimeOffset.FromUnixTimeMilliseconds(ctime).UtcDateTime); }
        if (options.Mtime is { } mtime) { File.SetLastWriteTimeUtc(handle, DateTimeOffset.FromUnixTimeMilliseconds(mtime).UtcDateTime); }
        if (options.Ctime is { } expectedCtime && new DateTimeOffset(File.GetCreationTimeUtc(handle)).ToUnixTimeMilliseconds() != expectedCtime
            || options.Mtime is { } expectedMtime && new DateTimeOffset(File.GetLastWriteTimeUtc(handle)).ToUnixTimeMilliseconds() != expectedMtime)
        {
            throw new IOException("The filesystem did not retain the requested millisecond timestamps.");
        }
    }
}
