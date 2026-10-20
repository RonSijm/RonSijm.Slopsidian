import { icon } from "./icons";

export const CODE_COPY_FEEDBACK_MS = 1_000;
export type CodeBlockClipboardWriter = (source: string) => void | Promise<void>;

export interface CodeBlockControlOptions {
  owner: HTMLElement;
  root: HTMLElement;
  /** An immutable payload captured from source before any control or processor is mounted. */
  source: string;
  language?: string;
  kind: "reading" | "live-preview";
  current(): boolean;
  /** Explicit writer boundary for bounded fixtures; production uses the system clipboard. */
  writeText?: CodeBlockClipboardWriter;
  onCopied?(): void;
  onCopyFailed?(): void;
}

export interface CodeBlockControl {
  element: HTMLElement;
  dispose(): void;
}

/** Reading's rendered code has one presentation LF that is not copied. */
export function codeBlockCopySource(renderedSource: string): string {
  return renderedSource.endsWith("\n") ? renderedSource.slice(0, -1) : renderedSource;
}

// Display names follow the default CodeMirror name/alias registry used by the
// reference flair. Extensions and grammar aliases are deliberately independent.
const languageNames = [
  "APL", "PGP", "ASN.1", "Asterisk", "Brainfuck", "C", "C++", "Cobol", "C#", "Clojure", "ClojureScript",
  "Closure Stylesheets (GSS)", "CMake", "CoffeeScript", "Common Lisp", "Cypher", "Cython", "Crystal", "CSS", "CQL",
  "D", "Dart", "diff", "Django", "Dockerfile", "DTD", "Dylan", "EBNF", "ECL", "edn", "Eiffel", "Elm",
  "Embedded JavaScript", "Embedded Ruby", "Erlang", "Esper", "Factor", "FCL", "Forth", "Fortran", "F#", "Gas",
  "Gherkin", "GitHub Flavored Markdown", "Go", "Groovy", "HAML", "Haskell", "Haskell (Literate)", "Haxe", "HXML",
  "ASP.NET", "HTML", "HTTP", "IDL", "Pug", "Java", "Java Server Pages", "JavaScript", "JSON", "JSON-LD", "JSX",
  "Jinja2", "Julia", "Kotlin", "LESS", "LiveScript", "Lua", "Markdown", "mIRC", "MariaDB SQL", "Mathematica",
  "Modelica", "MUMPS", "MS SQL", "mbox", "MySQL", "Nginx", "NSIS", "NTriples", "Objective-C", "Objective-C++",
  "OCaml", "Octave", "Oz", "Pascal", "PEG.js", "Perl", "PHP", "Pig", "Plain Text", "PLSQL", "PostgreSQL",
  "PowerShell", "Properties files", "ProtoBuf", "Python", "Puppet", "Q", "R", "reStructuredText", "RPM Changes",
  "RPM Spec", "Ruby", "Rust", "SAS", "Sass", "Scala", "Scheme", "SCSS", "Shell", "Sieve", "Slim", "Smalltalk",
  "Smarty", "Solr", "SML", "Soy", "SPARQL", "Spreadsheet", "SQL", "SQLite", "Squirrel", "Stylus", "Swift", "sTeX",
  "LaTeX", "SystemVerilog", "Tcl", "Textile", "TiddlyWiki", "Tiki wiki", "TOML", "Tornado", "troff", "TTCN",
  "TTCN_CFG", "Turtle", "TypeScript", "TypeScript-JSX", "Twig", "Web IDL", "VB.NET", "VBScript", "Velocity",
  "Verilog", "VHDL", "Vue.js Component", "XML", "XQuery", "Yacas", "YAML", "Z80", "mscgen", "xu", "msgenny", "WebAssembly",
];
const languageDisplayNames = new Map(languageNames.map(name => [name.toLowerCase(), name]));
for (const [name, ...aliases] of [
  ["C++", "cpp"], ["C#", "csharp", "cs"], ["CoffeeScript", "coffee", "coffee-script"], ["Common Lisp", "lisp"],
  ["F#", "fsharp"], ["ASP.NET", "asp", "aspx"], ["HTML", "xhtml"], ["Pug", "jade"], ["Java Server Pages", "jsp"],
  ["JavaScript", "ecmascript", "js", "node"], ["JSON", "json5"], ["JSON-LD", "jsonld"], ["Julia", "jl"],
  ["LiveScript", "ls"], ["Objective-C", "objc"], ["Objective-C++", "objc++"], ["Properties files", "ini", "properties"],
  ["R", "rscript"], ["reStructuredText", "rst"], ["Ruby", "jruby", "macruby", "rake", "rb", "rbx"],
  ["Shell", "bash", "sh", "zsh"], ["Soy", "closure template"], ["SPARQL", "sparul"], ["Spreadsheet", "excel", "formula"],
  ["LaTeX", "tex"], ["TypeScript", "ts"], ["TypeScript-JSX", "tsx"], ["XML", "rss", "wsdl", "xsd"], ["YAML", "yml"],
]) { for (const alias of aliases) { languageDisplayNames.set(alias, name); } }

/** The caller's fence language is always rendered as text, never interpreted as markup. */
export function codeBlockLanguageLabel(language: string, _source = ""): string {
  return languageDisplayNames.get(language.toLowerCase()) ?? language;
}

/** Public clipboard boundary: invoked only by a current control's user activation. */
export function writeCodeBlockText(source: string): Promise<void> {
  return navigator.clipboard.writeText(source);
}

interface DocumentControls { controls: Set<(leaving?: boolean) => void>; observer: MutationObserver; leave: () => void }
const documentControls = new WeakMap<Document, DocumentControls>();

/** Share a single removal observer between all code controls in a document. */
function watchDocument(document: Document, check: (leaving?: boolean) => void): () => void {
  const view = document.defaultView, Mutation = view?.MutationObserver;
  if (!Mutation) { return () => {}; }
  let record = documentControls.get(document);
  if (!record) {
    const controls = new Set<(leaving?: boolean) => void>();
    const observer = new Mutation(() => { for (const inspect of [...controls]) { inspect(); } });
    const leave = (): void => { for (const inspect of [...controls]) { inspect(true); } };
    record = { controls, observer, leave };
    documentControls.set(document, record);
    observer.observe(document, { childList: true, subtree: true });
    view.addEventListener?.("pagehide", leave);
  }
  record.controls.add(check);
  return () => {
    record!.controls.delete(check);
    if (!record!.controls.size) {
      record!.observer.disconnect();
      view?.removeEventListener?.("pagehide", record!.leave);
      documentControls.delete(document);
    }
  };
}

/** One source-bound control; asynchronous completions never outlive its original owner. */
export function mountCodeBlockControl(options: CodeBlockControlOptions): CodeBlockControl {
  const { owner, root, source, kind } = options, document = owner.ownerDocument;
  const element: HTMLElement = document.createElement(kind === "reading" ? "button" : "span");
  element.className = kind === "reading" ? "copy-code-button" : "code-block-flair";
  if (kind === "reading") { (element as HTMLButtonElement).type = "button"; }
  const label = kind === "live-preview" ? codeBlockLanguageLabel(options.language ?? "", source) : "";
  if (kind === "live-preview") { element.dataset.language = options.language ?? ""; }
  const render = (state: "idle" | "copied" | "error"): void => {
    if (kind === "reading") {
      element.classList.toggle("is-copied", state === "copied");
      element.classList.toggle("is-copy-error", state === "error");
      element.dataset.copyState = state;
    }
    const description = state === "copied" ? "Copied" : state === "error" ? "Copy failed" : "Copy";
    element.title = description; element.setAttribute("aria-label", description);
    if (label) { element.textContent = label; }
    else { element.replaceChildren(icon(state === "copied" && kind === "reading" ? "lucide-check" : "lucide-copy")); }
  };
  render("idle"); owner.appendChild(element);

  let disposed = false, sequence = 0, timer: ReturnType<typeof setTimeout> | undefined;
  let unwatch: () => void = () => {};
  const topology = (): boolean => root.ownerDocument === document && owner.ownerDocument === document && element.ownerDocument === document
    && root.isConnected && owner.isConnected && element.isConnected && root.contains(owner) && element.parentElement === owner;
  let attached = topology();
  const active = (): boolean => !disposed && topology() && options.current();
  const clearTimer = (): void => { if (timer !== undefined) { clearTimeout(timer); timer = undefined; } };
  const dispose = (): void => {
    if (disposed) { return; }
    disposed = true; sequence++; clearTimer(); unwatch();
    element.removeEventListener("click", activate);
    element.remove();
  };
  const inspect = (leaving = false): void => {
    if (leaving) { dispose(); }
    else if (topology()) { attached = true; }
    else if (attached || root.ownerDocument !== document || owner.ownerDocument !== document || element.parentElement !== owner) { dispose(); }
  };
  const copy = async (): Promise<void> => {
    if (!active()) { inspect(); return; }
    const attempt = ++sequence;
    clearTimer(); if (kind === "reading") { render("idle"); }
    let copied = false;
    try { await (options.writeText ?? writeCodeBlockText)(source); copied = true; }
    catch { /* Clipboard errors do not expose source text or host error details. */ }
    if (attempt !== sequence || !active()) { inspect(); return; }
    if (copied) { options.onCopied?.(); } else { options.onCopyFailed?.(); }
    if (kind !== "reading") { return; }
    if (attempt !== sequence || !active()) { inspect(); return; }
    render(copied ? "copied" : "error");
    timer = setTimeout(() => {
      timer = undefined;
      if (attempt !== sequence || !active()) { inspect(); return; }
      render("idle");
    }, CODE_COPY_FEEDBACK_MS);
  };
  function activate(event: MouseEvent): void { if (kind === "reading") { event.preventDefault(); } void copy(); }
  element.addEventListener("click", activate);
  unwatch = watchDocument(document, inspect);
  return { element, dispose };
}
