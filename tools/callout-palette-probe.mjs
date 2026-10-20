const families = {
  blue: ["", "note", "info", "todo", "unknown-custom"],
  cyan: ["abstract", "summary", "tldr", "important", "tip", "hint"],
  green: ["success", "check", "done"],
  orange: ["question", "help", "faq", "warning", "caution", "attention"],
  red: ["failure", "fail", "missing", "danger", "error", "bug"],
  purple: ["example"], gray: ["quote", "cite"],
};
function measure(groups) {
  const light = document.documentElement.classList.contains("theme-light") || document.body.classList.contains("theme-light");
  const expected = light ? { blue: "#086ddd", cyan: "#00bfbc", green: "#08b94e", orange: "#ec7500", red: "#e93147", purple: "#7852ee", gray: "#9e9e9e" }
    : { blue: "#027aff", cyan: "#53dfdd", green: "#44cf6e", orange: "#e9973f", red: "#fb464c", purple: "#a882ff", gray: "#9e9e9e" };
  const probe = document.createElement("div"); probe.hidden = true; probe.dataset.calloutPaletteProbe = "owned"; document.body.append(probe);
  const values = [];
  try {
    for (const [family, names] of Object.entries(groups)) for (const name of names) {
      const callout = document.createElement("div"); callout.className = "callout"; if (name) { callout.dataset.callout = name; } probe.append(callout);
      const style = getComputedStyle(callout), color = style.getPropertyValue("--callout-color").trim().toLowerCase(), glyph = style.getPropertyValue("--callout-icon").trim();
      if (color !== expected[family]) { throw Error(`Callout ${name || "default"} in ${light ? "light" : "dark"}: ${color} differs from original ${expected[family]}`); }
      values.push({ name, family, color, glyph });
    }
    return { theme: light ? "light" : "dark", values, unrelatedReadingDomChanged: false, sourceWrites: false };
  } finally { probe.remove(); }
}

/** A hidden, temporary CSS probe outside the original note's owned DOM. */
export async function checkCalloutPalette(evaluate) {
  return evaluate(`(${measure.toString()})(${JSON.stringify(families)})`);
}
