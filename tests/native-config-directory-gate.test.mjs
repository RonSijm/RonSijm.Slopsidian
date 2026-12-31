import assert from "node:assert/strict";
import { test } from "node:test";
import { spawn } from "node:child_process";
import { mkdir, mkdtemp, readFile, writeFile, rm } from "node:fs/promises";
import { join, resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
function run(file, args, options) {
  return new Promise((resolve, reject) => {
    const child = spawn(file, args, { windowsHide: true, stdio: ["ignore", "pipe", "pipe"], ...options });
    let output = "";
    for (const stream of [child.stdout, child.stderr]) { stream.setEncoding("utf8"); stream.on("data", text => output += text); }
    child.once("error", reject); child.once("close", (code, signal) => resolve({ code, signal, output }));
  });
}
test("real native services reject old configuration owners after they queued behind same-root reselection", { skip: process.platform !== "win32" }, async t => {
  const temporary = await mkdtemp(join(root, ".runtime", "native-config-gate-"));
  t.after(async () => { assert.equal(dirname(temporary), resolve(root, ".runtime")); await rm(temporary, { recursive: true, force: true }); });
  const directory = join(temporary, "Vault"), profile = join(temporary, "profile"), project = join(temporary, "runner.csproj");
  await mkdir(join(directory, ".obsidian", "plugins", "owned"), { recursive: true }); await mkdir(join(directory, ".obsidian", "snippets")); await mkdir(profile);
  const exact = Buffer.from('\ufeff{"future":["Ω",null],"keep":true}\r\n'); await writeFile(join(directory, ".obsidian", "app.json"), exact);
  await writeFile(join(directory, ".obsidian", "plugins", "owned", "manifest.json"), '{"id":"owned","name":"Owned","version":"1","description":"Owned"}');
  await writeFile(join(directory, ".obsidian", "plugins", "owned", "main.js"), "module.exports = {};\r\n");
  await writeFile(join(directory, ".obsidian", "snippets", "owned.css"), "body {}\r\n");
  const xml = value => value.replaceAll("&", "&amp;").replaceAll('"', "&quot;").replaceAll("<", "&lt;");
  const dll = join(root, "src/RonSijm.Slopsidian/bin/Debug/net10.0/RonSijm.Slopsidian.dll");
  await writeFile(project, `<Project Sdk="Microsoft.NET.Sdk"><PropertyGroup><TargetFramework>net10.0</TargetFramework><OutputType>Exe</OutputType><ImplicitUsings>enable</ImplicitUsings><Nullable>enable</Nullable></PropertyGroup><ItemGroup><FrameworkReference Include="Microsoft.AspNetCore.App"/><Reference Include="RonSijm.Slopsidian"><HintPath>${xml(dll)}</HintPath></Reference><Compile Include="${xml(join(root, "tests/native-config-directory-gate.cs"))}"/></ItemGroup></Project>`);
  const config = join(temporary, "NuGet.Config"); await writeFile(config, '<configuration><packageSources><clear/></packageSources></configuration>');
  const dotnet = join(root, ".runtime/dotnet/dotnet.exe");
  const built = await run(dotnet, ["build", project, "--configuration", "Debug", "--nologo", "--configfile", config], { cwd: root });
  assert.equal(built.code, 0, built.output); assert.equal(built.signal, null, built.output);
  const result = await run(dotnet, [join(temporary, "bin/Debug/net10.0/runner.dll"), directory], { cwd: root, env: { ...process.env, SLOPSIDIAN_PROFILE: profile } });
  assert.equal(result.code, 0, result.output); assert.equal(result.signal, null, result.output);
  const report = JSON.parse(result.output.trim()); assert.equal(report.status, "passed"); assert.equal(report.actualServiceCases, 9);
  assert.equal(report.outcomes.length, 9); assert.ok(report.outcomes.every(item => item.refusedBeforeStorage && item.oldOwner !== item.currentOwner));
  assert.deepEqual(await readFile(join(directory, ".obsidian", "app.json")), exact);
  if (process.env.SLOPSIDIAN_CONFIG_GATE_REPORT) await writeFile(resolve(process.env.SLOPSIDIAN_CONFIG_GATE_REPORT), JSON.stringify({ ...report, build: built }, null, 2) + "\n");
});
