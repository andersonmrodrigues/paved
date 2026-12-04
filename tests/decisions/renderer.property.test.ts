// Property-based regression tests for bugs fixed in the decision renderer.
// Each property names the commit whose fix it guards; see tests/PROPERTY-REGRESSIONS.md.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import fc from "fast-check";
import { renderDecisions } from "../../cli/output.ts";
import type { DecisionProjection } from "../../cli/result.ts";

const text = fc.stringMatching(/^[A-Za-z][A-Za-z ,.?]{0,40}$/);

describe("decision renderer", () => {
  // 1711cb7f: every human-authored decision was described as irreversible, although plan
  // approval forces that channel onto reversible and recoverable decisions too.
  const projection = fc.record({
    id: fc.stringMatching(/^d-[a-f0-9]{20}$/),
    question: text, reason: text,
    options: fc.uniqueArray(fc.record({ id: fc.stringMatching(/^[a-z]{1,8}$/), label: text, description: text, consequence: text }), { minLength: 1, maxLength: 3, selector: (option) => option.id }),
    evidence: fc.constant([]),
    required: fc.boolean(),
    risk: fc.constantFrom("low", "medium", "high"),
    reversibility: fc.constantFrom("reversible", "recoverable", "irreversible"),
    answerChannel: fc.constantFrom("relayed", "human-authored"),
    runId: fc.option(fc.stringMatching(/^intent-[a-f0-9]{8}$/), { nil: undefined }),
  }) as fc.Arbitrary<DecisionProjection>;

  it("only claims what the answer channel guarantees", () => {
    fc.assert(fc.property(fc.array(projection, { minLength: 1, maxLength: 3 }), fc.constantFrom("init", "verify", "intent"), (decisions, command) => {
      const output = renderDecisions({ command, status: "warning", decisions, diagnostics: [] });
      const blocks = output.split(/\n(?=  \S)/).slice(1);
      for (const decision of decisions) {
        const block = blocks.find((item) => item.includes(decision.id)) ?? "";
        if (decision.reversibility !== "irreversible") assert.doesNotMatch(block, /irreversible/i, block);
        if (decision.answerChannel === "human-authored") {
          assert.match(block, new RegExp(`\\.paved/approvals/${decision.id}\\.json`));
          assert.doesNotMatch(block, /--answer/);
        } else {
          assert.match(block, new RegExp(`--answer ${decision.id}=`));
          assert.doesNotMatch(block, /--run undefined/);
        }
      }
    }));
  });
});
