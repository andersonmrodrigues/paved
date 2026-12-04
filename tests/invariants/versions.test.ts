import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { compareCoreVersions, isCoreVersion } from "../../cli/lib/runtime-lock.ts";
import { at } from "../helpers.ts";
import { forAll } from "./random.ts";

// The launcher (integrations/shared/bootstrap.mjs) and the Core both order runtime versions
// and must agree: the launcher decides whether `update` adopts a plugin's runtime, the Core
// whether `status` offers it. The launcher is a standalone script, so its function is
// loaded from source.
function launcherCompare(): (a: string, b: string) => number {
  const source = readFileSync(at("integrations", "shared", "bootstrap.mjs"), "utf8");
  const start = source.indexOf("function compareVersions(");
  const end = source.indexOf("\n}\n", start);
  assert.ok(start >= 0 && end > start, "compareVersions not found in the launcher");
  return new Function(`${source.slice(start, end + 2)}\nreturn compareVersions;`)() as (a: string, b: string) => number;
}

// SemVer 2.0.0, section 11: each version is lower than the next.
const SPEC_ORDER = [
  "1.0.0-alpha", "1.0.0-alpha.1", "1.0.0-alpha.beta", "1.0.0-beta", "1.0.0-beta.2", "1.0.0-beta.11",
  "1.0.0-rc.1", "1.0.0", "1.0.1", "1.1.0", "2.0.0", "10.0.0",
];

function version(random: { int(n: number): number; pick<T>(items: readonly T[]): T; bool(p?: number): boolean }): string {
  const core = [random.int(3), random.int(12), random.int(12)].join(".");
  if (!random.bool(0.6)) return core;
  const ids = Array.from({ length: 1 + random.int(3) }, () => random.pick(["alpha", "beta", "rc", "0", "1", "2", "9", "10", "11", "x-y", "a-b"]));
  return `${core}-${ids.join(".")}`;
}

describe("invariant: runtime versions are totally ordered by SemVer precedence", () => {
  const launcher = launcherCompare();

  it("orders the SemVer specification's own example chain", () => {
    for (const compare of [compareCoreVersions, launcher]) {
      for (let i = 0; i < SPEC_ORDER.length; i += 1) {
        for (let j = 0; j < SPEC_ORDER.length; j += 1) {
          assert.equal(Math.sign(compare(SPEC_ORDER[i]!, SPEC_ORDER[j]!)), Math.sign(i - j), `${SPEC_ORDER[i]} vs ${SPEC_ORDER[j]}`);
        }
      }
    }
  });

  it("is antisymmetric, transitive and zero only for equal versions", () => {
    forAll(3000, (random) => [version(random), version(random), version(random)] as const, ([a, b, c]) => {
      assert.ok(isCoreVersion(a) && isCoreVersion(b) && isCoreVersion(c));
      const ab = Math.sign(compareCoreVersions(a, b));
      assert.equal(ab + Math.sign(compareCoreVersions(b, a)), 0);
      assert.equal(ab === 0, a === b);
      if (ab <= 0 && compareCoreVersions(b, c) <= 0) assert.ok(compareCoreVersions(a, c) <= 0);
    });
  });

  it("agrees with the launcher on every pair", () => {
    // Counterexamples before the fix: rc.10 sorted below rc.9 in both, and "1.0.0-a-b"
    // equalled "1.0.0-a-c" in the launcher (it dropped everything after a second "-")
    // while the Core ordered them.
    assert.ok(compareCoreVersions("1.0.0-rc.10", "1.0.0-rc.9") > 0);
    assert.ok(launcher("1.0.0-rc.10", "1.0.0-rc.9") > 0);
    assert.notEqual(launcher("1.0.0-a-b", "1.0.0-a-c"), 0);
    forAll(3000, (random) => [version(random), version(random)] as const, ([a, b]) => {
      assert.equal(Math.sign(launcher(a, b)), Math.sign(compareCoreVersions(a, b)));
    });
  });

  it("compares numeric parts exactly beyond 2^53", () => {
    assert.ok(compareCoreVersions("9007199254740993.0.0", "9007199254740992.0.0") > 0);
    assert.ok(launcher("9007199254740993.0.0", "9007199254740992.0.0") > 0);
  });
});
