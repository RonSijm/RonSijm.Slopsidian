import assert from 'node:assert/strict';
const q=JSON.stringify;
export async function assertFilesSelectionVisual(client,selector,surface,phase,detail){
 const proof=await client.evaluate(`(()=>{const rows=[...document.querySelectorAll(${q(selector)})],probe=document.createElement('span');probe.style.cssText='position:fixed;left:-10000px;top:-10000px;background:var(--background-modifier-active-hover);color:var(--text-normal)';document.body.append(probe);const style=getComputedStyle(probe),expected={background:style.backgroundColor,color:style.color},actual=rows.map(e=>{const s=getComputedStyle(e);return{path:e.dataset.explorerPath??e.dataset.notePath??e.parentElement.dataset.folderPath,background:s.backgroundColor,color:s.color}});probe.remove();return{expected,actual,phase:${q(phase)}}})()`);
 (detail.visualStyles??=[]).push({surface,...proof});assert.ok(proof.actual.length>=2);assert.notEqual(proof.expected.background,'rgba(0, 0, 0, 0)');
 for(const row of proof.actual){assert.equal(row.background,proof.expected.background,'Selected '+surface+' row must have a visible theme selection highlight: '+row.path);assert.equal(row.color,proof.expected.color)}
}
