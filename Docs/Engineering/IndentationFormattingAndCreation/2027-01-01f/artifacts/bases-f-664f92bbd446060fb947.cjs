// Fixture-host diagnostics. These records describe JS lifecycle stages, never OS exit success.
const PREFIX = "WEB_QUIT_TRACE ";
const PHASES = new Set(["request-accepted", "ack-flushed", "app-exit-requested", "app-exit-returned", "before-quit", "will-quit", "app-quit", "process-exit", "window-closed", "contents-destroyed"]);

function createQuitTrace({ nonce, write, snapshot, clock = () => performance.now(), now = () => new Date().toISOString() }) {
  let started, sequence = 0;
  function record(phase, detail = {}) {
    if (started === undefined) return;
    if (!PHASES.has(phase)) throw Error("Unknown fixture quit phase: " + phase);
    const data = { schemaVersion: 1, nonce, sequence: ++sequence, phase, at: now(), elapsedMs: Math.max(0, clock() - started), ...detail, ...snapshot() };
    write(PREFIX + JSON.stringify(data) + "\n");
  }
  return {
    begin() {
      if (typeof nonce !== "string" || !nonce.length) throw Error("An accepted quit needs its run nonce.");
      if (started === undefined) started = clock();
      record("request-accepted");
    },
    record,
  };
}

function readQuitTrace(stdout, nonce) {
  const records = stdout.split(/\r?\n/).filter(line => line.startsWith(PREFIX)).map(line => JSON.parse(line.slice(PREFIX.length)));
  let elapsed = 0;
  for (const [index, item] of records.entries()) {
    if (item.schemaVersion !== 1 || item.nonce !== nonce || item.sequence !== index + 1 || !PHASES.has(item.phase)
      || !Number.isFinite(Date.parse(item.at)) || !Number.isFinite(item.elapsedMs) || item.elapsedMs < elapsed
      || !Array.isArray(item.windows) || !Array.isArray(item.contents)) throw Error("Invalid fixture quit lifecycle record.");
    elapsed = item.elapsedMs;
  }
  return { status: records.length ? "recorded" : "missing", records,
    lastPhase: records.at(-1)?.phase ?? null,
    limits: "JavaScript/native-window lifecycle observations only. The actual child process exit event, code, signal, acknowledgement and forced-stop verdict remain authoritative." };
}

module.exports = { PREFIX, createQuitTrace, readQuitTrace };
