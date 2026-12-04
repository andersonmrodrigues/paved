import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { fingerprintOf, isStale } from "../../cli/lib/decisions/fingerprint.ts";
import { canTransition, contentOrder, decisionId, type Decision, type DecisionStatus } from "../../cli/lib/decisions/record.ts";
import { forAll } from "./random.ts";

const STATUSES: DecisionStatus[] = ["PENDING", "ASKED", "ANSWERED", "APPLIED", "REJECTED", "CANCELLED", "SUPERSEDED"];
const TERMINAL = new Set<DecisionStatus>(["REJECTED", "CANCELLED", "SUPERSEDED"]);

// Strings localeCompare("en") ties although they differ: canonically equivalent forms,
// ignorable code points and soft hyphens. These are the inputs that broke order independence.
const TIED = ["a", "a​", "a\u0000", "é", "é", "x­", "x", "B", "b", "-", "_", "a-b", "ab"];

describe("invariant: the decision lifecycle terminates and supersedes only what may move", () => {
  it("has an acyclic transition graph whose sinks are exactly the terminal states", () => {
    // Acyclic: a depth-first search over the 7x7 relation finds no back edge.
    const state = new Map<DecisionStatus, "open" | "done">();
    const visit = (from: DecisionStatus): void => {
      assert.notEqual(state.get(from), "open", `cycle through ${from}`);
      if (state.get(from) === "done") return;
      state.set(from, "open");
      for (const to of STATUSES) if (canTransition(from, to)) visit(to);
      state.set(from, "done");
    };
    for (const status of STATUSES) visit(status);
    for (const from of STATUSES) {
      const sink = STATUSES.every((to) => !canTransition(from, to));
      assert.equal(sink, TERMINAL.has(from), `${from} sink=${sink}`);
    }
  });

  it("only reports as stale a decision that can legally be superseded", () => {
    for (const status of STATUSES) {
      const decision = { status, fingerprint: { inputs: [], sha256: "old" } } as unknown as Decision;
      const stale = isStale(decision, { inputs: [], sha256: "new" });
      assert.equal(stale, canTransition(status, "SUPERSEDED"), status);
      assert.equal(isStale(decision, { inputs: [], sha256: "old" }), false, `${status} with an unchanged fingerprint`);
    }
  });
});

describe("invariant: content-derived ids and fingerprints ignore input order", () => {
  it("is a total order: distinct strings never tie", () => {
    for (const a of TIED) for (const b of TIED) {
      assert.equal(contentOrder(a, b) === 0, a === b, JSON.stringify([a, b]));
      assert.equal(Math.sign(contentOrder(a, b)) + Math.sign(contentOrder(b, a)), 0);
    }
  });

  it("keeps the localeCompare order wherever it does not tie, so stored ids are unchanged", () => {
    for (const a of TIED) for (const b of TIED) {
      const locale = a.localeCompare(b, "en");
      if (locale !== 0) assert.equal(Math.sign(contentOrder(a, b)), Math.sign(locale));
    }
  });

  it("gives the same decision id and fingerprint for every permutation of the candidates", () => {
    // Counterexample before the fix: ["a", "a​"] and ["a​", "a"] gave different ids.
    assert.equal(decisionId("q", "project", ["a", "a​"]), decisionId("q", "project", ["a​", "a"]));
    assert.equal(fingerprintOf([], ["é", "é"]).sha256, fingerprintOf([], ["é", "é"]).sha256);
    forAll(300, (random) => {
      const candidates = random.subset(TIED, 0.5);
      return { candidates, shuffled: random.shuffle(candidates), evidence: random.subset(TIED, 0.3) };
    }, ({ candidates, shuffled, evidence }) => {
      assert.equal(decisionId("q", "run", candidates), decisionId("q", "run", shuffled));
      const files = (list: string[]) => list.map((location) => ({ type: "file" as const, location, sha256: "0".repeat(64) }));
      assert.equal(fingerprintOf(files(evidence), candidates).sha256, fingerprintOf(files([...evidence].reverse()), shuffled).sha256);
    });
  });
});
