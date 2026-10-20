import { addIcon, getIcon } from "./icons";

// Shipped 1.15.1 app.js sheets-in-box property [1117649,1118163); fragment SHA-256
// 59f078ba5ad60b5fb4031255294bf37ffe975c47870e3610b6d7b400c5231c87.
const SHEETS_IN_BOX = '<path d="M19 16V22"/><path d="M16 19H22"/><path d="M20.7297 13.0005C20.7297 12.4701 20.519 11.9613 20.1439 11.5863C19.7689 11.2112 19.2602 11.0005 18.7297 11.0005H4.72974C4.1993 11.0005 3.6906 11.2112 3.31552 11.5863C2.94045 11.9613 2.72974 12.4701 2.72974 13.0005L2.72974 19.9886C2.72974 20.519 2.94045 21.0277 3.31552 21.4028C3.6906 21.7779 4.1993 21.9886 4.72974 21.9886H13"/><path d="M21 8C21 8 21 7 20 7H4C3.00199 7 3 7.99347 3 7.99347"/><path d="M21 4C21 4 21.0066 3 20 3L4 3C3 3 3 4 3 4"/>';

/** Preserve an existing registered icon, including a community plugin's override. */
export function ensureRibbonIcon(name: string): void {
  if (name === "sheets-in-box" && !getIcon(name)) {
    addIcon(name, `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${SHEETS_IN_BOX}</svg>`);
  }
}
