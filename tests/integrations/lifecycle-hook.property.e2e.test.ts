// Property-based regression tests for bugs fixed in the lifecycle (prompt submit / Stop) hook.
// Each property names the commit whose fix it guards; see tests/PROPERTY-REGRESSIONS.md.
import assert from "node:assert/strict";
import { execFileSync, spawn, spawnSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, it } from "node:test";
import fc from "fast-check";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const handler = join(root, "integrations/shared/prompt-submit-hook.mjs");

/** An initialized consumer whose `paved` launcher is a stub that logs its arguments. */
function fixture(projectName: string) {
  // Outside this repository, so a hook that loses the path cannot fall back to its .git.
  const dir = mkdtempSync(join(tmpdir(), "paved-prop-hook-"));
  const cwd = join(dir, projectName);
  const plugin = join(dir, "plugin");
  mkdirSync(join(cwd, ".git"), { recursive: true });
  mkdirSync(join(cwd, ".paved", "runtime"), { recursive: true });
  writeFileSync(join(cwd, ".paved", "manifest.yaml"), "version: test\n");
  writeFileSync(join(cwd, ".paved", "paved.lock"), "version: test\n");
  writeFileSync(join(cwd, ".paved", "runtime", "selection.json"), "{}");
  mkdirSync(join(plugin, "hooks"), { recursive: true });
  mkdirSync(join(plugin, "scripts"));
  const hook = join(plugin, "hooks", "paved-prompt-submit.mjs");
  copyFileSync(handler, hook);
  writeFileSync(join(plugin, "scripts", "paved.mjs"), `
import { appendFileSync } from "node:fs";
const args = process.argv.slice(2);
appendFileSync(process.env.TEST_LOG, JSON.stringify(args) + "\\n");
process.stdout.write(args[0] === "auto-update"
  ? JSON.stringify({ command: "auto-update", status: "success", data: { reason: "disabled" } })
  : process.env.TEST_RESULT);
`);
  return { dir, cwd, hook, log: join(dir, "calls") };
}
const doctor = { command: "doctor", status: "success", data: { status: "ready" } };
const verified = { command: "verify", status: "success", data: { completion: { status: "complete", verification: "verified" } } };

describe("prompt submit hook input", () => {
  // 1e810d4f: stdin chunks were decoded one by one, so a multibyte character split across
  // two chunks was corrupted and the hook lost the project path.
  const nonAscii = fc.constantFrom("ç", "ã", "é", "ü", "ß", "ø", "Ω", "ж", "中", "文", "日", "한", "🙂", "🚀");
  const name = fc.array(fc.oneof(nonAscii, fc.constantFrom("a", "b", "-")), { minLength: 1, maxLength: 6 })
    .map((chars) => `projeto-${chars.join("")}`)
    .filter((value) => Buffer.byteLength(value) > value.length);

  it("finds the project for any UTF-8 path, wherever stdin splits it", async () => {
    await fc.assert(fc.asyncProperty(name, fc.double({ min: 0, max: 1, noNaN: true }), async (projectName, at) => {
      const f = fixture(projectName);
      try {
        const payload = Buffer.from(JSON.stringify({ cwd: f.cwd, hook_event_name: "SessionStart", source: "startup" }));
        // Split inside a multibyte character: pick one of the non-ASCII byte positions.
        const continuation = [...payload.keys()].filter((index) => (payload[index]! & 0xc0) === 0x80);
        const split = continuation[Math.floor(at * continuation.length)]!;
        const child = spawn(process.execPath, [f.hook, "--host", "claude-code"], {
          stdio: ["pipe", "pipe", "pipe"], env: { ...process.env, TEST_LOG: f.log, TEST_RESULT: JSON.stringify(doctor) },
        });
        let stdout = "";
        let stderr = "";
        child.stdout.setEncoding("utf8").on("data", (chunk: string) => { stdout += chunk; });
        child.stderr.setEncoding("utf8").on("data", (chunk: string) => { stderr += chunk; });
        const closed = new Promise<number | null>((done) => child.on("close", done));
        child.stdin.write(payload.subarray(0, split));
        await new Promise((done) => setTimeout(done, 60));
        child.stdin.end(payload.subarray(split));
        assert.equal(await closed, 0, stderr);
        assert.match(stdout, /hookSpecificOutput/, `no context for ${projectName} split at byte ${split}: ${stdout}${stderr}`);
      } finally {
        rmSync(f.dir, { recursive: true, force: true });
      }
    }), { numRuns: 15 });
  });
});

describe("Stop hook verification base", () => {
  // 2edd972b: the Stop hook always compared with the remote's default branch, so a branch
  // cut from a staging or release branch was blamed for every commit between it and main.
  const integration = fc.constantFrom("staging", "release", "develop", "hom");
  const topology = fc.record({
    integration,
    mainAhead: fc.integer({ min: 0, max: 2 }), // commits on main after the integration branch was cut
    integrationCommits: fc.integer({ min: 1, max: 3 }),
    featureCommits: fc.integer({ min: 0, max: 2 }),
    cutFromIntegration: fc.boolean(),
    howKnown: fc.constantFrom("reflog", "upstream", "own-remote-copy"),
  });

  it("verifies against the branch the work was cut from", () => {
    fc.assert(fc.property(topology, (t) => {
      const f = fixture("project");
      try {
        rmSync(join(f.cwd, ".git"), { recursive: true });
        const git = (...args: string[]) => execFileSync("git", ["-C", f.cwd, "-c", "user.name=T", "-c", "user.email=t@example.com", ...args], { encoding: "utf8" });
        const commits = (count: number, label: string) => { for (let n = 0; n < count; n += 1) git("commit", "-q", "--allow-empty", "-m", `${label} ${n}`); };
        git("init", "-q", "-b", "main");
        git("remote", "add", "origin", f.cwd);
        git("commit", "-q", "--allow-empty", "-m", "base");
        git("checkout", "-qb", t.integration);
        commits(t.integrationCommits, t.integration);
        git("update-ref", `refs/remotes/origin/${t.integration}`, "HEAD");
        git("checkout", "-q", "main");
        commits(t.mainAhead, "main");
        git("update-ref", "refs/remotes/origin/main", "HEAD");
        git("symbolic-ref", "refs/remotes/origin/HEAD", "refs/remotes/origin/main");
        const from = t.cutFromIntegration ? `origin/${t.integration}` : "origin/main";
        git("checkout", "-q", "--no-track", "-b", "feature", from);
        commits(t.featureCommits, "feature");
        if (t.howKnown === "upstream") {
          git("reflog", "expire", "--expire=now", "--all");
          git("branch", "-q", `--set-upstream-to=${from}`);
        } else if (t.howKnown === "own-remote-copy") {
          git("update-ref", "refs/remotes/origin/feature", "HEAD");
          git("branch", "-q", "--set-upstream-to=origin/feature");
        }
        const result = spawnSync(process.execPath, [f.hook, "--host", "claude-code"], {
          input: JSON.stringify({ cwd: f.cwd, hook_event_name: "Stop" }), encoding: "utf8", timeout: 10000,
          env: { ...process.env, TEST_LOG: f.log, TEST_RESULT: JSON.stringify(verified) },
        });
        assert.equal(result.status, 0, result.stderr);
        const call = readFileSync(f.log, "utf8").trim().split("\n").map((line) => JSON.parse(line) as string[]).find((args) => args.includes("--base"));
        assert.ok(call, "the Stop hook must ask for verification");
        const base = call[call.indexOf("--base") + 1]!;
        const ahead = (ref: string) => Number(git("rev-list", "--count", `${ref}..HEAD`).trim());
        assert.equal(ahead(base), t.featureCommits, `base ${base} blames the branch for commits it did not make`);
        assert.notEqual(base, "origin/feature", "the branch's own remote copy is not a base");
      } finally {
        rmSync(f.dir, { recursive: true, force: true });
      }
    }), { numRuns: 15 });
  });
});
