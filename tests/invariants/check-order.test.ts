import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { orderChecks, type OrderableCheck } from "../../cli/lib/verification-order.ts";
import { forAll } from "./random.ts";

// orderChecks is a depth-first topological sort. These tests check it exhaustively on
// every directed graph (self-loops included) with up to four checks, in every listing
// order of three, against an independent acyclicity test (Kahn's algorithm).

const IDS = ["a", "b", "c", "d"];

function graphs(n: number): OrderableCheck[][] {
  const ids = IDS.slice(0, n);
  const edges = ids.flatMap((from) => ids.map((to) => [from, to] as const));
  const result: OrderableCheck[][] = [];
  for (let mask = 0; mask < 2 ** edges.length; mask += 1) {
    result.push(ids.map((id) => ({
      id,
      depends_on: edges.filter(([from], index) => from === id && (mask & (1 << index)) !== 0).map(([, to]) => to),
    })));
  }
  return result;
}

function acyclic(checks: readonly OrderableCheck[]): boolean {
  const indegree = new Map(checks.map((check) => [check.id, (check.depends_on ?? []).length]));
  const queue = checks.filter((check) => indegree.get(check.id) === 0).map((check) => check.id);
  let removed = 0;
  while (queue.length > 0) {
    const id = queue.shift()!;
    removed += 1;
    for (const check of checks) {
      for (const dependency of check.depends_on ?? []) {
        if (dependency !== id) continue;
        indegree.set(check.id, indegree.get(check.id)! - 1);
        if (indegree.get(check.id) === 0) queue.push(check.id);
      }
    }
  }
  return removed === checks.length;
}

function assertSound(checks: readonly OrderableCheck[]): void {
  const result = orderChecks(checks);
  const byId = new Map(checks.map((check) => [check.id, check]));
  if ("ordered" in result) {
    assert.ok(acyclic(checks), "ordered a graph that has a cycle");
    assert.deepEqual(result.ordered.map((c) => c.id).sort(), checks.map((c) => c.id).sort(), "not a permutation");
    const position = new Map(result.ordered.map((check, index) => [check.id, index]));
    for (const check of checks) {
      for (const dependency of check.depends_on ?? []) {
        assert.ok(position.get(dependency)! < position.get(check.id)!, `${check.id} runs before its dependency ${dependency}`);
      }
    }
    // Dependencies allowing, the profile order is kept: with no edges, the order is the input.
    if (checks.every((check) => (check.depends_on ?? []).length === 0)) assert.deepEqual(result.ordered, [...checks]);
  } else if ("cycle" in result) {
    assert.ok(!acyclic(checks), "reported a cycle in an acyclic graph");
    const cycle = result.cycle;
    assert.ok(cycle.length >= 2 && cycle[0] === cycle[cycle.length - 1], `not a closed walk: ${cycle.join(" -> ")}`);
    for (let i = 0; i + 1 < cycle.length; i += 1) {
      assert.ok((byId.get(cycle[i]!)!.depends_on ?? []).includes(cycle[i + 1]!), `${cycle[i]} -> ${cycle[i + 1]} is not an edge`);
    }
  } else {
    assert.fail("reported unresolved dependencies although every dependency is listed");
  }
}

describe("invariant: checks run after the checks they depend on", () => {
  it("orders every graph of up to four checks soundly and completely", () => {
    let count = 0;
    for (let n = 0; n <= 4; n += 1) {
      for (const checks of graphs(n)) {
        assertSound(checks);
        count += 1;
      }
    }
    assert.equal(count, 1 + 2 + 16 + 512 + 65536);
  });

  it("does not depend on the listing order for soundness", () => {
    for (const checks of graphs(3)) {
      for (const order of [[0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]]) {
        assertSound(order.map((index) => checks[index]!));
      }
    }
  });

  it("reports exactly the dependencies nobody lists, before looking for cycles", () => {
    forAll(500, (random) => {
      const ids = IDS.slice(0, 1 + random.int(4));
      const universe = [...ids, "x", "y"];
      return ids.map((id) => ({ id, depends_on: random.subset(universe, 0.3) }));
    }, (checks) => {
      const missing = checks.flatMap((check) => check.depends_on.filter((d) => !IDS.includes(d)).map((dependency) => ({ check: check.id, dependency })));
      const result = orderChecks(checks);
      if (missing.length === 0) assert.ok(!("unresolved" in result));
      else assert.deepEqual(result, { unresolved: missing });
    });
  });
});
