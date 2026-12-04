// Wall-clock latency of the built CLI, one fresh process per run, as the agent hooks invoke it
// (SessionStart runs `doctor --quick`; Stop runs `verify --changed --recorded`).
// Usage: npm run build && node tests/performance/cli-latency.ts [runs]
// Informational only: numbers depend on the machine, so nothing here gates a change.
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { performance } from "node:perf_hooks";
import { fileURLToPath } from "node:url";

const ROOT = resolve(fileURLToPath(new URL("../..", import.meta.url)));
const CLI = join(ROOT, "cli/build/cli/index.js");
const RUNS = Number(process.argv[2] ?? 7);
const COMMANDS = [
  ["--version"],
  ["status"],
  ["doctor", "--quick"],
  ["doctor"],
  ["verify", "--changed", "--recorded"],
  ["generate"],
  ["update"],
  ["context", "testing"],
];

const consumer = mkdtempSync(join(tmpdir(), "paved-latency-"));
try {
  mkdirSync(join(consumer, "src"));
  writeFileSync(join(consumer, "README.md"), "# Latency fixture\n");
  writeFileSync(join(consumer, "src", "App.java"), "package example; class App {}\n");
  const git = (...args: string[]) => spawnSync("git", args, { cwd: consumer, encoding: "utf8" });
  git("init", "-q");
  git("add", "-A");
  git("-c", "user.email=bench@example.invalid", "-c", "user.name=bench", "commit", "-qm", "init");
  spawnSync(process.execPath, [CLI, "init", "--project", consumer, "--json"], { encoding: "utf8" });

  const rows = COMMANDS.map((command) => {
    const times: number[] = [];
    for (let run = 0; run < RUNS; run += 1) {
      const start = performance.now();
      spawnSync(process.execPath, [CLI, ...command, "--json", "--project", consumer], { encoding: "utf8" });
      times.push(performance.now() - start);
    }
    times.sort((a, b) => a - b);
    return { command: command.join(" "), median_ms: Math.round(times[Math.floor(times.length / 2)]!), min_ms: Math.round(times[0]!) };
  });
  console.table(rows);
} finally {
  rmSync(consumer, { recursive: true, force: true });
}
