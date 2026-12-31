export interface UserIgnoreIssue { filter: unknown; message: string }

/** Native exclusions are literal path prefixes or slash-delimited, case-insensitive regexes. */
export class UserIgnoreFilters {
  private signature: string | undefined;
  private readonly cache = new Map<string, boolean>();
  private filters: { raw: string; test(path: string): boolean }[] = [];
  private problems: UserIgnoreIssue[] = [];
  get key(): string | undefined { return this.signature; }
  get issues(): readonly UserIgnoreIssue[] { return this.problems; }

  update(value: unknown): boolean {
    const signature = JSON.stringify(value);
    if (signature === this.signature) { return false; }
    this.signature = signature; this.cache.clear(); this.filters = []; this.problems = [];
    if (value === undefined || value === null) { return true; }
    if (!Array.isArray(value)) { this.problems.push({ filter: value, message: "Excluded files must be a list of path or /regex/ filters." }); return true; }
    for (const raw of value) {
      if (typeof raw !== "string") { this.problems.push({ filter: raw, message: "An excluded-file filter must be text." }); continue; }
      const filter = raw.trim(); if (!filter) { continue; }
      try {
        const expression = isRegexFilter(filter) ? compileBoundedRegExp(filter.slice(1, -1)) : new RegExp("^" + filter.replace(/[.?*+^$[\]\\(){}|-]/g, "\\$&"), "i");
        this.filters.push({ raw, test: path => expression.test(path) });
      } catch (error) { this.problems.push({ filter: raw, message: error instanceof Error ? error.message : String(error) }); }
    }
    return true;
  }

  test(path: string): boolean {
    const prior = this.cache.get(path); if (prior !== undefined) { return prior; }
    let ignored = false;
    for (const filter of this.filters) {
      try { if (filter.test(path)) { ignored = true; break; } }
      catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        if (!this.problems.some(issue => issue.filter === filter.raw && issue.message === message)) { this.problems.push({ filter: filter.raw, message }); }
      }
    }
    // Paths can be supplied by plugins as well as by the current inventory.
    if (this.cache.size >= 16_384) { this.cache.clear(); }
    this.cache.set(path, ignored); return ignored;
  }
}

export function isRegexFilter(value: string): boolean { return value.length > 2 && value.startsWith("/") && value.endsWith("/"); }

export function validateIgnoreFilters(value: unknown): asserts value is string[] | null {
  if (value !== null && (!Array.isArray(value) || !value.every(filter => typeof filter === "string"))) {
    throw new Error("Excluded files must be a list of path or /regex/ filters, or null.");
  }
}
import { compileBoundedRegExp } from "./bounded-regexp";

