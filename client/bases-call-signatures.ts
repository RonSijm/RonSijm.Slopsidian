export type BaseCallType = "Any" | "Null" | "String" | "Number" | "Boolean" | "List" | "Object" | "Date" | "Duration" | "File" | "ThisFile" | "Formulas" | "Link" | "URL" | "Tag" | "RegExp" | "Image" | "HTML";
export interface BaseCallParameter { readonly types: readonly BaseCallType[]; readonly optional?: boolean; readonly variadic?: boolean; readonly nullable?: boolean }
export interface BaseCallSignature { readonly name: string; readonly parameters: readonly BaseCallParameter[] }
const required = (...types: BaseCallType[]): BaseCallParameter => ({ types });
const optional = (...types: BaseCallType[]): BaseCallParameter => ({ types, optional: true });
const variadic = (...types: BaseCallType[]): BaseCallParameter => ({ types, variadic: true });
// The native data-value base propagates Null; its broader Any base accepts Null.
const dataValue: BaseCallParameter = { types: ["Any"], nullable: false };
type Definitions = Readonly<Record<string, readonly BaseCallParameter[]>>;
const signatures = (definitions: Definitions): ReadonlyMap<string, BaseCallSignature> => new Map(Object.entries(definitions).map(([name, parameters]) => [name.toLowerCase(), { name, parameters }]));
const globals = signatures({
  now: [], today: [], random: [], date: [required("String", "Date")], duration: [required("String")], number: [dataValue], list: [dataValue],
  min: [variadic("Number")], max: [variadic("Number")], link: [required("String", "File"), optional("Any")],
  if: [required("Boolean"), required("Any"), optional("Any")],
  file: [required("String", "Link", "File")], image: [required("String", "File", "Link", "URL")], icon: [required("String")], html: [required("String")], escapeHTML: [required("String")],
});
const common = signatures({ toString: [], isTruthy: [], isType: [required("String")] });
const methods = new Map<BaseCallType, ReadonlyMap<string, BaseCallSignature>>([
  ["Null", signatures({ isEmpty: [] })],
  ["Tag", signatures({ matches: [required("String")] })],
  ["RegExp", signatures({ matches: [required("String")] })],
  ["Link", signatures({ linksTo: [required("File")], asFile: [] })],
  ["String", signatures({
    startsWith: [required("String")], endsWith: [required("String")], trim: [], title: [], isEmpty: [],
    replace: [required("String", "RegExp"), required("String")], reverse: [], lower: [], split: [required("String"), optional("Number")],
    contains: [required("String")], containsAny: [variadic("String")], containsAll: [variadic("String")],
    slice: [required("Number"), optional("Number")], repeat: [required("Number")],
  })],
  ["Number", signatures({ round: [optional("Number")], ceil: [], floor: [], abs: [], toFixed: [required("Number")], isEmpty: [] })],
  ["List", signatures({
    isEmpty: [], earliest: [], latest: [], median: [], mean: [], max: [], min: [], sum: [], stddev: [], join: [required("String")],
    reverse: [], flat: [], unique: [], contains: [required("Any")], containsAny: [variadic("Any")], containsAll: [variadic("Any")],
    slice: [required("Number"), optional("Number")], sort: [], map: [required("Any")], filter: [required("Boolean")], reduce: [required("Any"), required("Any")],
  })],
  ["Object", signatures({ isEmpty: [], keys: [], values: [], map: [required("Any")], filter: [required("Boolean")] })],
  ["Date", signatures({ format: [required("String")], date: [], time: [], relative: [], isEmpty: [] })],
  ["File", signatures({ asLink: [optional("Any")], hasLink: [required("File", "Link", "String")], inFolder: [required("String")], hasTag: [variadic("String")], hasProperty: [required("String")] })],
]);
/** Registry lookup is case insensitive; lazy expression forms retain their original spelling. */
export function baseGlobalSignature(name: string): BaseCallSignature | null { return globals.get(name.toLowerCase()) ?? null; }
export function baseMethodSignature(type: BaseCallType, name: string): BaseCallSignature | null {
  const key = name.toLowerCase();
  return methods.get(type)?.get(key) ?? (type === "ThisFile" ? methods.get("File")?.get(key) : ["Link", "URL", "Tag", "Image", "HTML"].includes(type) ? methods.get("String")?.get(key) : undefined) ?? common.get(key) ?? null;
}
