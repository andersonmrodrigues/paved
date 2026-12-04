import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { coreWorkflowIds, loadContract } from "../../cli/lib/workflow-runs.ts";
import { assessRun, type WorkflowRunRecord } from "../../cli/lib/workflows.ts";
import { at } from "../helpers.ts";

// Every reader of a run takes the first record of a gate (`phase.gates.find`), so a run
// record is consistent only when each gate is recorded once. Counterexample before the
// fix: planning gates [plan-approved: rejected, plan-approved: approved] passed assessRun,
// which kept the last record, while the workflow commands read the first one, rejected.

describe("invariant: each gate of a phase is recorded once", () => {
  for (const id of coreWorkflowIds(at())) {
    it(`refuses a repeated gate in ${id}`, () => {
      const workflow = loadContract(at(), id);
      const phases = workflow.phases.map((phase) => ({
        phase: phase.phase, status: "completed" as const,
        gates: (phase.gates ?? []).map((gate) => ({ id: gate.id, status: gate.approval === undefined ? "passed" : "approved" })),
      }));
      const inputs = workflow.inputs.filter((input) => input.required).map((input) => ({ id: input.id, value: "x", source: "human" as const }));
      const run = { workflow: { id: workflow.id, version: workflow.version }, status: "completed", inputs, phases, events: [] } as unknown as WorkflowRunRecord;
      const baseline = assessRun(run, workflow);
      const gated = phases.find((phase) => phase.gates.length > 0);
      if (gated === undefined) return;
      gated.gates = [{ id: gated.gates[0]!.id, status: "rejected" }, ...gated.gates];
      assert.deepEqual(assessRun(run, workflow).filter((problem) => !baseline.includes(problem)),
        [`phase ${gated.phase} records a gate more than once`]);
    });
  }
});
