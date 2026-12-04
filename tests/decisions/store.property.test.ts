// Property-based regression tests for bugs fixed in the decision store.
// Each property names the commit whose fix it guards; see tests/PROPERTY-REGRESSIONS.md.
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { after, describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import fc from "fast-check";
import { stringify } from "yaml";
import { fingerprintOf } from "../../cli/lib/decisions/fingerprint.ts";
import type { Decision } from "../../cli/lib/decisions/record.ts";
import { DecisionStoreError, listDecisions, readDecision } from "../../cli/lib/decisions/store.ts";

const coreRoot = resolve(fileURLToPath(new URL("../..", import.meta.url)));
const workspaces: string[] = [];
after(() => { for (const path of workspaces) rmSync(path, { recursive: true, force: true }); });
function workspace(): string {
  const path = mkdtempSync(join(tmpdir(), "paved-prop-decisions-"));
  workspaces.push(path);
  return path;
}

describe("decision store", () => {
  // fe3bb0f5: readDecision trusted any YAML in .paved/decisions/, which is committed and
  // human-editable, so a hand edit could forge answered_by: agent or an impossible status.
  const evidence = [{ type: "file" as const, location: "pom.xml", sha256: "a".repeat(64) }];
  const valid = (id: string): Decision => ({
    apiVersion: "paved/v1", kind: "Decision", id, scope: "project", command: "verify",
    category: "material", authored_by: "runtime", question: "q", reason: "r",
    options: [{ id: "all", label: "All", description: "d", consequence: "c" }],
    evidence, required: true, required_answer: { type: "single-choice" },
    risk: "low", reversibility: "reversible", answer_channel: "relayed",
    status: "PENDING", fingerprint: fingerprintOf(evidence, ["a"]), created_at: "2026-09-28T00:00:00.000Z",
  });
  const tamper = fc.oneof(
    fc.constantFrom("agent", "paved", "ci").map((who) => (record: Record<string, unknown>) => {
      record.status = "ANSWERED"; record.answer = { option: "all" }; record.answered_by = who; record.answered_at = "2026-09-28T00:00:01.000Z";
    }),
    fc.stringMatching(/^[A-Z]{3,10}$/).filter((status) => !["PENDING", "ASKED", "ANSWERED", "APPLIED", "REJECTED", "CANCELLED", "SUPERSEDED", "FAILED", "STALE", "EXPIRED"].includes(status))
      .map((status) => (record: Record<string, unknown>) => { record.status = status; }),
    fc.constantFrom("risk", "reversibility", "answer_channel").map((key) => (record: Record<string, unknown>) => { record[key] = "whatever"; }),
    fc.constantFrom("question", "options", "fingerprint", "evidence", "status").map((key) => (record: Record<string, unknown>) => { delete record[key]; }),
  );

  it("rejects every tampered record on read instead of returning it", () => {
    fc.assert(fc.property(tamper, (mutate) => {
      const project = workspace();
      const id = "d-0123456789abcdef0123";
      mkdirSync(join(project, ".paved/decisions"), { recursive: true });
      const record = valid(id) as unknown as Record<string, unknown>;
      writeFileSync(join(project, `.paved/decisions/${id}.yaml`), stringify(record));
      assert.equal(readDecision(project, coreRoot, id)?.id, id, "the untampered record must read back");
      mutate(record);
      writeFileSync(join(project, `.paved/decisions/${id}.yaml`), stringify(record));
      assert.throws(() => readDecision(project, coreRoot, id), DecisionStoreError);
      assert.throws(() => listDecisions(project, coreRoot), DecisionStoreError);
    }), { numRuns: 60 });
  });
});
