export interface SearchCopyFile { path: string; name: string; basename: string; extension: string }
export interface SearchCopyPreferences { showFullPath: boolean; linkStyle: "none" | "wikilink" | "markdown"; listStyle: "none" | "-" | "*" | "num" }

/** Retained Search copy choices are independent of the editor's link-creation preferences. */
export function searchCopyPreferences(value: Record<string, unknown>): SearchCopyPreferences {
  return {
    showFullPath: Boolean(value.showFullPath),
    linkStyle: value.linkStyle === "wikilink" || value.linkStyle === "markdown" ? value.linkStyle : "none",
    listStyle: value.listStyle === "-" || value.listStyle === "*" || value.listStyle === "num" ? value.listStyle : "none",
  };
}

/** Every matching file, in the offered result order; no rendered-file/context limit applies. */
export function copySearchResultText(files: readonly SearchCopyFile[], preferences: SearchCopyPreferences): string {
  return files.map((file, index) => {
    let text = preferences.showFullPath ? file.path : file.extension === "md" ? file.basename : file.name;
    if (preferences.linkStyle === "wikilink") { text = `[[${text}]]`; }
    else if (preferences.linkStyle === "markdown") { text = `[${file.basename}](${text})`; }
    if (preferences.listStyle === "-" || preferences.listStyle === "*") { text = preferences.listStyle + " " + text; }
    else if (preferences.listStyle === "num") { text = `${index + 1}. ${text}`; }
    return text;
  }).join("\n");
}
