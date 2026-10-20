import { setIcon } from "./icons";

export interface NavigationAction { readonly id: string; readonly label: string; readonly icon: string }

export const fileToolbarActions: readonly NavigationAction[] = [
  { id: "new-note", label: "New note", icon: "edit" },
  { id: "new-folder", label: "New folder", icon: "folder-plus" },
  { id: "sort", label: "Sort files", icon: "sort-asc" },
  { id: "auto-reveal", label: "Automatically reveal active file", icon: "gallery-vertical" },
  { id: "collapse", label: "Collapse all folders", icon: "chevrons-down-up" },
];

export const outlineToolbarActions: readonly NavigationAction[] = [
  { id: "filter", label: "Filter headings", icon: "search" },
  { id: "follow-cursor", label: "Scroll to active heading", icon: "gallery-vertical" },
  { id: "collapse", label: "Collapse all headings", icon: "chevrons-down-up" },
];

/** Reflect the action offered by the next click without replacing the button or its handlers. */
export function setFoldButtonState(button: HTMLButtonElement, collapsed: boolean, noun: "folders" | "headings"): void {
  const state = String(collapsed), label = `${collapsed ? "Expand" : "Collapse"} all ${noun}`;
  if (button.dataset.navigationFolded !== state) { setIcon(button, collapsed ? "chevrons-up-down" : "chevrons-down-up"); }
  button.dataset.navigationFolded = state;
  button.title = label; button.setAttribute("aria-label", label); button.setAttribute("aria-expanded", String(!collapsed));
}

export function setToolbarToggleState(button: HTMLButtonElement, active: boolean): void {
  button.setAttribute("aria-pressed", String(active)); button.classList.toggle("is-active", active);
}
