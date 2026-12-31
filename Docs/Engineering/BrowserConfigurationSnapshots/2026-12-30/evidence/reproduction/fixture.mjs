import {readFileSync} from "node:fs";
const seed=JSON.parse(readFileSync(new URL("./fixture-seed.json",import.meta.url),"utf8"));
export function inputs(){return structuredClone(seed)}
