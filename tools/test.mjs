import { spawn } from "node:child_process";
import { constants } from "node:os";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { defaultTestFiles } from "./default-test-files.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));

async function runDefaultTests() {
  let child = null, receivedSignal = null;
  const signals = ["SIGINT", "SIGTERM"], handlers = signals.map(signal => () => {
    receivedSignal ??= signal;
    child?.kill(signal);
  });
  signals.forEach((signal, index) => process.on(signal, handlers[index]));
  try {
    for (const args of [
      ["node_modules/typescript/bin/tsc", "--noEmit"],
      ["--test", "--test-concurrency=1", ...defaultTestFiles],
    ]) {
      if (receivedSignal) break;
      const result = await new Promise((resolveRun, reject) => {
        child = spawn(process.execPath, args, { cwd: root, stdio: "inherit", shell: false, windowsHide: true });
        child.once("error", reject);
        child.once("close", (exitCode, signal) => resolveRun({ exitCode, signal }));
      });
      child = null;
      if (receivedSignal || result.signal) return { exitCode: null, signal: receivedSignal ?? result.signal };
      if (result.exitCode !== 0) return result;
    }
    return { exitCode: receivedSignal ? null : 0, signal: receivedSignal };
  } finally {
    signals.forEach((signal, index) => process.removeListener(signal, handlers[index]));
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const { exitCode, signal } = await runDefaultTests();
    if (signal) {
      process.exitCode = 128 + (constants.signals[signal] ?? 1);
      process.kill(process.pid, signal);
    } else {
      process.exitCode = exitCode ?? 1;
    }
  } catch (error) {
    console.error(error);
    process.exitCode = 1;
  }
}
