export {peer,bookmarks} from '../bookmark-context-menus-2026-12-29/fixture.mjs';
import {notes as originalNotes} from '../bookmark-context-menus-2026-12-29/fixture.mjs';
import {inputs as originalInputs} from '../semantic-feedback-colors-2026-12-29/fixture.mjs';
export const notes=[...originalNotes,['Assets/Blob.bin','\u0000\u0001Synthetic binary Ω\u0000\u00ff']];
export function inputs(theme='obsidian'){
 const seed=originalInputs(theme);seed.push(notes.at(-1));
 const preferences=seed.find(entry=>entry[0]==='.obsidian/app.json');preferences[1]=JSON.stringify({...JSON.parse(preferences[1]),showUnsupportedFiles:true});
 const core=seed.find(entry=>entry[0]==='.obsidian/core-plugins.json');core[1]=JSON.stringify([...JSON.parse(core[1]),'outline']);return seed;
}
