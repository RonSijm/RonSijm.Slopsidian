/** Actual OPFS and actual bundled configuration constructor; no synthetic DOM errors. */
export async function configurationSnapshotProbes() {
  const root = app.vault.rootPath, folder = await __budgetMount.handle.getDirectoryHandle('.obsidian');
  const initial = structuredClone((await app.configuration.read('app')).data), results = [];
  const error = value => ({name:value?.name,message:value?.message,status:value?.status,stack:value?.stack});
  const version = async bytes => [...new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))].map(n=>n.toString(16).padStart(2,'0')).join('');
  const text = data => '\ufeff'+JSON.stringify(data,null,2)+'\r\n';
  const documents = new Map();
  const write = async (id,data) => {
    const raw=typeof data==='string'?data:text(data),handle=await folder.getFileHandle(id+'.json',{create:true}),writer=await handle.createWritable();
    await writer.write(raw);await writer.close();
    documents.set(id,{data,raw,version:await version(new TextEncoder().encode(raw))});
  };
  const scope = () => {
    const context={vault:{rootPath:root,adapter:app.vault.adapter,configDir:app.vault.configDir}};
    const configuration=new app.configuration.constructor(context);configuration.pollMilliseconds=0;
    return{context,configuration};
  };
  const cached = (configuration,id) => {try{return{status:'readable',value:configuration.get(id,'futureConfigurationRead')}}catch(problem){return{status:'rejected',error:error(problem)}}};
  const outcome = promise => promise.then(document=>({status:'fulfilled',document:structuredClone(document)}),problem=>({status:'rejected',error:error(problem)}));
  const stamp = marker => ({...initial,futureConfigurationRead:{synthetic:true,marker,opaque:{keep:['λ',true,9001]}}});
  const wait = async promise => {let timer;try{return await Promise.race([promise,new Promise((_,no)=>{timer=setTimeout(()=>no(Error('Actual configuration read did not reach its declared hold boundary')),5000)})])}finally{clearTimeout(timer)}};

  const missing=await app.configuration.read('hotkeys');
  results.push({id:'initial-missing',configuration:'hotkeys',document:structuredClone(missing)});

  for(const reset of [false,true]) {
    const id='app',before=stamp('file-before-'+reset),after=stamp('file-after-'+reset);
    await write(id,before);const{configuration}=scope();await configuration.read(id);const owner=configuration.getOwner();
    const original=File.prototype.arrayBuffer;let entered=false,release,held,nativeError;
    const waiting=new Promise(resolve=>{held=resolve}),gate=new Promise(resolve=>{release=resolve});
    File.prototype.arrayBuffer=function(...args){
      if(!entered&&this.name===id+'.json'&&new Error().stack.includes('documentFromFile')){
        entered=true;held();return gate.then(()=>original.apply(this,args)).catch(problem=>{nativeError=error(problem);throw problem});
      }
      return original.apply(this,args);
    };
    let result;
    try{
      const request=outcome(configuration.read(id));await wait(waiting);await write(id,after);
      if(reset)configuration.clear();release();result=await request;
    }finally{File.prototype.arrayBuffer=original;release()}
    const cache=cached(configuration,id),current=await configuration.read(id);
    results.push({id:reset?'file-owner-reset':'file-recovery',configuration:id,nativeError,result,ownerChanged:configuration.getOwner()!==owner,cacheAfterRequest:cache,current:structuredClone(current),expected:documents.get(id),before});
  }

  for(const mode of ['recover','reset','missing','malformed']) {
    const id=mode==='missing'||mode==='malformed'?'types':'app',before=stamp('getFile-before-'+mode),after=mode==='malformed'?'{broken replacement':stamp('getFile-after-'+mode);
    await write(id,before);const{configuration}=scope();await configuration.read(id);const owner=configuration.getOwner();
    const original=FileSystemFileHandle.prototype.getFile;let entered=false,release,held,nativeError;
    const waiting=new Promise(resolve=>{held=resolve}),gate=new Promise(resolve=>{release=resolve});
    FileSystemFileHandle.prototype.getFile=function(...args){
      if(!entered&&this.name===id+'.json'&&new Error().stack.includes('documentFrom')){
        entered=true;held();return gate.then(()=>original.apply(this,args)).catch(async problem=>{
          nativeError=error(problem);
          if(mode!=='missing')await write(id,after);
          if(mode==='reset')configuration.clear();
          throw problem;
        });
      }
      return original.apply(this,args);
    };
    let result;
    try{
      const request=outcome(configuration.read(id));await wait(waiting);await folder.removeEntry(id+'.json');release();result=await request;
    }finally{FileSystemFileHandle.prototype.getFile=original;release()}
    const cache=cached(configuration,id);let current=null,physical=null;
    if(mode==='recover'||mode==='reset')current=await configuration.read(id);
    if(mode==='malformed')physical=await(await(await folder.getFileHandle(id+'.json')).getFile()).text();
    results.push({id:'getFile-'+mode,configuration:id,nativeError,result,ownerChanged:configuration.getOwner()!==owner,cacheAfterRequest:cache,current:current&&structuredClone(current),expected:documents.get(id),before,physical});
    if(id==='types')try{await folder.removeEntry('types.json')}catch(problem){if(problem.name!=='NotFoundError')throw problem}
  }

  {
    const id='types',before=stamp('persistent-before');await write(id,before);
    const{configuration}=scope();await configuration.read(id);
    const original=File.prototype.arrayBuffer,failures=[];let calls=0;
    File.prototype.arrayBuffer=async function(...args){
      if(this.name===id+'.json'&&new Error().stack.includes('documentFromFile')){
        calls++;if(calls>3)throw Error('Configuration recovery exceeded the declared diagnostic capacity');
        await write(id,stamp('persistent-rewrite-'+calls));
        try{return await original.apply(this,args)}catch(problem){failures.push(error(problem));throw problem}
      }
      return original.apply(this,args);
    };
    let result;
    try{result=await outcome(configuration.read(id))}finally{File.prototype.arrayBuffer=original}
    const cache=cached(configuration,id),current=await configuration.read(id);
    results.push({id:'persistent-snapshot',configuration:id,calls,nativeErrors:failures,result,cacheAfterRequest:cache,current:structuredClone(current),expected:documents.get(id),before});
    await folder.removeEntry('types.json');
  }

  await app.configuration.read('app');
  const retained=[];
  for(const entry of __budgetMount.manifest.filter(e=>e.path!=='.obsidian/app.json')){
    let current=__budgetMount.handle;const parts=entry.path.split('/'),name=parts.pop();for(const part of parts)current=await current.getDirectoryHandle(part);
    const bytes=await(await(await current.getFileHandle(name)).getFile()).arrayBuffer(),sha256=await version(bytes);
    if(sha256!==entry.sha256)throw Error('Unrelated fixture bytes changed: '+entry.path);
    retained.push({path:entry.path,bytes:bytes.byteLength,sha256});
  }
  let temporaryTypesRetained=false;try{await folder.getFileHandle('types.json');temporaryTypesRetained=true}catch(problem){if(problem.name!=='NotFoundError')throw problem}
  const physicalApp=await(await(await folder.getFileHandle('app.json')).getFile()).text();
  return{results,retained,temporaryTypesRetained,physicalApp,scope:'Wholly hidden real Chromium OPFS, actual BrowserVault requests and bundled VaultConfiguration constructor. Explicit per-case File/getFile holds use real writable commits/removals/native errors. Isolated configuration scope objects model lifecycle resets without replacing the mounted application. Native failures are caught only by declared diagnostic callers and retained, never injected, cleared or globally allowed. No direct deletion consumer or OS handler is invoked.'};
}
