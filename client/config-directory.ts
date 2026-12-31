export const DEFAULT_CONFIG_DIRECTORY = ".obsidian";

/** An ordinary child directory, portable between the supported storage providers. */
export function configurationDirectoryName(value: string): string {
  if (typeof value !== "string") { throw new Error("The config folder must be a folder name."); }
  if (value === "") { return DEFAULT_CONFIG_DIRECTORY; }
  if (!value.startsWith(".") || value === "." || value === ".." || value.length > 255
    || /[\x00-\x1f\x7f-\x9f*"\\/<>:|?]/.test(value) || /[. ]$/.test(value)
    || /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/u.test(value)) {
    throw new Error("Config location must be a valid folder name that starts with a dot.");
  }
  return value;
}
