import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { assessEvidence, evaluateCompletion, withinThreshold, type EvidenceRecord, type EvidenceRegistry } from "../../cli/lib/evidence.ts";
import { forAll, type Random } from "./random.ts";

// Paved's central promise: "a record that claims more than its own observations support is
// rejected". These properties state that promise for evaluateCompletion and assessEvidence
// over randomly generated, structurally plausible records.

const REGISTRY: EvidenceRegistry = {
  checkTypes: {
    unit: { supports: ["behavior"] },
    integration: { supports: ["behavior", "non-regression"] },
    build: { supports: ["structure"] },
  },
  artifactKinds: {
    review: { supports: ["behavior"], selfReportable: false },
    screenshot: { supports: ["behavior"], selfReportable: true },
  },
};
const TYPES = ["unit", "integration", "build"];
const CLAIMS = ["behavior", "non-regression", "structure"];
const RECORDERS = ["agent", "paved", "ci"];
const RANK = (recorder: string) => RECORDERS.indexOf(recorder);
const SUMMARIES = ["ok", "boom", "db is blocked: lock held", "network is blocked: offline"];

function record(random: Random): { record: EvidenceRecord; minimum: string } {
  const revision = "r1";
  const checks = Array.from({ length: random.int(4) }, (_, index) => {
    const status = random.pick(["passed", "failed", "error", "blocked", "inconclusive", "skipped"]);
    return {
      id: `c${index}`, check: `project.c${index}`, type: random.pick(TYPES),
      ...(random.bool(0.3) ? { covers: random.subset(TYPES, 0.4) } : {}),
      tool: { id: "t", version: "1" }, status,
      ...(status === "blocked" || status === "skipped" ? { reason: random.pick(SUMMARIES) } : {}),
      ...(status === "failed" || status === "error" ? { summary: random.pick(SUMMARIES) } : {}),
      execution: { recorded_by: random.pick(RECORDERS), revision: random.bool(0.9) ? revision : "r0" },
    };
  });
  const artifacts = Array.from({ length: random.int(3) }, (_, index) => ({
    id: `a${index}`, kind: random.pick(["review", "screenshot"]), recorded_by: random.pick(["agent", "human", "ci"]),
    revision: random.bool(0.9) ? revision : "r0",
  }));
  const refs = [...checks.map((c) => c.id), ...artifacts.map((a) => a.id), "ghost"];
  const claims = Array.from({ length: random.int(3) }, (_, index) => ({
    id: `k${index}`, type: random.pick(CLAIMS), supported_by: random.subset(refs, 0.4).slice(0, 3),
  })).filter((claim) => claim.supported_by.length > 0);
  const required = random.subset(TYPES, 0.4);
  return {
    minimum: random.pick(RECORDERS),
    record: {
      change: { revision },
      plan: { required, recommended: random.subset(TYPES, 0.2), evidence: random.subset(["check-result", "review"], 0.3) },
      claims, checks, artifacts,
      gaps: random.subset(required, 0.3).map((type) => ({ check_type: type, risk: random.pick(["low", "high"]), ...(random.bool() ? { accepted_by: "dana" } : {}) })),
      rules: random.bool(0.3) ? [{ id: "r", severity: random.pick(["error", "warning", "info"]), status: random.pick(["satisfied", "violated"]) }] : [],
      completion: {
        status: random.pick(["complete", "incomplete", "blocked"]),
        verification: random.pick(["verified", "partially-verified", "unverified"]),
        criteria: [{ met: random.bool(0.85) }],
      },
    },
  };
}

const CASES = 4000;

describe("invariant: completion is never granted beyond the observations", () => {
  it("grants complete only when every requirement is observed", () => {
    forAll(CASES, record, ({ record: r, minimum }) => {
      const evaluation = evaluateCompletion(r, REGISTRY, { minimum_recorder: minimum });
      if (evaluation.status !== "complete") return;
      const counts = (c: EvidenceRecord["checks"][number]) => c.status === "passed" && RANK(c.execution.recorded_by) >= RANK(minimum);
      assert.equal(evaluation.verification, "verified");
      assert.ok(r.checks.every((c) => c.status !== "failed" && c.status !== "error"), "a failed check");
      assert.ok(r.checks.every((c) => c.execution.revision === r.change.revision), "a check of another revision");
      assert.ok(r.completion.criteria.every((c) => c.met), "an unmet criterion");
      assert.ok(!(r.rules ?? []).some((rule) => rule.status === "violated" && rule.severity === "error"), "a violated error rule");
      for (const type of r.plan.required) {
        assert.ok(r.checks.some((c) => counts(c) && [c.type, ...(c.covers ?? [])].includes(type)), `required ${type} unobserved`);
      }
      for (const claim of r.claims) assert.ok(claim.supported_by.length > 0, `claim ${claim.id} unsupported`);
    });
  });

  it("reports blocked only when everything missing is a required check that could not run", () => {
    // Counterexample before the fix: a failed check whose summary read "db is blocked: lock held"
    // made the whole record "blocked" (waiting on others) instead of "incomplete".
    forAll(CASES, record, ({ record: r, minimum }) => {
      const evaluation = evaluateCompletion(r, REGISTRY, { minimum_recorder: minimum });
      if (evaluation.status !== "blocked") return;
      assert.ok(r.checks.every((c) => c.status !== "failed" && c.status !== "error"), "a failed check reads as blocked");
      assert.ok(r.completion.criteria.every((c) => c.met), "an unmet criterion reads as blocked");
      assert.ok((r.gaps ?? []).length === 0 || r.plan.required.every((t) => !(r.gaps ?? []).some((g) => g.check_type === t)
        || r.checks.some((c) => c.status === "passed" && [c.type, ...(c.covers ?? [])].includes(t))), "a gap reads as blocked");
      assert.ok(r.checks.some((c) => c.status === "blocked"), "blocked without a blocked check");
    });
  });

  it("rejects every record that states more than its evaluation", () => {
    const rank = ["unverified", "partially-verified", "verified"];
    forAll(CASES, record, ({ record: r, minimum }) => {
      const evaluation = evaluateCompletion(r, REGISTRY, { minimum_recorder: minimum });
      const overclaims = (r.completion.status === "complete" && evaluation.status !== "complete")
        || rank.indexOf(r.completion.verification) > rank.indexOf(evaluation.verification);
      if (overclaims) assert.ok(assessEvidence(r, REGISTRY, { minimum_recorder: minimum }).length > 0, "an overclaim was accepted");
    });
  });

  it("never lets an agent's self-reported review support a claim", () => {
    forAll(CASES, record, ({ record: r, minimum }) => {
      const onlyReviews = r.claims.filter((claim) => claim.supported_by.every((ref) =>
        r.artifacts?.some((a) => a.id === ref && a.kind === "review" && a.recorded_by === "agent")));
      if (onlyReviews.length === 0) return;
      assert.equal(evaluateCompletion(r, REGISTRY, { minimum_recorder: minimum }).strength, "asserted");
    });
  });
});

describe("invariant: a measurement passes exactly when it is within its threshold", () => {
  it("is monotone: improving the current value never turns a pass into a failure", () => {
    forAll(2000, (random) => ({
      direction: random.pick(["lower-is-better", "higher-is-better"]),
      baseline: { value: random.int(200) - 100 },
      current: { value: random.int(200) - 100 },
      threshold: { max_regression: random.int(50) / 10, relative: random.bool() },
      better: random.int(20),
    }), (m) => {
      if (!withinThreshold(m)) return;
      const step = m.direction === "lower-is-better" ? -m.better : m.better;
      assert.ok(withinThreshold({ ...m, current: { value: m.current.value + step } }));
    });
  });

  it("never passes a measurement that is not a number", () => {
    for (const value of [Number.NaN]) {
      for (const direction of ["lower-is-better", "higher-is-better"]) {
        assert.equal(withinThreshold({ direction, baseline: { value: 1 }, current: { value }, threshold: { max_regression: 1, relative: false } }), false);
        assert.equal(withinThreshold({ direction, baseline: { value }, current: { value: 1 }, threshold: { max_regression: 1, relative: true } }), false);
      }
    }
  });
});
