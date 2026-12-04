// Property-based regression tests for bugs fixed in check and test-command detection.
// Each property names the commit whose fix it guards; see tests/PROPERTY-REGRESSIONS.md.
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, describe, it } from "node:test";
import fc from "fast-check";
import { planMavenDependencies } from "../../adapters/technology/java/maven-dependencies.ts";
import { detectCheckCandidates } from "../../cli/lib/decisions/providers/verification.ts";

const workspaces: string[] = [];
after(() => { for (const path of workspaces) rmSync(path, { recursive: true, force: true }); });
function workspace(files: Record<string, string>): string {
  const root = mkdtempSync(join(tmpdir(), "paved-prop-checks-"));
  workspaces.push(root);
  for (const [path, content] of Object.entries(files)) {
    mkdirSync(join(root, path, ".."), { recursive: true });
    writeFileSync(join(root, path), content);
  }
  return root;
}

describe("npm test script detection", () => {
  // 9fc0e8e6: only a script named exactly `test` was offered, so projects that split their
  // suites into test:unit, test:e2e and similar had no governed test command at all.
  const segment = fc.stringMatching(/^[a-z0-9][a-z0-9_-]{0,7}$/);
  const namespaced = fc.array(fc.oneof(segment, fc.constantFrom("unit", "e2e", "integration")), { minLength: 1, maxLength: 3 })
    .map((segments) => `test:${segments.join(":")}`);
  const noise = fc.constantFrom("build", "lint", "pretest", "testing", "start", "test-unit");

  it("offers every namespaced test script as a candidate of its declared level", () => {
    fc.assert(fc.property(fc.uniqueArray(namespaced, { minLength: 1, maxLength: 4 }), fc.uniqueArray(noise, { maxLength: 3 }), (tests, others) => {
      const scripts = Object.fromEntries([...tests, ...others].map((name) => [name, `node --test ${name.replaceAll(":", "-")}`]));
      const candidates = detectCheckCandidates(workspace({ "package.json": JSON.stringify({ scripts }) }));
      for (const name of tests) {
        const candidate = candidates.find((item) => item.command === name);
        assert.ok(candidate, `${name} was not offered: ${JSON.stringify(candidates.map((item) => item.command))}`);
        const level = /(^|:)e2e($|:)/.test(name) ? "e2e" : /(^|:)integration($|:)/.test(name) ? "integration" : "unit";
        assert.equal(candidate.type, level, name);
      }
      const ids = candidates.map((item) => item.id);
      assert.equal(new Set(ids).size, ids.length, `duplicate candidate ids: ${ids.join(", ")}`);
    }), { numRuns: 60 });
  });
});

describe("Maven module test order", () => {
  // 1b55ec3b: module tests ran in alphabetical order, so a module ran before the local
  // modules it depends on were installed and resolved stale or missing artifacts.
  const graph = fc.integer({ min: 2, max: 6 }).chain((size) => fc.record({
    size: fc.constant(size),
    // edges[i] lists the modules module i depends on; only lower indices, so the graph is acyclic.
    edges: fc.tuple(...Array.from({ length: size }, (_, index) => fc.subarray(Array.from({ length: index }, (_, j) => j)))),
    names: fc.uniqueArray(fc.stringMatching(/^[a-z]{1,6}$/), { minLength: size, maxLength: size }),
    order: fc.shuffledSubarray(Array.from({ length: size }, (_, index) => index), { minLength: size, maxLength: size }),
  }));
  const pom = (artifact: string, dependencies: readonly string[]) =>
    `<project><parent><groupId>example</groupId><artifactId>parent</artifactId><version>1.0</version></parent><artifactId>${artifact}</artifactId>`
    + (dependencies.length ? `<dependencies>${dependencies.map((dependency) => `<dependency><groupId>example</groupId><artifactId>${dependency}</artifactId><version>1.0</version></dependency>`).join("")}</dependencies>` : "")
    + "</project>";

  it("tests every local dependency before the modules that consume it", () => {
    fc.assert(fc.property(graph, ({ edges, names, order }) => {
      const scopes = names.map((name) => `mod-${name}`);
      const root = workspace(Object.fromEntries(scopes.map((scope, index) =>
        [`${scope}/pom.xml`, pom(scope, (edges[index] as number[]).map((dependency) => scopes[dependency]!))])));
      const plan = planMavenDependencies(root, order.map((index) => scopes[index]!));
      assert.deepEqual([...plan.scopes].sort(), [...scopes].sort(), "every module runs exactly once");
      const position = new Map(plan.scopes.map((scope, index) => [scope, index]));
      const consumed = new Set<string>();
      scopes.forEach((scope, index) => {
        for (const dependency of edges[index] as number[]) {
          consumed.add(scopes[dependency]!);
          assert.ok(position.get(scopes[dependency]!)! < position.get(scope)!, `${scopes[dependency]} must run before ${scope}: ${plan.scopes.join(" -> ")}`);
        }
      });
      assert.deepEqual([...plan.installs].sort(), [...consumed].sort(), "exactly the consumed modules are installed");
    }), { numRuns: 80 });
  });
});
