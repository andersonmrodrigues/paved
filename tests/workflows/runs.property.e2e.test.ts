// Property-based regression tests for bugs fixed in intent handling, run storage and status.
// Each property names the commit whose fix it guards; see tests/PROPERTY-REGRESSIONS.md.
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import fc from "fast-check";
import { parse, stringify } from "yaml";
import { initializeConsumer } from "../../cli/lib/generator-runtime.ts";
import type { CommandResult } from "../../cli/result.ts";
import { dispatchCli } from "../../cli/runtime.ts";

const core = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
// Every run initializes a consumer and drives the CLI, so keep the run count small.
const CLI_RUNS = { numRuns: 12 };

async function withConsumer(body: (invoke: (...argv: string[]) => Promise<CommandResult>, project: string) => Promise<void>): Promise<void> {
  const project = mkdtempSync(join(tmpdir(), "paved-prop-runs-"));
  try {
    writeFileSync(join(project, "README.md"), "# Consumer\n");
    initializeConsumer(core, project, "consumer");
    await body((...argv) => dispatchCli({ argv: [...argv, "--project", project, "--json"], cwd: project, executablePath: join(core, "cli", "index.ts") }), project);
  } finally {
    rmSync(project, { recursive: true, force: true });
  }
}
const runOf = (result: CommandResult) => (result.data as { run?: string } | undefined)?.run;
const runFile = (project: string, id: string) => join(project, ".paved/generated/runs", `${id}.yaml`);

describe("intent", () => {
  // b8ea7701: --because without a choice and --input before classification were dropped
  // without a word. 1f35fa21: a repeated request reused a cancelled run, and a workflow that
  // contradicted the open run for the same request was silently ignored.
  type Step =
    | { kind: "plain" }
    | { kind: "classify"; workflow: "feature" | "refactor" }
    | { kind: "recommend"; workflow: "feature" | "refactor" }
    | { kind: "because-only" }
    | { kind: "input-only" }
    | { kind: "cancel-latest" };
  const workflow = fc.constantFrom("feature" as const, "refactor" as const);
  // Weighted towards the sequences that matter: classify, finish, then ask again.
  const step: fc.Arbitrary<Step> = fc.oneof(
    { arbitrary: fc.constant({ kind: "plain" as const }), weight: 2 },
    { arbitrary: workflow.map((id) => ({ kind: "classify" as const, workflow: id })), weight: 3 },
    { arbitrary: workflow.map((id) => ({ kind: "recommend" as const, workflow: id })), weight: 1 },
    { arbitrary: fc.constant({ kind: "because-only" as const }), weight: 1 },
    { arbitrary: fc.constant({ kind: "input-only" as const }), weight: 1 },
    { arbitrary: fc.constant({ kind: "cancel-latest" as const }), weight: 2 },
  );

  it("never silently ignores a flag or reuses a finished run for a repeated request", async () => {
    await fc.assert(fc.asyncProperty(fc.array(step, { minLength: 1, maxLength: 5 }), async (steps) => {
      await withConsumer(async (invoke, project) => {
        const request = "Add CSV export";
        let latest: string | undefined;
        const finished = new Set<string>();
        for (const item of steps) {
          if (item.kind === "cancel-latest") {
            if (latest === undefined) continue;
            const path = runFile(project, latest);
            const run = parse(readFileSync(path, "utf8")) as Record<string, unknown>;
            writeFileSync(path, stringify({ ...run, status: "cancelled", ended_at: new Date().toISOString() }));
            finished.add(latest);
            continue;
          }
          const flags = item.kind === "classify" ? ["--workflow", item.workflow, "--because", "The request says so."]
            : item.kind === "recommend" ? ["--recommend", item.workflow, "--because", "The request says so."]
              : item.kind === "because-only" ? ["--because", "An explanation for nothing."]
                : item.kind === "input-only" ? ["--input", "scope=export"]
                  : [];
          const result = await invoke("intent", request, ...flags);
          const id = runOf(result);
          if (item.kind === "because-only" || item.kind === "input-only") {
            assert.notEqual(result.status, "success", `${item.kind} must be refused: ${JSON.stringify(result.diagnostics)}`);
            continue;
          }
          if (result.status !== "success") continue; // A refusal is always allowed: it drops nothing silently.
          assert.ok(id, JSON.stringify(result));
          assert.ok(!finished.has(id), `a finished run ${id} was reused`);
          if (item.kind === "classify") {
            const run = parse(readFileSync(runFile(project, id), "utf8")) as { workflow?: { id: string } };
            assert.equal(run.workflow?.id, `core.${item.workflow}`, `--workflow ${item.workflow} was ignored`);
          }
          latest = id;
        }
      });
    }), { numRuns: 30 });
  });
});

describe("status", () => {
  // 51606fed: one unreadable run document hid every open run from status.
  // 68688ba9: one corrupt decision record made status fail instead of reporting it.
  const garbage = fc.oneof(
    fc.string({ maxLength: 40 }),
    fc.constantFrom("id: [unclosed\n", "{", "- a\n- b\n", "apiVersion: paved/v1\nkind: WorkflowRun\n", "null\n", ": :\n"),
    fc.dictionary(fc.stringMatching(/^[a-z]{1,6}$/), fc.oneof(fc.string(), fc.integer())).map((value) => stringify(value)),
  );

  it("lists every readable open run and names every unreadable one", async () => {
    await fc.assert(fc.asyncProperty(fc.integer({ min: 1, max: 2 }), fc.array(garbage, { minLength: 1, maxLength: 3 }), async (count, broken) => {
      await withConsumer(async (invoke, project) => {
        const open: string[] = [];
        for (let index = 0; index < count; index += 1) {
          const started = await invoke("intent", `Add export format ${index}`, "--workflow", "feature", "--because", "A new format.");
          open.push(runOf(started)!);
        }
        broken.forEach((content, index) => writeFileSync(runFile(project, `intent-broken-${index}`), content));
        const status = await invoke("status");
        const listed = (status.data as { openRuns?: { run: string }[] } | undefined)?.openRuns?.map((run) => run.run) ?? [];
        assert.deepEqual([...listed].sort(), [...open].sort(), JSON.stringify(status.diagnostics));
        const named = status.diagnostics.filter((item) => item.code === "PAVED_WORKFLOW_RUN_INVALID").map((item) => item.message).join("\n");
        broken.forEach((_, index) => assert.match(named, new RegExp(`intent-broken-${index}\\b`)));
      });
    }), CLI_RUNS);
  });

  it("reports a corrupt decision record as a diagnostic while keeping status data", async () => {
    await fc.assert(fc.asyncProperty(garbage, async (content) => {
      await withConsumer(async (invoke, project) => {
        mkdirSync(join(project, ".paved/decisions"), { recursive: true });
        writeFileSync(join(project, ".paved/decisions/d-0123456789abcdef0123.yaml"), content);
        const status = await invoke("status");
        assert.ok(status.diagnostics.some((item) => item.code === "PAVED_DECISION_INVALID"), JSON.stringify(status.diagnostics));
        assert.equal((status.data as { initialized?: boolean } | undefined)?.initialized, true, JSON.stringify(status));
      });
    }), CLI_RUNS);
  });
});
