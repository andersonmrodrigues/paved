import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { afterEach, describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { parse, stringify } from "yaml";
import { collectHarnessCases, type HarnessCaseResult } from "../../cli/lib/gardener-cases.ts";
import { collectCheckTimings, type TimingResult } from "../../cli/lib/gardener-timings.ts";
import { createRegistry } from "../../cli/lib/schemas.ts";
import type { CommandResult } from "../../cli/result.ts";
import { dispatchCli } from "../../cli/runtime.ts";
import { cleanupTemporaryDirectories, temporaryDirectory } from "../helpers.ts";

const CORE = resolve(fileURLToPath(new URL("../..", import.meta.url)));
const INTEGRATION = "project.synthetic.integration";
afterEach(cleanupTemporaryDirectories);

interface Check { id: string; check: string; status: string; pre_existing?: boolean; baseline?: unknown; execution: { recorded_by: string; started_at: string; finished_at?: string } }
interface Record_ { id: string; created_at: string; checks: Check[] }

function write(dir: string, path: string, document: unknown): void {
  mkdirSync(dirname(join(dir, path)), { recursive: true });
  writeFileSync(join(dir, path), stringify(document));
}

const git = (dir: string, ...args: string[]): string =>
  execFileSync("git", ["-c", "user.email=t@example.com", "-c", "user.name=t", ...args], { cwd: dir, encoding: "utf8" }).trim();

function consumer(): string {
  const dir = temporaryDirectory("paved-gardener-listings");
  write(dir, ".paved/manifest.yaml", { apiVersion: "paved/v1", kind: "Project", project: { name: "listings" }, paved: { core: "^0.2.0" } });
  return dir;
}

/** One failed integration check that took `seconds`, as the Paved runner records it. */
function evidence(dir: string, id: string, day: number, seconds: number, edit: (record: Record_) => void = () => {}): string {
  const record = parse(readFileSync(join(CORE, "tests/fixtures/evidence/synthetic/failed.yaml"), "utf8")) as Record_;
  record.id = id;
  record.created_at = `2026-01-0${day}T00:00:00Z`;
  const integration = record.checks.find((check) => check.check === INTEGRATION)!;
  Object.assign(integration.execution, { recorded_by: "paved", started_at: record.created_at, finished_at: `2026-01-0${day}T00:00:${String(seconds).padStart(2, "0")}Z` });
  edit(record);
  const path = `.paved/generated/evidence/${id}.yaml`;
  write(dir, path, record);
  return path;
}

function run(dir: string, id: string, revision: string, evidencePath: string, inputs: unknown[]): void {
  write(dir, `.paved/generated/runs/${id}.yaml`, {
    apiVersion: "paved/v1", kind: "WorkflowRun", id, workflow: { id: "core.feature", version: "0.5.0" }, revision,
    started_at: "2026-01-01T00:00:00Z", status: "running", inputs, evidence: evidencePath,
    phases: [{ phase: "implementation", status: "running" }],
  });
}

const REQUEST = [{ id: "request", value: "Add a health check endpoint.", source: "human" }];
const listing = (dir: string) => JSON.stringify(readdirSync(join(dir, ".paved"), { recursive: true }).sort());
const cli = (dir: string, ...argv: string[]): Promise<CommandResult> =>
  dispatchCli({ argv: ["gardener", ...argv, "--project", dir, "--json"], cwd: dir, executablePath: join(CORE, "cli/index.ts") });

describe("paved gardener timings", () => {
  it("sums what the runner measured per check, slowest total first, and ignores self-reported times", () => {
    const dir = consumer();
    evidence(dir, "one", 1, 10);
    evidence(dir, "two", 2, 20);
    evidence(dir, "three", 3, 40, (record) => {
      const unit = record.checks.find((check) => check.id === "unit-suite")!;
      Object.assign(unit.execution, { recorded_by: "paved", finished_at: "2026-01-01T00:00:12Z" });
    });
    const { timings } = collectCheckTimings(dir, CORE);
    assert.deepEqual(timings.map(({ check, runs, failures, median_ms, max_ms, total_ms }) => ({ check, runs, failures, median_ms, max_ms, total_ms })), [
      { check: INTEGRATION, runs: 3, failures: 3, median_ms: 20_000, max_ms: 40_000, total_ms: 70_000 },
      { check: "project.test.unit", runs: 1, failures: 0, median_ms: 2_000, max_ms: 2_000, total_ms: 2_000 },
    ]);
    assert.equal(timings[0]!.last_run, "2026-01-03T00:00:00Z");
  });

  it("counts an execution once when a second record repeats it, and names a contradictory record", () => {
    const dir = consumer();
    evidence(dir, "one", 1, 10);
    evidence(dir, "one-workflow", 1, 10);
    evidence(dir, "bad", 2, 30, (record) => { (record as unknown as { change: { revision: string } }).change.revision = "other"; });
    const { timings, skipped } = collectCheckTimings(dir, CORE);
    assert.equal(timings.length, 1);
    assert.equal(timings[0]!.runs, 1);
    assert.deepEqual(skipped.map(({ record }) => record), [".paved/generated/evidence/bad.yaml"]);
  });

  it("is a read-only CLI listing", async () => {
    const dir = consumer();
    evidence(dir, "one", 1, 10);
    const before = listing(dir);
    const result = await cli(dir, "timings");
    assert.equal(result.status, "success", JSON.stringify(result));
    assert.equal((result.data as unknown as TimingResult).timings[0]?.check, INTEGRATION);
    assert.equal(listing(dir), before);
    assert.equal((await cli(dir, "timing")).diagnostics[0]?.code, "PAVED_GARDENER_INPUT");
  });
});

describe("paved gardener cases", () => {
  function repository(): { dir: string; revision: string } {
    const dir = consumer();
    git(dir, "init", "-q");
    writeFileSync(join(dir, "a.txt"), "a\n");
    git(dir, "add", "a.txt");
    git(dir, "commit", "-q", "-m", "init");
    return { dir, revision: git(dir, "rev-parse", "HEAD") };
  }

  it("turns the newest replayable incident into a valid case bound to its request and starting commit", async () => {
    const { dir, revision } = repository();
    run(dir, "run-one", revision, evidence(dir, "one", 1, 10), REQUEST);
    run(dir, "run-two", revision.slice(0, 10), evidence(dir, "two", 2, 10), REQUEST);
    evidence(dir, "three", 3, 10);
    const before = listing(dir);
    const result = await cli(dir, "cases");
    assert.equal(result.status, "success", JSON.stringify(result));
    const { cases } = result.data as unknown as HarnessCaseResult;
    const found = cases.find((entry) => entry.expectation.ref === INTEGRATION);
    assert.ok(found, JSON.stringify(result.data));
    assert.deepEqual(createRegistry(join(CORE, "schemas"), ["paved/v1"]).validate(found).errors, []);
    assert.equal(found.repository_revision, revision);
    assert.deepEqual(found.inputs, REQUEST);
    assert.equal(found.expectation.type, "check");
    assert.equal(found.recorded_failure.run, "run-two", "the newer evidence has no run, so it cannot be replayed");
    assert.equal(listing(dir), before);
    assert.deepEqual((await cli(dir, "cases")).data, result.data, "the case id is stable");
  });

  it("says why a recorded mistake cannot be replayed", () => {
    const reasonFor = (prepare: (dir: string, revision: string) => void): string => {
      const { dir, revision } = repository();
      prepare(dir, revision);
      const result = collectHarnessCases({ projectRoot: dir, sourceRoot: dir, coreRoot: CORE });
      assert.equal(result.cases.length, 0);
      return result.not_replayable.find((entry) => entry.problem.includes(INTEGRATION))!.reason;
    };
    const twice = (each: (id: string, day: number) => void) => { each("one", 1); each("two", 2); };
    assert.match(reasonFor((dir) => twice((id, day) => { evidence(dir, id, day, 5); })), /No workflow run records the request/);
    assert.match(reasonFor((dir, revision) => twice((id, day) => run(dir, `run-${id}`, revision, evidence(dir, id, day, 5), []))), /records no request/);
    assert.match(reasonFor((dir) => twice((id, day) => run(dir, `run-${id}`, "abc1234", evidence(dir, id, day, 5), REQUEST))), /not in this repository/);
    assert.match(reasonFor((dir, revision) => twice((id, day) => run(dir, `run-${id}`, revision, evidence(dir, id, day, 5, (record) => {
      Object.assign(record.checks.find((check) => check.check === INTEGRATION)!, { pre_existing: true, baseline: { revision: "4f2c9e0", status: "failed", exit_code: 1 } });
    }), REQUEST))), /already failed before the change/);
  });
});
