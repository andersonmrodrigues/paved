// Property-based regression tests for bugs fixed in the decision gate.
// Each property names the commit whose fix it guards; see tests/PROPERTY-REGRESSIONS.md.
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { after, describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import fc from "fast-check";
import { runDecisionGate, type DecisionCandidate } from "../../cli/lib/decisions/gate.ts";
import { listDecisions } from "../../cli/lib/decisions/store.ts";

const coreRoot = resolve(fileURLToPath(new URL("../..", import.meta.url)));
const workspaces: string[] = [];
after(() => { for (const path of workspaces) rmSync(path, { recursive: true, force: true }); });
function workspace(): string {
  const path = mkdtempSync(join(tmpdir(), "paved-prop-decisions-"));
  workspaces.push(path);
  return path;
}
const text = fc.stringMatching(/^[A-Za-z][A-Za-z ,.?]{0,40}$/);

describe("decision gate", () => {
  // 1f3f01f0: when a runtime update replaced a question but kept its handler, the old
  // pending decision stayed live beside the new one and could be answered with stale options.
  const candidate = (question: string): DecisionCandidate => ({
    scope: "project", question, reason: "The runtime asks.",
    options: [
      { id: "all", label: "All", description: "Adopt all.", consequence: "All become gates." },
      { id: "none", label: "None", description: "Adopt none.", consequence: "Nothing changes." },
    ],
    evidence: [{ type: "file", location: "pom.xml", sha256: "a".repeat(64) }],
    required: true, requiredAnswer: { type: "single-choice" }, effect: "config-additive",
    handler: "testing.adopt", candidates: ["mvn-test"],
  });
  const retired = new Set(["SUPERSEDED", "CANCELLED", "REJECTED"]);

  it("keeps exactly one live decision per handler however often its question is replaced", () => {
    fc.assert(fc.property(fc.uniqueArray(text, { minLength: 2, maxLength: 5 }), (questions) => {
      const project = workspace();
      for (const question of questions) {
        const result = runDecisionGate({
          context: { projectRoot: project, coreRoot, command: "init", answers: [] },
          providers: [() => [candidate(question)]], handlers: new Map(), persist: true,
        });
        assert.deepEqual(result.projections.map((projection) => projection.question), [question]);
        const live = listDecisions(project, coreRoot).filter((decision) => decision.handler === "testing.adopt" && !retired.has(decision.status));
        assert.deepEqual(live.map((decision) => decision.question), [question], "only the current question may stay live");
      }
    }), { numRuns: 30 });
  });
});
