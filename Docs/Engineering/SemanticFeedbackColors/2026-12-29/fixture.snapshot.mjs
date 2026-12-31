export {peer,notes,bookmarks} from '../bookmark-context-menus-2026-12-29/fixture.mjs';
import {inputs as originalInputs} from '../bookmark-context-menus-2026-12-29/fixture.mjs';
export function inputs(theme='obsidian'){const values=originalInputs(theme);if(theme==='moonstone'){const item=values.find(e=>e[0]==='.obsidian/appearance.json');item[1]=JSON.stringify({theme,accentColor:'#fff176'})}return values}
