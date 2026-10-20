import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { spawn } from "node:child_process";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

// Only Node subprocesses execute. Every Electron API, native host spawn,
// network probe, application filesystem operation and dialog is a fake boundary.
const repository = fileURLToPath(new URL("../", import.meta.url)), main = resolve(process.env.SMOKE_STARTUP_BASELINE ?? join(repository, "desktop/main.cjs"));
const evidence = process.env.SMOKE_STARTUP_EVIDENCE_DIRECTORY ? resolve(process.env.SMOKE_STARTUP_EVIDENCE_DIRECTORY) : null;
let directory, preload, sequence = 0;
const fakeElectron = String.raw`
const Module = require('node:module'), fs = require('node:fs'), {EventEmitter} = require('node:events'), {PassThrough} = require('node:stream');
const mode = process.env.SMOKE_STARTUP_CASE, target = process.env.SMOKE_STARTUP_TARGET, originalLoad = Module._load, exit = process.exit.bind(process);
const mark = value => fs.writeSync(1, value + '\n');
process.on('exit', code => mark('FAKE_BOUNDARY_EXIT ' + JSON.stringify({code,capture:process.hasUncaughtExceptionCaptureCallback()})));
// Mirror Electron39's listener, but record even its invocation so merely
// adding a second ordinary listener cannot masquerade as capture/preemption.
process.on('uncaughtException', error => {mark('DEFAULT_UNCAUGHT_LISTENER');if(process.listenerCount('uncaughtException')>1)return;mark('NATIVE_DIALOG default ' + String(error?.message??error));exit(86)});
if(mode==='preexisting-capture')process.setUncaughtExceptionCaptureCallback(()=>{mark('PREEXISTING_CAPTURE_CALLED');exit(87)});
if(mode==='capture-unavailable')process.setUncaughtExceptionCaptureCallback=undefined;
if(mode==='capture-rejected')process.setUncaughtExceptionCaptureCallback=()=>{throw Error('capture installation refused')};
let backend, nextWindow=0;
const app=Object.assign(new EventEmitter(),{
 commandLine:{appendSwitch(name){mark('SWITCH '+name)}},setPath(){mark('APP_PROFILE')},setName(){},getVersion(){return 'fake'},getLocale(){return 'en-US'},
 exit(code){mark('APP_EXIT '+code);exit(code)},quit(){mark('APP_QUIT');exit(0)},
 whenReady(){mark('WHEN_READY');if(mode==='validate-only')return new Promise(()=>{});if(mode==='uncaught-before-ready'||mode==='rejection-before-ready'||mode==='primitive-rejection'){setImmediate(()=>{if(mode==='uncaught-before-ready')throw Error('injected early uncaught startup');Promise.reject(mode==='primitive-rejection'?'primitive startup rejection':Error('injected early rejected startup'))});return new Promise(()=>{})}if(mode==='caught-ready')return Promise.reject(Error('injected caught ready failure'));return Promise.resolve()}
});
const dialog={showErrorBox(...args){mark('NATIVE_DIALOG explicit '+args.join(' '))},showMessageBox(){mark('NATIVE_DIALOG message');throw Error('No fake dialog decisions are supplied')},showOpenDialog(){mark('NATIVE_DIALOG picker');throw Error('No picker results are supplied')}};
class Window extends EventEmitter{
 constructor(options){super();this.id=++nextWindow;this.options=options;this.webContents=new EventEmitter();this.webContents.mainFrame={url:'http://127.0.0.1:55555'};mark('BROWSER_WINDOW '+JSON.stringify(options));app.emit('browser-window-created',{},this)}
 getTitle(){return 'fake'}isDestroyed(){return false}isVisible(){return false}isFocused(){return false}
 loadURL(){mark('LOAD_URL');if(mode==='uncaught-after-window'){return new Promise(resolve=>{setImmediate(()=>{throw Error('injected uncaught after window')});setImmediate(resolve)})}return Promise.reject(Error('injected caught load failure'))}
}
const ipc=Object.assign(new EventEmitter(),{handle(){},removeHandler(){}}), electron={app,BrowserWindow:Window,dialog,ipcMain:ipc,safeStorage:{},session:{defaultSession:{webRequest:{onBeforeRequest(){},onBeforeSendHeaders(){}}}},shell:{openPath(){throw Error('OS shell must not run')}}};
const childProcess={spawn(executable,args,options){mark('BACKEND_SPAWN '+JSON.stringify({executable,windowsHide:options.windowsHide}));backend=Object.assign(new EventEmitter(),{pid:6060,exitCode:null,signalCode:null,stdout:new PassThrough(),stderr:new PassThrough()});backend.stdin={end(text){mark('BACKEND_SHUTDOWN '+text.trim());if(mode==='duplicate-during-cleanup')setImmediate(()=>{throw Error('injected secondary failure during cleanup')});setTimeout(()=>{backend.exitCode=0;mark('BACKEND_TERMINAL');backend.emit('exit',0,null)},20)}};backend.kill=()=>{mark('BACKEND_KILL');backend.exitCode=1;backend.emit('exit',1,null)};if(mode==='uncaught-during-backend'||mode==='rejection-during-backend'){setImmediate(()=>{if(mode==='uncaught-during-backend')throw Error('injected uncaught during backend');Promise.reject(Error('injected rejection during backend'))});setImmediate(()=>backend.stdout.write('VAULT_READY http://127.0.0.1:55555\n'))}else setImmediate(()=>backend.stdout.write('VAULT_READY http://127.0.0.1:55555\n'));return backend}};
const locals={
 readSandboxBootstrap(){if(mode==='bootstrap-error')throw Error('injected sandbox bootstrap failure');return null},
 createErrorLog(){return{path:'fake-profile/errors.jsonl'}},createSandboxController(){return{async close(){mark('SANDBOX_SHUTDOWN');if(mode==='cleanup-error')throw Error('injected Sandbox cleanup failure');await Promise.resolve();mark('SANDBOX_TERMINAL')}}},
 createProfileStorage(){return{close(){},getItem(){return null},setItem(){},removeItem(){}}},createRescueReviewState(){return{async whenIdle(){}}},createDraftRescuer(){return{async capture(){return{complete:true,copied:0,total:0,errors:[]}}}},
 createSecretIpcHandler(){return()=>{}},assertBackendExitedCleanly(code,signal){if(code!==0||signal)throw Error('unclean fake backend')}
};
Module._load=function(request,parent,...rest){
 if(parent?.filename===target){
  if(request==='electron'){mark('ELECTRON_REQUIRED');process.on('unhandledRejection',reason=>{mark('DEFAULT_REJECTION_LISTENER');mark('NATIVE_DIALOG rejection '+String(reason));exit(88)});return electron}
  if(request==='node:child_process')return childProcess;
  if(request==='node:fs')return{...fs,mkdirSync(){mark('PROFILE_MKDIR')},existsSync(){return mode!=='missing-build'}};
  if(request==='node:net')return{createServer(){const server=new EventEmitter();server.listen=(_port,_host,done)=>done();server.close=done=>done();return server}};
  if(request.startsWith('./')){mark('LOCAL_REQUIRE '+request);if(mode==='module-error'&&request==='./web-viewer.cjs')throw Error('injected early local module failure');return new Proxy(locals,{get(target,key){return target[key]??(()=>undefined)}})}
 }
 return originalLoad.call(this,request,parent,...rest);
};
`;
before(async () => {
  await mkdir(join(repository, ".runtime"), { recursive: true }); directory = await mkdtemp(join(repository, ".runtime", "smoke-startup-tests-")); preload = join(directory, "fake-electron.cjs"); await writeFile(preload, fakeElectron);
  if (evidence) { const location = relative(resolve(repository, ".runtime"), evidence); assert.ok(location && !isAbsolute(location) && location !== ".." && !location.startsWith(".." + sep)); await mkdir(evidence); await writeFile(join(evidence, "fake-electron.cjs"), fakeElectron, { flag: "wx" }); }
});
after(async () => { if (directory) { assert.equal(dirname(directory), resolve(repository, ".runtime")); assert.ok(relative(repository, directory).startsWith(".runtime" + sep)); await rm(directory, { recursive: true }); } });

async function launch(mode, { args = ["--smoke"], env = {}, nodeArgs = [] } = {}) {
  const startedAt = new Date().toISOString(), environment = { ...process.env, SLOPSIDIAN_SMOKE_FOREGROUND: "0", SMOKE_STARTUP_CASE: mode, SMOKE_STARTUP_TARGET: main, ...env };
  delete environment.SLOPSIDIAN_SMOKE_DEADLINE_MS; Object.assign(environment, env);
  const result = await new Promise((resolveResult, reject) => {
    const child = spawn(process.execPath, [...nodeArgs, "--require", preload, main, ...args], { cwd: repository, env: environment, windowsHide: true, shell: false, stdio: ["ignore", "pipe", "pipe"] });
    let stdout = "", stderr = "", timedOut = false;
    child.stdout.on("data", value => { stdout += value; }); child.stderr.on("data", value => { stderr += value; }); child.once("error", reject);
    const timer = setTimeout(() => { timedOut = true; child.kill(); }, 5000);
    child.once("close", (exitCode, signal) => { clearTimeout(timer); resolveResult({ pid: child.pid, args: child.spawnargs, windowsHide: true, fakeElectron: true, startedAt, completedAt: new Date().toISOString(), exitCode, signal, timedOut, stdout, stderr }); });
  });
  await writeFile(join(directory, "process-" + ++sequence + ".json"), JSON.stringify(result, null, 2));
  if (evidence) await writeFile(join(evidence, "process-" + sequence + ".json"), JSON.stringify({ ...result, mode, targetSource: main, targetSha256: (await import("node:crypto")).createHash("sha256").update(await readFile(main)).digest("hex") }, null, 2), { flag: "wx" });
  assert.equal(result.timedOut, false, result.stderr + result.stdout); assert.equal(result.signal, null); return result;
}
function guarded(result, message) {
  assert.equal(result.exitCode, 1, result.stderr + result.stdout); assert.match(result.stderr, message);
  assert.doesNotMatch(result.stdout, /NATIVE_DIALOG|DEFAULT_UNCAUGHT_LISTENER|DEFAULT_REJECTION_LISTENER|APP_QUIT/);
}

test("invalid background deadline fails before profile/window creation without Electron default error handling", async () => {
  const result = await launch("validate-only", { env: { SLOPSIDIAN_SMOKE_DEADLINE_MS: "600000" } }); guarded(result, /90000 and 300000/);
  assert.doesNotMatch(result.stdout, /PROFILE_MKDIR|APP_PROFILE|WHEN_READY|BROWSER_WINDOW|BACKEND_SPAWN/);
});
test("invalid smoke profile cannot open a native error dialog", async () => {
  const result = await launch("validate-only", { args: ["--smoke", "--smoke-profile=../foreign"] }); guarded(result, /smoke profile/); assert.doesNotMatch(result.stdout, /PROFILE_MKDIR|BROWSER_WINDOW|BACKEND_SPAWN/);
});
test("a local require failure is caught before the application's validation and main promise", async () => {
  const result = await launch("module-error"); guarded(result, /injected early local module failure/); assert.doesNotMatch(result.stdout, /WHEN_READY|BROWSER_WINDOW|BACKEND_SPAWN/);
});
test("a synchronous sandbox bootstrap failure cannot reach the default uncaught listener", async () => { guarded(await launch("bootstrap-error"), /injected sandbox bootstrap failure/); });
test("genuine uncaught startup errors are captured before Electron's default listener", async () => {
  const result = await launch("uncaught-before-ready"); guarded(result, /injected early uncaught startup/); assert.doesNotMatch(result.stdout, /BACKEND_SPAWN|BROWSER_WINDOW/);
});
test("genuine rejected startup promises cannot fall through to another native rejection listener", async () => {
  const result = await launch("rejection-before-ready"); guarded(result, /injected early rejected startup/); assert.doesNotMatch(result.stdout, /BACKEND_SPAWN|BROWSER_WINDOW/);
});
test("primitive promise rejection values remain visible in stderr without fake dialog answers", async () => { guarded(await launch("primitive-rejection"), /primitive startup rejection/); });
test("strict unhandled-rejection mode remains terminal without either default handler", async () => { guarded(await launch("rejection-before-ready", { nodeArgs: ["--unhandled-rejections=strict"] }), /injected early rejected startup/); });
test("an existing capture owner is never overwritten or invoked by unsafe guard installation", async () => {
  const result = await launch("preexisting-capture"); guarded(result, /capture.*already|existing.*capture/i); assert.doesNotMatch(result.stdout, /PREEXISTING_CAPTURE_CALLED|ELECTRON_REQUIRED|LOCAL_REQUIRE|BACKEND_SPAWN|BROWSER_WINDOW/);
});
test("an unavailable capture API fails directly before any Electron or local startup imports", async () => {
  const result = await launch("capture-unavailable"); guarded(result, /capture.*unavailable|cannot.*capture/i); assert.doesNotMatch(result.stdout, /ELECTRON_REQUIRED|LOCAL_REQUIRE|BACKEND_SPAWN|BROWSER_WINDOW/);
});
test("a rejected capture installation fails directly instead of throwing into Electron's handler", async () => {
  const result = await launch("capture-rejected"); guarded(result, /capture installation refused/); assert.doesNotMatch(result.stdout, /ELECTRON_REQUIRED|LOCAL_REQUIRE|BACKEND_SPAWN|BROWSER_WINDOW/);
});
test("caught app readiness and missing-build failures preserve stderr and nonzero termination", async () => {
  guarded(await launch("caught-ready"), /injected caught ready failure/); const result = await launch("missing-build"); guarded(result, /Build the prototype first/); assert.doesNotMatch(result.stdout, /BACKEND_SPAWN|BROWSER_WINDOW/);
});
for (const mode of ["uncaught-during-backend", "rejection-during-backend"]) test(mode + " drains its owned backend and cannot resume into a new window", async () => {
  const result = await launch(mode); guarded(result, /injected (?:uncaught|rejection) during backend/);
  assert.match(result.stdout, /BACKEND_SHUTDOWN shutdown/); assert.match(result.stdout, /BACKEND_TERMINAL/); assert.doesNotMatch(result.stdout, /BROWSER_WINDOW|LOAD_URL|SMOKE_DEADLINE/);
  assert.ok(result.stdout.indexOf("BACKEND_TERMINAL") < result.stdout.indexOf("APP_EXIT 1"));
});
test("caught post-window startup failure closes owned Sandbox children and backend in order", async () => {
  const result = await launch("load-error"); guarded(result, /injected caught load failure/);
  assert.match(result.stdout, /"show":false/); assert.match(result.stdout, /"focusable":false/); assert.match(result.stdout, /"offscreen":true/);
  assert.ok(result.stdout.indexOf("SANDBOX_TERMINAL") >= 0); assert.ok(result.stdout.indexOf("SANDBOX_TERMINAL") < result.stdout.indexOf("BACKEND_SHUTDOWN"));
  assert.ok(result.stdout.indexOf("BACKEND_TERMINAL") < result.stdout.indexOf("APP_EXIT 1"));
});
test("an uncaught error while loadURL is pending prevents later startup completion and still drains children", async () => {
  const result = await launch("uncaught-after-window"); guarded(result, /injected uncaught after window/);
  assert.match(result.stdout, /SANDBOX_TERMINAL/); assert.match(result.stdout, /BACKEND_TERMINAL/); assert.doesNotMatch(result.stdout, /SMOKE_DEADLINE/);
});
test("a cleanup failure is reported after the backend is still drained and remains nonzero without a dialog", async () => {
  const result = await launch("cleanup-error"); guarded(result, /injected caught load failure/); assert.match(result.stderr, /injected Sandbox cleanup failure/);
  assert.match(result.stdout, /BACKEND_TERMINAL/); assert.ok(result.stdout.indexOf("BACKEND_TERMINAL") < result.stdout.indexOf("APP_EXIT 1"));
});
test("a second exception during shutdown preserves both errors without restarting owned cleanup", async () => {
  const result = await launch("duplicate-during-cleanup"); guarded(result, /injected caught load failure/); assert.match(result.stderr, /injected secondary failure during cleanup/);
  assert.equal((result.stdout.match(/BACKEND_SHUTDOWN/g) ?? []).length, 1); assert.equal((result.stdout.match(/SANDBOX_SHUTDOWN/g) ?? []).length, 1); assert.match(result.stdout, /BACKEND_TERMINAL/);
});
test("valid background configuration reaches readiness without inventing a failure or native window", async () => {
  const result = await launch("validate-only", { env: { SLOPSIDIAN_SMOKE_DEADLINE_MS: "300000" }, args: ["--smoke", "--smoke-profile=valid-test"] });
  assert.equal(result.exitCode, 0); assert.match(result.stdout, /WHEN_READY/); assert.match(result.stdout, /"capture":true/); assert.doesNotMatch(result.stdout, /NATIVE_DIALOG|BROWSER_WINDOW|BACKEND_SPAWN/); assert.equal(result.stderr, "");
});
test("normal interactive caught-startup behavior does not acquire the background capture owner", async () => {
  const result = await launch("caught-ready", { args: [], env: { SLOPSIDIAN_SMOKE_FOREGROUND: "1" } });
  assert.equal(result.exitCode, 1); assert.match(result.stdout, /NATIVE_DIALOG explicit/); assert.match(result.stdout, /"capture":false/);
});
