import type { App } from "./app";
import { webViewerIpc } from "./webviewer-bridge";

/** Formula URL and sanitized HTML values share the existing external-link policy. */
export function baseExternalTarget(path: string): string | null {
  if (!/^https?:\/\//i.test(path.trim())) return null;
  try { const target = new URL(path); return /^(?:http|https):$/.test(target.protocol) ? target.href : null; }
  catch { return null; }
}

export async function openBaseExternalUrl(app: App, path: string, owner: Window): Promise<void> {
  const target = baseExternalTarget(path);
  if (!target) throw new Error("This Bases link is not a supported HTTP or HTTPS URL.");
  const viewer = app.core.getEnabledPluginById("webviewer");
  if (viewer?.options.openExternalURLs === true && "openUrl" in viewer && typeof viewer.openUrl === "function") { await viewer.openUrl(target, true); }
  else if (webViewerIpc()) { await require("electron").shell.openExternal(target); }
  else { owner.open(target, "_blank", "noopener,noreferrer"); }
}
