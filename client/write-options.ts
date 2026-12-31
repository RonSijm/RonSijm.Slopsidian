/** The public SDK's Unix-millisecond file timestamps. */
export interface DataWriteOptions { ctime?: number; mtime?: number }

// FILETIME zero is reserved. The final UTC day would overflow .NET's local
// DateTimeOffset conversion in positive time zones when file stats are read.
export const FILE_TIMESTAMP_MIN = -11644473599999;
export const FILE_TIMESTAMP_MAX = 253402214399999;

export class WriteOptionsError extends Error {
  constructor(message: string, readonly status: 400 | 501 = 400) { super(message); }
}

/** Validate and capture options before an asynchronous operation or user callback. */
export function captureWriteOptions(value: unknown, physicalTimestamps: boolean): DataWriteOptions | undefined {
  if (value === undefined) { return undefined; }
  if (!value || typeof value !== "object" || Array.isArray(value)) { throw new WriteOptionsError("Write options must be an object containing only ctime and mtime."); }
  const result: DataWriteOptions = {};
  for (const key of Reflect.ownKeys(value)) {
    if (key !== "ctime" && key !== "mtime") { throw new WriteOptionsError("Unsupported write option: " + String(key)); }
    const time: unknown = (value as Record<string, unknown>)[key];
    if (time === undefined) { continue; }
    if (typeof time !== "number" || !Number.isSafeInteger(time) || time < FILE_TIMESTAMP_MIN || time > FILE_TIMESTAMP_MAX) {
      throw new WriteOptionsError("File timestamps must be whole Unix milliseconds from 1601-01-01T00:00:00.001Z through 9999-12-30T23:59:59.999Z.");
    }
    result[key] = time;
  }
  if (!Object.keys(result).length) { return undefined; }
  if (!physicalTimestamps) { throw new WriteOptionsError("Browser storage cannot set physical file timestamps. Omit ctime and mtime; nothing was written.", 501); }
  return result;
}
