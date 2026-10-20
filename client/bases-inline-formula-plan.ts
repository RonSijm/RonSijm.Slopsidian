import { isScalar, parseDocument } from "yaml";
import { BaseDocument } from "./bases-model";
import { baseFormulaAuthoringLimits, planBaseFormulaLabelChange, readBaseFormulaLabelState } from "./bases-formulas-labels";
import type { BaseViewPlan } from "./bases-view-management";

export interface BaseInlineFormulaChange { readonly kind: "add" | "edit"; readonly name: string; readonly expression: string }
const quote = (value: string): string => JSON.stringify(value).replace(/[\u0085\u2028\u2029]/g, character => "\\u" + character.charCodeAt(0).toString(16).padStart(4, "0"));

/** A formula remains data while being typed; parse errors belong to the model. */
export function planBaseInlineFormulaChange(source: string, selected: string, change: BaseInlineFormulaChange): BaseViewPlan {
  if (!change || Object.keys(change).sort().join(",") !== "expression,kind,name" || !["add", "edit"].includes(change.kind)
    || typeof change.expression !== "string" || change.expression.length > baseFormulaAuthoringLimits.expression
    || /[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/u.test(change.expression)) {
    throw new Error("Enter a formula of at most 4,096 characters with valid Unicode text.");
  }
  const model = new BaseDocument(source), prior = readBaseFormulaLabelState(source, selected).formulas.find(formula => formula.name === change.name);
  if (change.kind === "edit" && prior?.definitionKind === "string" && prior.expression === change.expression) {
    return Object.freeze({ source, selected, description: "Keep the unchanged formula.", names: Object.freeze(model.views.map(view => view.name)), edit: Object.freeze({ from: 0, to: 0, insert: "" }) });
  }
  // The existing planner proves name, CST/alias ownership and untouched source
  // with a valid scalar. Only that proved, unanchored scalar is then replaced.
  const placeholder = prior?.expression === "0" ? "1" : "0";
  const structural = planBaseFormulaLabelChange(source, selected, { kind: change.kind, name: change.name, expression: placeholder });
  const bom = structural.source.startsWith("\ufeff") ? 1 : 0, body = structural.source.slice(bom);
  const document = parseDocument(body, { keepSourceTokens: true, uniqueKeys: true, intAsBigInt: true });
  const node = document.getIn(["formulas", change.name], true);
  if (document.errors.length || document.warnings.length || !isScalar(node) || typeof node.value !== "string" || node.value !== placeholder || node.anchor || node.tag || !node.range) {
    throw new Error("This formula has ambiguous source ownership. Edit its definition in the base source.");
  }
  const output = structural.source.slice(0, bom + node.range[0]) + quote(change.expression) + structural.source.slice(bom + node.range[1]);
  const check = parseDocument(output.slice(bom), { uniqueKeys: true, intAsBigInt: true });
  if (check.errors.length || check.warnings.length || check.getIn(["formulas", change.name]) !== change.expression) {
    throw new Error("The formula text could not be stored losslessly. Its original source was kept.");
  }
  new BaseDocument(output); // Invalid expressions are retained as formulaErrors.
  let from = 0; while (from < source.length && from < output.length && source[from] === output[from]) from++;
  let to = source.length, end = output.length; while (to > from && end > from && source[to - 1] === output[end - 1]) { to--; end--; }
  return Object.freeze({ source: output, selected, description: "Save the current formula text, including an empty or unfinished expression.", names: structural.names, edit: Object.freeze({ from, to, insert: output.slice(from, end) }) });
}
