const POPOUT_NAME = /^slopsidian-popout-[A-Za-z0-9_-]{1,80}$/;
const SETTINGS_NAME = "slopsidian-settings";
const SAFE_PREFERENCES = { nodeIntegration: false, contextIsolation: true, sandbox: true, backgroundThrottling: false };

/** Test-host policy: same-origin about:blank workspace and Settings windows have independent opt-ins; everything else stays denied. */
function createPopupPolicy(origin, allowAppPopouts, foregroundSmoke = false, allowSettingsWindow = false) {
  const foreground = foregroundSmoke === true;
  const sameOrigin = value => typeof value === "string" && URL.canParse(value) && new URL(value).origin === origin;
  return {
    windowOpenHandler(details) {
      const named = allowAppPopouts === true && POPOUT_NAME.test(details?.frameName ?? "") || allowSettingsWindow === true && details?.frameName === SETTINGS_NAME;
      const app = named && details?.url === "about:blank"
        && sameOrigin(details.referrer?.url) && details.disposition !== "background-tab";
      return app ? { action: "allow", overrideBrowserWindowOptions: { show: foreground, focusable: foreground, skipTaskbar: !foreground, webPreferences: { ...SAFE_PREFERENCES, ...(!foreground ? { offscreen: true } : {}) } } } : { action: "deny" };
    },
    /** Popups may not open further windows or navigate away from about:blank. */
    guardPopup(contents) {
      contents.setWindowOpenHandler(() => ({ action: "deny" }));
      contents.on("will-navigate", (event, target) => { if (target !== "about:blank") { event.preventDefault(); } });
    },
  };
}

module.exports = { createPopupPolicy, POPOUT_NAME, SETTINGS_NAME };
