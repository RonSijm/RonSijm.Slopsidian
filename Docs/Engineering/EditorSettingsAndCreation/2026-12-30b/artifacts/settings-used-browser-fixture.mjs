/** This function executes in the actual isolated browser, using genuine OPFS handles. */
export async function prepareBrowserFixture(name,inputs,manifest,reconnect=false) {
  if(!/^Budget-[a-f0-9-]{36}$/.test(name)||globalThis.__budgetMount)throw Error("Invalid or duplicated owned OPFS fixture");
  const storage=await navigator.storage.getDirectory();let handle;
  if(reconnect)handle=await storage.getDirectoryHandle(name);else{try{await storage.getDirectoryHandle(name);throw Error("OPFS fixture already exists")}catch(error){if(error.name!=="NotFoundError")throw error}handle=await storage.getDirectoryHandle(name,{create:true})}
  if(await handle.queryPermission({mode:"readwrite"})!=="granted")throw Error("OPFS must have existing writable permission");
  const state=globalThis.__budgetMount={storage,handle,name,manifest,ready:false,error:null,pickerCalls:0,pickerOriginal:window.showDirectoryPicker,pickerDescriptor:Object.getOwnPropertyDescriptor(window,"showDirectoryPicker"),root:null};
  state.owned=async()=>{if(__budgetMount!==state||!await handle.isSameEntry(await storage.getDirectoryHandle(name)))throw Error("OPFS directory identity changed")};
  state.installPicker=()=>{state.picker=function(options){if(options?.id!=="vault-dotnet-open"||options.mode!=="readwrite")throw Error("Unexpected picker invocation");state.pickerCalls++;return state.owned().then(()=>handle)};Object.defineProperty(window,"showDirectoryPicker",{configurable:true,writable:true,value:state.picker})};
  state.restorePicker=()=>{if(window.showDirectoryPicker!==state.picker)throw Error("Different picker owner");if(state.pickerDescriptor)Object.defineProperty(window,"showDirectoryPicker",state.pickerDescriptor);else delete window.showDirectoryPicker};
  state.verify=async()=>{
    await state.owned();let cursor=0,checked=0;const digest=async bytes=>[...new Uint8Array(await crypto.subtle.digest("SHA-256",bytes))].map(n=>n.toString(16).padStart(2,"0")).join("");
    await Promise.all(Array.from({length:4},async()=>{for(;;){const entry=state.manifest[cursor++];if(!entry)return;let parent=handle;const parts=entry.path.split("/"),name=parts.pop();for(const part of parts)parent=await parent.getDirectoryHandle(part);const bytes=await(await(await parent.getFileHandle(name)).getFile()).arrayBuffer();if(bytes.byteLength!==entry.bytes||await digest(bytes)!==entry.sha256)throw Error("Fixture bytes changed: "+entry.path);checked++}}));return{files:checked,originalBytesExact:true,sameDirectory:await handle.isSameEntry(await storage.getDirectoryHandle(name))};
  };
  state.seedTask=(async()=>{
    if(!reconnect){const dirs=new Map([["",handle]]);for(const[path]of inputs){const parts=path.split("/");parts.pop();let key="",parent=handle;for(const part of parts){key+=(key?"/":"")+part;if(!dirs.has(key))dirs.set(key,await parent.getDirectoryHandle(part,{create:true}));parent=dirs.get(key)}}let cursor=0;
      await Promise.all(Array.from({length:4},async()=>{for(;;){const entry=inputs[cursor++];if(!entry)return;const[path,text]=entry,slash=path.lastIndexOf("/"),parent=dirs.get(slash<0?"":path.slice(0,slash)),file=await parent.getFileHandle(path.slice(slash+1),{create:true}),stream=await file.createWritable();try{await stream.write(text);await stream.close()}catch(error){await stream.abort().catch(()=>{});throw error}}}));
    }
    inputs=null;state.installPicker();state.ready=true;
  })().catch(error=>{state.error=error.stack??String(error)});
  return {name,reconnect,genuineOPFS:handle instanceof FileSystemDirectoryHandle};
}
