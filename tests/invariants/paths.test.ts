import assert from "node:assert/strict";
import { existsSync, lstatSync, mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, posix, relative, sep } from "node:path";
import { after, describe, it } from "node:test";
import { resolveConsumerPath, resolveSafePath } from "../../cli/lib/safe-path.ts";
import { forAll } from "./random.ts";

const sandbox = realpathSync(mkdtempSync(join(tmpdir(), "paved-invariant-paths-")));
after(() => rmSync(sandbox, { recursive: true, force: true }));

const SEGMENTS = ["a", "b", ".", "..", "", ".paved", "link", "..a", "a..", "x y"];
const isLink = (path: string) => { try { return lstatSync(path).isSymbolicLink(); } catch { return false; } };
const inside = (root: string, path: string) => {
  const rel = relative(root, path);
  return rel === "" || (rel !== ".." && !rel.startsWith(`..${sep}`) && !rel.startsWith(sep));
};

describe("invariant: a resolved path stays inside its root and never crosses a link", () => {
  const root = join(sandbox, "root");
  mkdirSync(join(root, "a", "b"), { recursive: true });
  mkdirSync(join(sandbox, "outside"), { recursive: true });
  symlinkSync(join(sandbox, "outside"), join(root, "link"));
  symlinkSync(join(sandbox, "outside"), join(root, "a", "link"));

  it("either returns a path inside the root or refuses", () => {
    forAll(3000, (random) => Array.from({ length: 1 + random.int(5) }, () => random.pick(SEGMENTS)).join("/"), (path) => {
      let resolved: string;
      try { resolved = resolveSafePath(root, path); } catch { return; }
      assert.ok(inside(root, resolved), `${path} resolved to ${resolved}`);
      // No existing component of the result below the root is a symbolic link.
      let current = root;
      for (const part of relative(root, resolved).split(sep).filter(Boolean)) {
        current = join(current, part);
        if (existsSync(current) || isLink(current)) assert.ok(!isLink(current), `${path} crossed the link ${current}`);
      }
    });
  });

  it("refuses every path whose normal form escapes", () => {
    forAll(3000, (random) => Array.from({ length: 1 + random.int(5) }, () => random.pick(SEGMENTS)).join("/"), (path) => {
      const normal = posix.normalize(path);
      if (normal === ".." || normal.startsWith("../")) assert.throws(() => resolveSafePath(root, path), /escapes/);
    });
  });
});

describe("invariant: .paved/ paths resolve in the state root and every other path in the source root", () => {
  const state = join(sandbox, "state");
  const source = join(sandbox, "source");
  mkdirSync(join(state, ".paved"), { recursive: true });
  mkdirSync(source, { recursive: true });

  it("routes by where a path lands, however it is spelled", () => {
    // Counterexamples before the fix: ".paved/../README.md" resolved in the state root, and
    // ".//.paved/x" and "src/../.paved/x" in the source root.
    assert.equal(resolveConsumerPath(state, source, ".paved/../README.md"), join(source, "README.md"));
    assert.equal(resolveConsumerPath(state, source, ".//.paved/x"), join(state, ".paved", "x"));
    assert.equal(resolveConsumerPath(state, source, "src/../.paved/x"), join(state, ".paved", "x"));
    forAll(3000, (random) => Array.from({ length: 1 + random.int(4) }, () => random.pick(["a", ".", "..", "", ".paved", ".paved2", "x"])).join("/"), (path) => {
      let resolved: string;
      try { resolved = resolveConsumerPath(state, source, path); } catch { return; }
      const normal = posix.normalize(path);
      const expectState = normal === ".paved" || normal.startsWith(".paved/");
      assert.equal(inside(state, resolved) && !inside(source, resolved), expectState, `${path} -> ${resolved}`);
    });
  });
});
