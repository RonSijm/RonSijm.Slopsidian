import assert from 'node:assert/strict';
export const SVG_EMBED_INPUTS=Object.freeze({
  'SVG embed acceptance.md':'# Local SVG embeds Ω\n\nOrdinary local SVG, removed active/external content, then malformed XML. Synthetic local fixtures.\n\n![[Slides menus picture.svg]]\n\n![[SVG embed unsafe.svg]]\n\n![[SVG embed malformed.svg]]\n',
  'SVG embed unsafe.svg':'<svg xmlns="http://www.w3.org/2000/svg" width="240" height="100" onload="globalThis.__slopsidianSvgExecuted=true"><script>globalThis.__slopsidianSvgExecuted=true</script><foreignObject width="240" height="100"><p xmlns="http://www.w3.org/1999/xhtml">Active foreign markup</p></foreignObject><image href="https://slopsidian-svg.invalid/leak.png" width="240" height="100"/><rect width="240" height="100" fill="#35634c"/><text x="14" y="58" fill="white" font-size="20">Sanitized local Ω</text></svg>\n',
  'SVG embed malformed.svg':'<svg xmlns="http://www.w3.org/2000/svg"><rect></svg>\n',
});
const invoke=fn=>`(${fn.toString()})()`;
async function prepareSvg(){
  const p=__historyMenuFixture,l=p.w.createTab(p.imageLeaf.parent);p.owned.push(l);p.slides.extra.push(l);p.svgEmbed={leaf:l,priorActive:p.w.activeLeaf,urls:new Set(p.imagePorts.urls)};
  await l.setViewState({type:'markdown',state:{file:'SVG embed acceptance.md',mode:'preview',source:false},active:false});p.w.setActiveLeaf(l,{focus:false});await p.w.whenIdle();
  Object.assign(p.svgEmbed,{view:l.view,session:l.session,saved:l.session.document,text:l.session.text});return{id:l.id,path:l.view.file.path};
}
async function inspectSvg(){
  const p=__historyMenuFixture,f=p.svgEmbed,l=f.leaf,v=l.view,root=v.getMode()==='preview'?v.previewEl:v.sourceEl,images=[];
  for(const image of root.querySelectorAll('img[data-svg-sanitized]')){const blob=p.imagePorts.urlBlobs.get(image.src);if(!blob)throw Error('The rendered SVG must retain its actual owned Blob');images.push({width:image.naturalWidth,height:image.naturalHeight,complete:image.complete,sanitized:image.dataset.svgSanitized,blocked:image.dataset.svgBlocked??'',mime:blob.type,markup:await blob.text(),ownerDocument:image.ownerDocument===v.containerEl.ownerDocument});}
  return{mode:v.getMode(),source:v.isSourceMode,images,errors:[...root.querySelectorAll('.reading-embed-error')].map(e=>e.textContent),warnings:[...root.querySelectorAll('.reading-embed-warning')].map(e=>({text:e.textContent,readable:e.getBoundingClientRect().width>0&&e.getBoundingClientRect().height>0})),executed:globalThis.__slopsidianSvgExecuted===true,sourceExact:l.view===f.view&&l.session===f.session&&l.session.document===f.saved&&l.session.text===f.text&&!l.session.dirty};
}
export async function checkSvgEmbeds({client,evaluate,capture,pass,report}){
  const detail=report.svgEmbeds={status:'running',checks:[],observations:[]};let initial;
  const accept=message=>{detail.checks.push(message);pass(message);};
  try{
    initial=detail.initial=await evaluate(invoke(prepareSvg));
    for(const mode of['reading','live-preview']){
      if(mode==='live-preview')await evaluate(`(async()=>{const p=__historyMenuFixture,l=p.svgEmbed.leaf;await l.setViewState({type:'markdown',state:{file:'SVG embed acceptance.md',mode:'source',source:false},active:false});p.w.setActiveLeaf(l,{focus:false});await p.w.whenIdle()})()`);
      await client.wait(`(()=>{const l=app.workspace.getLeafById('${initial.id}'),r=l.view.getMode()==='preview'?l.view.previewEl:l.view.sourceEl;return r.querySelectorAll('img[data-svg-sanitized=true]').length===2&&[...r.querySelectorAll('img[data-svg-sanitized]')].every(i=>i.naturalWidth===240)&&!!r.querySelector('.reading-embed-error')})()`,'actual sanitized SVG embeds and explicit malformed XML');
      const observed=await evaluate(invoke(inspectSvg));detail.observations.push({label:mode,...observed});assert.equal(observed.sourceExact,true);assert.equal(observed.executed,false);assert.equal(observed.images.length,2);
      for(const image of observed.images){assert.equal(image.complete,true);assert.equal(image.width,240);assert.equal(image.height,100);assert.equal(image.mime,'image/svg+xml');assert.equal(image.ownerDocument,true);assert.equal(image.sanitized,'true');assert.doesNotMatch(image.markup,/<script|onload|foreignObject|slopsidian-svg\.invalid/i);}
      assert.equal(observed.images.filter(i=>i.blocked).length,1);assert.match(observed.images.find(i=>i.blocked).blocked,/script.*element/);assert.match(observed.images.find(i=>i.blocked).blocked,/external reference/);assert.equal(observed.warnings.length,1);assert.equal(observed.warnings[0].readable,true);assert.match(observed.errors.join('\n'),/SVG embed malformed\.svg.*not well-formed/);await capture('view-image-svg-embed-'+mode);
      accept('Actual '+mode+' decodes sanitized local SVG at its intrinsic size, strips and reports script/event/foreign/external content, rejects malformed XML visibly, and preserves source/session/version without executing or fetching active content.');
    }
    detail.status='passed';
  }catch(error){detail.status='failed';detail.error=error.stack;throw error;}
  finally{
    if(initial){detail.cleanup=await evaluate(`(async()=>{const p=__historyMenuFixture,f=p.svgEmbed,l=f.leaf;if(l.view!==f.view||l.session!==f.session||l.session.document!==f.saved||l.session.text!==f.text||l.session.dirty)throw Error('Refuse closing a changed SVG embed source');await p.w.closeLeaf(l);p.w.setActiveLeaf(p.slides.active,{focus:false});await p.w.whenIdle();return{sourceExact:true,ownedClosed:!p.w.getLeafById(l.id),urlsRestored:p.imagePorts.urls.size===f.urls.size&&[...f.urls].every(u=>p.imagePorts.urls.has(u))}})()`);for(const value of Object.values(detail.cleanup))assert.equal(value,true);}
  }
  return detail;
}
