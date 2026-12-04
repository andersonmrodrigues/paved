// Property-based regression tests for bugs fixed in the decision effect tiers.
// Each property names the commit whose fix it guards; see tests/PROPERTY-REGRESSIONS.md.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import fc from "fast-check";
import { EFFECT_TIERS, tierFor, type EffectTier } from "../../cli/lib/decisions/effects.ts";
import type { EffectClass } from "../../cli/lib/decisions/record.ts";

const effectClass = fc.constantFrom(...(Object.keys(EFFECT_TIERS) as EffectClass[]));

describe("effect tiers", () => {
  // 72ff7764: tierFor returned the canonical tier object, so a caller could mutate it and
  // weaken the answer channel of every later decision; unknown effects returned undefined.
  it("hands out copies: mutating a returned tier never changes a later lookup", () => {
    const field = fc.constantFrom<keyof EffectTier>("risk", "reversibility", "channel");
    fc.assert(fc.property(effectClass, fc.boolean(), field, fc.boolean(), (effect, planApproval, key, laterPlanApproval) => {
      const expected = { ...tierFor(effect, { planApproval: laterPlanApproval }) };
      const tier = tierFor(effect, { planApproval }) as unknown as Record<string, unknown>;
      try { tier[key] = "tampered"; } catch { /* a frozen copy is fine too */ }
      assert.deepEqual(tierFor(effect, { planApproval: laterPlanApproval }), expected);
    }));
  });

  it("refuses any effect class it does not know", () => {
    const known = new Set(Object.keys(EFFECT_TIERS));
    fc.assert(fc.property(fc.string(), (effect) => {
      fc.pre(!known.has(effect));
      assert.throws(() => tierFor(effect as EffectClass));
    }));
  });
});
