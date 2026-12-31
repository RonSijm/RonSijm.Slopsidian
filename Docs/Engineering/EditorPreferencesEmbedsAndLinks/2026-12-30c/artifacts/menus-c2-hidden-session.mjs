import assert from "node:assert/strict";
import { spawn, execFile } from "node:child_process";
import { once } from "node:events";
import { randomUUID } from "node:crypto";
import { readFile,writeFile,mkdir,appendFile } from "node:fs/promises";
import { join,resolve } from "node:path";
import { promisify } from "node:util";
import { setTimeout as delay } from "node:timers/promises";
import { createRequire } from "node:module";
import { connectCdp } from "../../tools/performance/cdp.mjs";
import { createErrorLogAudit } from "../../tools/error-log-audit.mjs";
const {acknowledgedQuit,ack,request,fixtureDrainScript}=createRequire(import.meta.url)("../../tools/web-smoke-quit.cjs"),exec=promisify(execFile);

export async function launchPerformanceSession({root,host,executable,vault,profile,dataDirectory,url,output}) {
  await mkdir(output,{recursive:true});const report={host,status:"running",startedAt:new Date().toISOString(),mode:"background",exceptions:[],consoleErrors:[],dialogs:[]};
  const nonce=randomUUID(),profileName="budget-"+nonce,env={...process.env,SLOPSIDIAN_SMOKE_FOREGROUND:"0",SLOPSIDIAN_SMOKE_DEADLINE_MS:"300000",SLOPSIDIAN_NATIVE_FILE_SHELL_RECORD:"1",DOTNET_CLI_TELEMETRY_OPTOUT:"1",...(dataDirectory?{SLOPSIDIAN_DATA_DIR:dataDirectory}:{})};
  const args=host==="native"?["--smoke","--smoke-profile=budget",`--vault=${vault}`,"--remote-debugging-address=127.0.0.1","--remote-debugging-port=0"]:[join(root,"tools/web-smoke-host.cjs"),"--allow-app-popouts","--allow-settings-window","--site="+url,"--profile="+profile,"--fixture="+vault,"--quit-nonce="+nonce,"--disable-features=CalculateNativeWinOcclusion","--disable-background-timer-throttling","--disable-renderer-backgrounding"];
  await writeFile(join(output,"host-live.log"),"");let logWrites=Promise.resolve();
  const start=performance.now(),child=spawn(executable,args,{cwd:root,env,windowsHide:true,stdio:["pipe","pipe","pipe"]});report.pid=child.pid;let log="",endpoint,exitRecord,forced=false,resolveExit,resolveAck;
  let resolveClosed;const closed=new Promise(r=>resolveClosed=r),exited=new Promise(r=>resolveExit=r),acked=new Promise(r=>resolveAck=r),audit=createErrorLogAudit(output,host+"-performance"),connections=[];
  child.once("close",()=>resolveClosed());
  child.once("exit",(exitCode,signal)=>{exitRecord={exitCode,signal};resolveExit(exitRecord)});child.once("error",error=>{report.spawnError=String(error)});
  for(const stream of[child.stdout,child.stderr])stream.on("data",b=>{log+=b;logWrites=logWrites.then(()=>appendFile(join(output,"host-live.log"),b)).catch(error=>{report.logWriteError=String(error)});const match=log.match(/DevTools listening on ws:\/\/127\.0\.0\.1:(\d+)\//);if(match)endpoint="http://127.0.0.1:"+match[1];if(log.split(/\r?\n/).includes(ack(nonce)))resolveAck(true)});
  const until=async(fn,label,timeout=90000)=>{const end=Date.now()+timeout;while(Date.now()<end){if(exitRecord)throw Error("Owned "+host+" exited during "+label+": "+JSON.stringify(exitRecord)+"\n"+log.slice(-3000));if(report.spawnError)throw Error(report.spawnError);const value=await fn();if(value)return value;await delay(25)}throw Error("Timed out waiting for "+label)};
  const stopOwned=async()=>{if(!exitRecord){forced=true;child.kill();await Promise.race([exited,delay(5000).then(()=>{throw Error("Owned performance host did not terminate")})])}};
  let page,browser;
  try{
    await until(()=>endpoint,"owned debugging endpoint");const version=await(await fetch(endpoint+"/json/version")).json();browser=await connectCdp(version.webSocketDebuggerUrl);connections.push(browser);
    const target=await until(async()=>{const pages=(await(await fetch(endpoint+"/json/list")).json()).filter(t=>t.type==="page"&&/^http:\/\/127\.0\.0\.1:\d+\//.test(t.url));assert.ok(pages.length<=1,"Only the owned application page is allowed");return pages[0]},"owned application target");
    page=await connectCdp(target.webSocketDebuggerUrl);connections.push(page);page.onEvent(message=>{audit.onEvent(message);if(message.method==="Runtime.exceptionThrown")report.exceptions.push(message.params.exceptionDetails);if(message.method==="Page.javascriptDialogOpening")report.dialogs.push(message.params);if(message.method==="Runtime.consoleAPICalled"&&message.params.type==="error")report.consoleErrors.push((message.params.args??[]).map(a=>a.value??a.description).join(" "))});
    await page.send("Runtime.enable");await page.send("Page.enable");await page.send("Emulation.setFocusEmulationEnabled",{enabled:true});await page.send("Emulation.setDeviceMetricsOverride",{width:1280,height:900,deviceScaleFactor:1,mobile:false});
    await until(()=>page.evaluate('typeof app!=="undefined"&&app.workspace&&app.settingsController&&typeof slopsidianDiagnostics!=="undefined"&&!document.querySelector(".web-loading")'),"actual application shell");report.shellMs=performance.now()-start;
    if(host==="browser")assert.equal(await page.evaluate('document.body.classList.contains("is-browser")&&typeof require==="undefined"'),true);
    return{page,browser,report,start,endpoint,child,until,
      async memory(){
        const info=await browser.send("SystemInfo.getProcessInfo");
        const backendPid=host==="native"?Number(log.match(/DOTNET_HOST_PID (\d+)/)?.[1]):null;
        if(host==="native")assert.ok(Number.isInteger(backendPid)&&backendPid>0,"The actual native backend must be included in memory accounting");
        const pids=[...new Set([child.pid,...info.processInfo.map(p=>p.id),...(backendPid?[backendPid]:[])])];
        assert.ok(pids.every(p=>Number.isInteger(p)&&p>0));
        const result=await exec("powershell.exe",["-NoProfile","-NonInteractive","-Command",`Get-Process -Id ${pids.join(",")} -ErrorAction Stop | Select-Object Id,WorkingSet64,PeakWorkingSet64,PrivateMemorySize64 | ConvertTo-Json -Compress`],{windowsHide:true});
        const values=JSON.parse(result.stdout),processes=Array.isArray(values)?values:[values];
        assert.deepEqual(processes.map(p=>p.Id).sort((a,b)=>a-b),pids.toSorted((a,b)=>a-b));
        return{processes,workingSetBytes:processes.reduce((s,p)=>s+p.WorkingSet64,0),sumProcessPeakWorkingSetBytes:processes.reduce((s,p)=>s+p.PeakWorkingSet64,0),mainHeap:await page.send("Runtime.getHeapUsage"),scope:"Owned Chromium process IDs plus native backend; sum of per-process peaks is not a simultaneous peak. Dedicated-worker threads are included in renderer process working set."};
      },
      async checkpoint(phase){report.phase=phase;await writeFile(join(output,"progress.json"),JSON.stringify(report,null,2)+"\n")},
      async close(){let error;try{
        await audit.flush(page.evaluate);const drain=await page.evaluate(fixtureDrainScript());assert.equal(drain.drained,true);assert.equal(await page.evaluate("app.workspace.hasUnsavedChanges"),false);assert.deepEqual(report.consoleErrors,[],"Unexpected runtime console errors before normal shutdown");
        if(host==="browser"){await page.evaluate("slopsidian.prepareClose()");assert.equal(await page.evaluate("app.changingVault"),true);await audit.flush(page.evaluate);drain.preparedClose=true;const quit=await acknowledgedQuit({drain:async()=>drain,sendRequest:()=>page.evaluate(`console.log(${JSON.stringify(request(nonce))})`),acked,exited,kill:stopOwned});report.shutdown=quit;assert.equal(quit.acknowledged,true);assert.equal(quit.exited,true);assert.equal(quit.forced,false);assert.equal(quit.deadlineHit,false)}else{
          const stopped=performance.now();void browser.send("Browser.close").catch(()=>{});let timer;try{report.exit=await Promise.race([exited,new Promise((_,no)=>timer=setTimeout(()=>no(Error("Native performance host failed the 10-second normal-exit gate")),10000))])}finally{clearTimeout(timer)}report.shutdown={exited:true,forced:false,elapsedMs:performance.now()-stopped,deadlineMs:10000};
        }
        await closed;await logWrites;assert.equal(report.logWriteError,undefined);await audit.drain(page.socket);assert.deepEqual(exitRecord,{exitCode:0,signal:null});assert.equal(forced,false);assert.deepEqual(report.exceptions,[]);assert.deepEqual(report.dialogs,[]);
        const states=log.split(/\r?\n/).filter(l=>l.startsWith(host==="native"?"SMOKE_WINDOW_STATE ":"WEB_SMOKE_WINDOW_STATE ")).map(l=>JSON.parse(l.slice(l.indexOf(" ")+1)));assert.ok(states.length);for(const s of states){assert.equal(s.isVisible,false);assert.equal(s.isFocused,false);assert.equal(s.events.show,0);assert.equal(s.events.focus,0)}report.windows={count:new Set(states.map(s=>s.id)).size,show:0,focus:0,states};assert.equal(audit.finish(report,log),true);report.status="passed";
      }catch(e){error=e;report.status="failed";report.error=e.stack;await stopOwned()}finally{for(const c of connections)c.close();await writeFile(join(output,"host.log"),log);await writeFile(join(output,"session.json"),JSON.stringify(report,null,2)+"\n")}if(error)throw error},
      async abort(error){report.status="failed";report.error=error.stack;try{await stopOwned()}finally{for(const c of connections)c.close();await writeFile(join(output,"host.log"),log);await writeFile(join(output,"session.json"),JSON.stringify(report,null,2)+"\n")}}
    };
  }catch(error){try{await stopOwned()}finally{for(const c of connections)c.close();report.status="failed";report.error=error.stack;await writeFile(join(output,"host.log"),log);await writeFile(join(output,"session.json"),JSON.stringify(report,null,2)+"\n")}throw error}
}
