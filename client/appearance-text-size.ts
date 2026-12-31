import type { Setting, SliderComponent, ExtraButtonComponent } from "./ui";

export const DEFAULT_NOTE_TEXT_SIZE = 16;
export const MIN_NOTE_TEXT_SIZE = 10;
export const MAX_NOTE_TEXT_SIZE = 30;
export const MAX_LEGACY_NOTE_TEXT_SIZE = 32;

/** A live preference control; it never replaces the page while an acknowledgement is pending. */
export function renderAppearanceTextSize(setting: Setting, host: {
  value(): number;
  current(): boolean;
  canEdit(): boolean;
  save(value: number, current: () => boolean): Promise<void>;
  registerDrain?(drain: () => void): () => void;
}): () => void {
  const doc = setting.settingEl.ownerDocument, initial = host.value();
  // Keep the range stable for this control's lifetime, including an older saved 31/32.
  const maximum = initial > MAX_NOTE_TEXT_SIZE ? MAX_LEGACY_NOTE_TEXT_SIZE : MAX_NOTE_TEXT_SIZE;
  let retired = false, revision = 0, pending = 0, failed = false, requested = initial;
  let saveFailure: unknown;
  let slider: SliderComponent, restore: ExtraButtonComponent;
  const current = (): boolean => !retired && host.current();
  const unregisterDrain = host.registerDrain?.(() => { if (current() && failed) { throw saveFailure; } });
  const error = doc.createElement("div");
  error.className = "setting-validation-message"; error.hidden = true; error.setAttribute("role", "alert");
  setting.infoEl.append(error);
  if (maximum > MAX_NOTE_TEXT_SIZE) {
    const compatibility = doc.createElement("div");
    compatibility.className = "setting-item-description appearance-font-size-compatibility";
    compatibility.textContent = "This setting uses the extended 10–32 range.";
    setting.infoEl.append(compatibility);
  }
  setting.settingEl.dataset.settingKey = "baseFontSize";
  setting.settingEl.classList.add("appearance-font-size");
  const resetState = (): void => { restore.extraSettingsEl.setAttribute("aria-disabled", String(requested === DEFAULT_NOTE_TEXT_SIZE && !failed)); };
  const save = async (value: number): Promise<void> => {
    if (!current() || !host.canEdit() || value === requested && !failed) { return; }
    if (!Number.isInteger(value) || value < MIN_NOTE_TEXT_SIZE || value > maximum) {
      error.textContent = `Choose a font size from ${MIN_NOTE_TEXT_SIZE} to ${maximum} whole pixels.`; error.hidden = false; return;
    }
    requested = value; const request = ++revision; pending++; failed = false;
    slider.setValue(value); resetState();
    try {
      await host.save(value, current);
      if (current() && request === revision) { error.hidden = true; }
    } catch (failure) {
      // The writer's rejected tail stays observable by Appearance.whenIdle/close.
      // The component reports the error inline and retains the unsaved choice.
      if (current() && request === revision) { failed = true; saveFailure = failure; error.textContent = failure instanceof Error ? failure.message : String(failure); error.hidden = false; }
    } finally {
      pending--;
      if (current() && request === revision) {
        if (!pending && !failed) { requested = host.value(); slider.setValue(requested); }
        resetState();
      }
    }
  };
  setting.addExtraButton(component => {
    restore = component.setIcon("lucide-rotate-ccw").setTooltip("Restore default").onClick(() => save(DEFAULT_NOTE_TEXT_SIZE));
    restore.extraSettingsEl.dataset.appearanceSizeRestore = "";
  });
  setting.addSlider(component => {
    slider = component.setLimits(MIN_NOTE_TEXT_SIZE, maximum, 1).setDynamicTooltip().setValue(initial).onChange(save);
    slider.sliderEl.dataset.appearanceTextSize = "";
    slider.sliderEl.setAttribute("aria-label", "Font size");
  });
  resetState();
  return () => { retired = true; unregisterDrain?.(); };
}
