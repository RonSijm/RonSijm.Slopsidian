import assert from "node:assert/strict";
import { setTimeout as delay } from "node:timers/promises";

/** Read identity on an owned host without enabling input, emulation, or native focus on candidate pages. */
async function popoutName(target) {
  const socket = new WebSocket(target.webSocketDebuggerUrl);
  return new Promise(resolve => {
    let settled = false;
    const finish = value => { if (settled) return; settled = true; clearTimeout(timer); socket.close(); resolve(value); };
    const timer = setTimeout(() => finish(null), 2000);
    socket.addEventListener("open", () => { try { socket.send(JSON.stringify({id:1,method:"Runtime.evaluate",params:{expression:"window.name",returnByValue:true}})); } catch { finish(null); } });
    socket.addEventListener("message", event => { const result=JSON.parse(event.data); if(result.id===1)finish(result.error||result.result?.exceptionDetails?null:result.result?.result?.value); });
    socket.addEventListener("close", () => finish(null)); socket.addEventListener("error", () => finish(null));
  });
}

/** Connect only the owned host's fixed Settings page; never activate its native window. */
export async function connectSettingsTarget(endpoint, { background = true, targetTitle = "Settings", targetWindowName = null, origin = null, width = 900, height = 700 } = {}) {
  assert.ok(["Settings", "Slopsidian Help", "Slopsidian"].includes(targetTitle), "Only a known owned application surface can be selected");
  if (targetWindowName !== null) { assert.match(targetWindowName, /^slopsidian-popout-[A-Za-z0-9_-]{1,80}$/); assert.equal(origin, null, "Named application windows must remain about:blank"); }
  if (origin !== null) { const url = new URL(origin); assert.equal(url.protocol, "http:"); assert.equal(url.hostname, "127.0.0.1"); assert.equal(url.username + url.password, ""); origin = url.origin; }
  assert.ok(Number.isInteger(width) && width >= 200 && width <= 4096 && Number.isInteger(height) && height >= 200 && height <= 4096);
  let target;
  for (let attempt = 0; attempt < 100; attempt++) {
    let pages = (await (await fetch(endpoint + "/json/list")).json()).filter(page => page.type === "page" && (origin === null ? page.url === "about:blank" && (targetWindowName !== null || page.title === targetTitle) : page.url.startsWith(origin + "/")));
    if (targetWindowName !== null) {
      const named = [];
      for (const page of pages) { if (await popoutName(page) === targetWindowName) { named.push(page); } }
      pages = named;
    }
    assert.ok(pages.length <= 1, "Only one matching application surface may belong to this owned host");
    if (pages.length) { target = pages[0]; break; }
    await delay(100);
  }
  assert.ok(target, "The current owned Settings target must become ready");
  const socket = new WebSocket(target.webSocketDebuggerUrl);
  let sequence = 0, closed = false, disconnected = false, socketFailed = false;
  const pending = new Map();
  const errors = [];
  const closedResult = { targetClosed: true };
  const unavailable = method => new Error((disconnected ? "Settings target disconnected: " : socketFailed ? "Settings CDP socket failed: " : "Settings target closed: ") + method);
  const settlePending = allowClosingInput => {
    for (const entry of pending.values()) {
      clearTimeout(entry.timer);
      if (allowClosingInput && entry.closesTarget) { entry.resolve(closedResult); }
      else { entry.reject(unavailable(entry.method)); }
    }
    pending.clear();
  };
  socket.addEventListener("close", () => { closed = true; settlePending(!disconnected && !socketFailed); });
  socket.addEventListener("error", () => { socketFailed = true; settlePending(false); });
  socket.addEventListener("message", event => {
    const value = JSON.parse(event.data), entry = pending.get(value.id);
    if (entry) { pending.delete(value.id); clearTimeout(entry.timer); value.error ? entry.reject(new Error(JSON.stringify(value.error))) : entry.resolve(value.result); }
    else if (value.method === "Runtime.exceptionThrown" || value.method === "Runtime.consoleAPICalled" && value.params.type === "error") { errors.push(value); }
  });
  const dispatch = (method, params = {}, closesTarget = false, awaitClose = false) => new Promise((resolve, reject) => {
    assert.notEqual(method, "Page.bringToFront", "Hidden Settings acceptance must not activate a window");
    if (disconnected || socketFailed || closed) { reject(unavailable(method)); return; }
    if (!awaitClose && socket.readyState !== WebSocket.OPEN) { reject(unavailable(method)); return; }
    const id = ++sequence, timer = setTimeout(() => { pending.delete(id); reject(new Error("Settings CDP timed out: " + method)); }, 10000);
    pending.set(id, { resolve, reject, timer, method, closesTarget });
    if (!awaitClose) {
      try { socket.send(JSON.stringify({ id, method, params })); }
      catch (error) { pending.delete(id); clearTimeout(timer); reject(error); }
    }
  });
  // Closing input is authorized only by click/press, never arbitrary CDP calls.
  const command = (method, params = {}) => dispatch(method, params);
  const evaluate = async expression => {
    const response = await command("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
    assert.ok(!response.exceptionDetails, response.exceptionDetails?.exception?.description ?? response.exceptionDetails?.text);
    return response.result.value;
  };
  const wait = async (expression, label = expression, timeout = 20000) => {
    const until = Date.now() + timeout;
    while (Date.now() < until) { if (await evaluate("Boolean(" + expression + ")")) { return; } await delay(40); }
    throw new Error("Settings did not reach " + label);
  };
  const click = async (selector, { closesTarget = false } = {}) => {
    const point = await evaluate(`(async()=>{const selector=${JSON.stringify(selector)},e=document.querySelector(selector);if(!e)throw Error("Missing Settings control");e.scrollIntoView({block:"center"});await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));if(document.querySelector(selector)!==e||!e.isConnected)throw Error("Settings control was replaced before input");const r=e.getBoundingClientRect(),x=r.x+r.width/2,y=r.y+r.height/2;return{x,y,reachable:r.width>0&&r.height>0&&x>=0&&y>=0&&x<innerWidth&&y<innerHeight&&e.contains(document.elementFromPoint(x,y))}})()`);
    assert.equal(point.reachable, true, "The original Settings control must be reachable: " + selector);
    let result;
    for (const type of ["mouseMoved", "mousePressed", "mouseReleased"]) { result = await dispatch("Input.dispatchMouseEvent", { type, x: point.x, y: point.y, ...(type === "mouseMoved" ? {} : { button: "left", clickCount: 1 }) }, closesTarget === true && type === "mouseReleased"); }
    return result;
  };
  const press = async (key, code, keyCode, modifiers = 0, { closesTarget = false } = {}) => {
    const text = !modifiers && (key === "Enter" ? "\r" : key === " " ? " " : "");
    const result = await dispatch("Input.dispatchKeyEvent", { type: "keyDown", key, code, windowsVirtualKeyCode: keyCode, nativeVirtualKeyCode: keyCode, modifiers, ...(text ? { text, unmodifiedText: text } : {}) }, closesTarget === true);
    if (result?.targetClosed) { return result; }
    if (closesTarget === true && !disconnected && !socketFailed) {
      if (closed) { return closedResult; }
      // A keyDown reply can beat the close event while the socket is already
      // closing. Wait for that event rather than dispatching into a dead page.
      if (socket.readyState !== WebSocket.OPEN) { return dispatch("Input.dispatchKeyEvent", {}, true, true); }
    }
    return dispatch("Input.dispatchKeyEvent", { type: "keyUp", key, code, windowsVirtualKeyCode: keyCode, nativeVirtualKeyCode: keyCode, modifiers }, closesTarget === true);
  };
  await new Promise((resolve, reject) => {
    const cleanup = () => { socket.removeEventListener("open", opened); socket.removeEventListener("close", unavailableBeforeOpen); socket.removeEventListener("error", unavailableBeforeOpen); };
    const opened = () => { cleanup(); resolve(); };
    const unavailableBeforeOpen = () => { cleanup(); reject(unavailable("connect")); };
    socket.addEventListener("open", opened);
    socket.addEventListener("close", unavailableBeforeOpen);
    socket.addEventListener("error", unavailableBeforeOpen);
  });
  await command("Runtime.enable"); await command("Page.enable");
  if (targetWindowName !== null) { assert.equal(await evaluate("window.name"), targetWindowName, "The selected application window retained its exact owner name"); }
  if (background) {
    // Electron's inherited, hidden about:blank child initially has a zero-sized
    // offscreen viewport. Initialize only this disposable renderer; never show
    // or focus its native window to make trusted input and capture available.
    await command("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: false });
  }
  await command("Emulation.setFocusEmulationEnabled", { enabled: background });
  await wait(`document.readyState==="complete"&&${background ? `innerWidth===${width}&&innerHeight===${height}&&` : ""}getComputedStyle(document.documentElement).getPropertyValue("--font-interface").trim().length>0`, "the owned viewport and Settings stylesheet to finish loading");
  return { target, command, evaluate, wait, click, press, errors, disconnect() { disconnected = true; settlePending(false); socket.close(); } };
}
