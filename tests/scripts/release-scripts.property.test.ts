// Property-based regression tests for bugs fixed in the release helper scripts.
// Each property names the commit whose fix it guards; see tests/PROPERTY-REGRESSIONS.md.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import fc from "fast-check";

const repository = resolve(fileURLToPath(new URL("../..", import.meta.url)));
// Each run spawns a Node process, so keep the run count modest.
const SPAWN_RUNS = { numRuns: 40 };

type Version = [number, number, number];
type Bump = "major" | "minor" | "patch";
const component = fc.nat({ max: 40 });
const version = fc.tuple(component, component, component) as fc.Arbitrary<Version>;
const bumpKind = fc.constantFrom<Bump>("major", "minor", "patch");
const format = (parts: readonly number[]) => parts.join(".");

function bumped([major, minor, patch]: Version, kind: Bump): Version {
  if (kind === "major") return [major + 1, 0, 0];
  if (kind === "minor") return [major, minor + 1, 0];
  return [major, minor, patch + 1];
}
const compare = (a: readonly number[], b: readonly number[]) => a[0]! - b[0]! || a[1]! - b[1]! || a[2]! - b[2]!;

describe("release-versions.mjs", () => {
  // f552e455: the plugin always took a patch bump, so the 2.0.0 Core shipped in plugin 1.9.13.
  it("moves the plugin by the Core's bump kind and never lets its major trail the Core's", () => {
    fc.assert(fc.property(version, version, bumpKind, (core, plugin, kind) => {
      const result = spawnSync(process.execPath, [join(repository, "release-versions.mjs"), format(core), format(plugin), kind], { encoding: "utf8" });
      assert.equal(result.status, 0, result.stderr);
      const [nextCore, nextPlugin] = result.stdout.trim().split(" ").map((text) => text.split(".").map(Number)) as [Version, Version];
      assert.deepEqual(nextCore, bumped(core, kind));
      assert.ok(nextPlugin[0] >= nextCore[0], `plugin ${format(nextPlugin)} trails Core ${format(nextCore)}`);
      assert.ok(compare(nextPlugin, plugin) > 0, "the plugin version must increase");
      // When the plugin is already ahead on major, it takes exactly the same kind of bump as the Core.
      if (bumped(plugin, kind)[0] >= nextCore[0]) assert.deepEqual(nextPlugin, bumped(plugin, kind));
    }), SPAWN_RUNS);
  });
});

describe("release-changelog.mjs", () => {
  // 30351377: pending entries were dated under the *current* version instead of shipping in
  // the version being released.
  const entry = fc.stringMatching(/^[A-Za-z][A-Za-z0-9 ,.]{0,30}$/).map((text) => `- ${text}\n`);
  const legacy = fc.boolean();

  it("ships every pending entry under the released version and keeps history untouched", () => {
    fc.assert(fc.property(version, fc.array(entry, { minLength: 1, maxLength: 5 }), fc.array(entry, { maxLength: 3 }), legacy,
      (current, pending, history, legacyHeading) => {
        const next = bumped(current, "minor");
        const heading = legacyHeading ? `## [${format(current)}] - Unreleased` : "## [Unreleased]";
        const historySection = `## [${format(current)}] - 2026-01-01\n\n${history.join("")}`;
        const original = `# Changelog\n\n${heading}\n\n${pending.join("")}\n${legacyHeading ? "" : historySection}`;
        const directory = mkdtempSync(join(tmpdir(), "paved-prop-changelog-"));
        try {
          const path = join(directory, "CHANGELOG.md");
          writeFileSync(path, original);
          const result = spawnSync(process.execPath, [join(repository, "release-changelog.mjs"), path, format(current), format(next), "2026-12-03"], { encoding: "utf8" });
          assert.equal(result.status, 0, result.stderr);
          const content = readFileSync(path, "utf8");
          const released = content.indexOf(`## [${format(next)}] - 2026-12-03\n`);
          assert.ok(released >= 0, content);
          const releasedEnd = content.indexOf("\n## ", released + 1);
          const releasedSection = content.slice(released, releasedEnd === -1 ? undefined : releasedEnd + 1);
          for (const item of pending) assert.ok(releasedSection.includes(item), `${item} missing from ${releasedSection}`);
          assert.ok(content.indexOf("## [Unreleased]\n") < released, "an empty Unreleased section must lead");
          if (!legacyHeading) assert.ok(content.endsWith(historySection), "released history must be unchanged");
        } finally {
          rmSync(directory, { recursive: true, force: true });
        }
      }), SPAWN_RUNS);
  });
});
