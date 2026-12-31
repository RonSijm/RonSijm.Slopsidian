import assert from 'node:assert/strict';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {resolve,join} from 'node:path';
const root=resolve(import.meta.dirname,'../..'),privateRoot=join(root,'.runtime/continuation-menus-2026-12-30c'),path=join(privateRoot,'client/workspace.ts'),source=await readFile(path),sha=b=>createHash('sha256').update(b).digest('hex');
const receipt=JSON.parse(await readFile(join(import.meta.dirname,'candidate-1-source-archive.json'),'utf8')),expected=receipt.entries.find(e=>e.path==='client/workspace.ts');assert.equal(sha(source),expected.sha256,'Private production input must still be exact C1');
const dir=join(import.meta.dirname,'navigation-save-fix-1');await mkdir(dir);await writeFile(join(dir,'workspace-before.ts'),source,{flag:'wx'});
let text=source.toString('utf8');
const old=`    let saved: NavigationSaveReceipt | undefined;
    await view.session?.save(false, receipt => { saved = receipt; });
    const receipt = saved as NavigationSaveReceipt | undefined;
    if (opening && oldSession && oldDocument && receipt && receipt.previous === oldDocument && receipt.document === oldSession.document
      && receipt.root === oldSession.originRoot && receipt.text === oldText && receipt.document.content === oldText
      && view.session === oldSession && view.file === oldFile && oldSession.text === oldText
      && view.editor.cm.state.doc === oldEditorDocument && view.editor.cm.state.selection === oldSelection) {
      oldDocument = receipt.document;
      opening({ view, session: oldSession, receipt, editorDocument: oldEditorDocument!, selection: oldSelection! });
    }`;
assert.equal(text.split(old).length,2);
text=text.replace(old,`    const receipt = await this.saveMarkdownForNavigation(view, opening);
    if (opening && receipt && receipt.previous === oldDocument) { oldDocument = receipt.document; }`);
const marker='  async setLeafState(leaf: WorkspaceLeaf, state: ViewState, current?: NavigationOwnerGuard): Promise<void> {';assert.equal(text.split(marker).length,2);
const helper=`  /** Share the ordinary SaveGate acknowledgement with the exact request that saved this source. */
  private async saveMarkdownForNavigation(view: MarkdownView, opening?: OpeningViewGuard): Promise<NavigationSaveReceipt | undefined> {
    if (!opening) { await view.session?.save(); return; }
    opening();
    const session = view.session, file = view.file, document = session?.document, text = session?.text;
    const editor = view.editor, cm = editor.cm, editorDocument = cm.state.doc, selection = cm.state.selection;
    let saved: NavigationSaveReceipt | undefined;
    await session?.save(false, receipt => { saved = receipt; });
    const receipt = saved as NavigationSaveReceipt | undefined;
    if (opening && session && document && receipt && receipt.previous === document && receipt.document === session.document
      && receipt.root === session.originRoot && receipt.text === text && receipt.document.content === text
      && view.leaf.view === view && view.session === session && view.file === file && session.text === text
      && view.editor === editor && editor.cm === cm && cm.state.doc === editorDocument && cm.state.selection === selection) {
      opening({ view, session, receipt, editorDocument, selection });
    }
    opening?.();
    return receipt;
  }

`;
text=text.replace(marker,helper+marker);
const eager=`        await leaf.session?.save();
        opening?.();
      }
      if (previous._loaded && previous instanceof TextFileView`;
assert.equal(text.split(eager).length,2);text=text.replace(eager,`        if (previous instanceof MarkdownView) { await this.saveMarkdownForNavigation(previous, opening); }
        else { await leaf.session?.save(); }
        opening?.();
      }
      if (previous._loaded && previous instanceof TextFileView`);
await writeFile(path,text);await writeFile(join(dir,'workspace-after.ts'),text,{flag:'wx'});const record={status:'private-production-correction-awaiting-tests',path:'client/workspace.ts',before:{bytes:source.length,sha256:sha(source)},after:{bytes:Buffer.byteLength(text),sha256:sha(text)},reason:'The actual applyLeafState eager SaveGate ran before loadMarkdownView and invalidated its own captured source document. Both save boundaries now use the same genuine receipt handoff; stale or foreign acknowledgements remain ineligible.'};await writeFile(join(dir,'delta.json'),JSON.stringify(record,null,2)+'\n',{flag:'wx'});console.log(JSON.stringify(record));
