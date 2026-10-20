const installed = new WeakMap<Document, () => void>();
const heightProperty = "--status-bar-height";

/** Keep fixed notices and the browser's offline controls above the actual, possibly wrapped footer. */
export function installStatusBarLayout(doc: Document = document): () => void {
  installed.get(doc)?.();
  const bar = doc.querySelector<HTMLElement>(".status-bar");
  if (!bar) { return () => {}; }
  const root = doc.documentElement, view = doc.defaultView;
  const previous = root.style.getPropertyValue(heightProperty), priority = root.style.getPropertyPriority(heightProperty);
  let active = true, published = "", observer: ResizeObserver | null = null;
  const update = (): void => {
    if (!active || !bar.isConnected) { return; }
    const height = bar.getBoundingClientRect().height;
    if (!Number.isFinite(height) || height < 0) { return; }
    const value = Math.ceil(height) + "px";
    if (published !== value) { root.style.setProperty(heightProperty, value); published = value; }
  };
  const dispose = (): void => {
    if (!active) { return; }
    active = false; observer?.disconnect(); view?.removeEventListener("resize", update);
    if (installed.get(doc) !== dispose) { return; }
    installed.delete(doc);
    if (published && root.style.getPropertyValue(heightProperty) === published && root.style.getPropertyPriority(heightProperty) === "") {
      if (previous) { root.style.setProperty(heightProperty, previous, priority); }
      else { root.style.removeProperty(heightProperty); }
    }
  };
  installed.set(doc, dispose);
  if (typeof ResizeObserver === "function") { observer = new ResizeObserver(update); observer.observe(bar); }
  view?.addEventListener("resize", update);
  update();
  return dispose;
}
