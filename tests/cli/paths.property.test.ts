// Property-based regression tests for bugs fixed in repository path handling.
// Each property names the commit whose fix it guards; see tests/PROPERTY-REGRESSIONS.md.
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, relative, isAbsolute, sep } from "node:path";
import { after, describe, it } from "node:test";
import fc from "fast-check";
import { copyProjectForInitDryRun } from "../../cli/commands/init.ts";
import { hashSource, IGNORED_SOURCE_ENTRY_NAMES } from "../../cli/lib/generator-runtime.ts";
import { resolveProjectRoot } from "../../cli/paths.ts";

const directories: string[] = [];
after(() => { for (const directory of directories) rmSync(directory, { recursive: true, force: true }); });
function temporary(prefix: string): string {
  const directory = realpathSync(mkdtempSync(join(tmpdir(), prefix)));
  directories.push(directory);
  return directory;
}
const inside = (root: string, path: string) => {
  const rel = relative(root, path);
  return rel !== ".." && !rel.startsWith(`..${sep}`) && !isAbsolute(rel);
};

describe("repository path containment", () => {
  // 6caf65f8: path containment was a lexical prefix check, so a symbolic link inside the
  // repository let generators read (and hash) files outside it.
  it("never reads a file whose real location is outside the repository", () => {
    const sandbox = temporary("paved-prop-safe-");
    const root = join(sandbox, "repo");
    const outside = join(sandbox, "outside");
    mkdirSync(join(root, "a", "b"), { recursive: true });
    mkdirSync(outside);
    writeFileSync(join(root, "a", "file.txt"), "inside");
    writeFileSync(join(root, "a", "b", "file.txt"), "inside");
    writeFileSync(join(outside, "file.txt"), "outside secret");
    symlinkSync(outside, join(root, "link"));
    symlinkSync(join(outside, "file.txt"), join(root, "a", "file-link.txt"));

    const segment = fc.constantFrom("a", "b", "link", "..", ".", "file.txt", "file-link.txt", "outside");
    fc.assert(fc.property(fc.array(segment, { minLength: 1, maxLength: 6 }), (segments) => {
      const path = segments.join("/");
      let hashed = false;
      try {
        hashSource(root, path);
        hashed = true;
      } catch {
        return; // Refusing (or a missing file) is always safe.
      }
      assert.ok(hashed);
      assert.ok(inside(root, realpathSync(join(root, path))), `${path} was read outside the repository`);
    }), { numRuns: 300 });
  });

  // ec5e2e35: discovery kept walking past the repository root and adopted Paved state from an
  // unrelated directory above it (for example a workspace root).
  it("never adopts Paved state from above the nearest repository root", () => {
    const name = fc.stringMatching(/^[a-z][a-z0-9]{0,6}$/);
    fc.assert(fc.property(
      fc.array(name, { minLength: 0, maxLength: 3 }),
      fc.array(name, { minLength: 1, maxLength: 3 }),
      fc.array(name, { minLength: 0, maxLength: 3 }),
      (abovePath, repositoryPath, belowPath) => {
        const workspace = temporary("paved-prop-discovery-");
        mkdirSync(join(workspace, ".paved"), { recursive: true });
        writeFileSync(join(workspace, ".paved", "manifest.yaml"), "apiVersion: paved/v1\n");
        const repository = join(workspace, ...abovePath, ...repositoryPath);
        const cwd = join(repository, ...belowPath);
        mkdirSync(join(repository, ".git"), { recursive: true });
        mkdirSync(cwd, { recursive: true });
        const resolution = resolveProjectRoot({ cwd });
        assert.notEqual(resolution.manifestPath, join(workspace, ".paved", "manifest.yaml"));
        assert.ok(inside(repository, resolution.projectRoot), `${resolution.projectRoot} is above ${repository}`);
      }), { numRuns: 50 });
  });

  // 9b538a2b: init --dry-run copied the project with its own, shorter skip list, so .env*
  // files and agent state (.claude, .agents) that generators never read were copied anyway.
  it("copies for an init dry run exactly what the generators may read", () => {
    const ignored = fc.oneof(
      fc.constantFrom(...IGNORED_SOURCE_ENTRY_NAMES.filter((name) => name !== ".git")),
      fc.stringMatching(/^[a-z.]{0,6}$/).map((suffix) => `.env${suffix}`),
    );
    const plain = fc.stringMatching(/^[a-z][a-z0-9]{0,5}$/).filter((name) => !(IGNORED_SOURCE_ENTRY_NAMES as readonly string[]).includes(name));
    const entry = fc.record({ parents: fc.array(plain, { maxLength: 2 }), name: fc.oneof(ignored, plain) });
    fc.assert(fc.property(fc.array(entry, { minLength: 1, maxLength: 8 }), (entries) => {
      const sandbox = temporary("paved-prop-dry-run-");
      const project = join(sandbox, "project");
      const copy = join(sandbox, "copy");
      mkdirSync(project);
      const kept: string[] = [];
      for (const { parents, name } of entries) {
        const isIgnored = name.startsWith(".env") || (IGNORED_SOURCE_ENTRY_NAMES as readonly string[]).includes(name);
        const directory = join(project, ...parents);
        // Ignored names become directories holding a file, or files themselves (.env.local).
        const target = isIgnored && !name.startsWith(".env") ? join(directory, name, "data.txt") : join(directory, name);
        if (existsSync(target)) continue;
        // An earlier entry may have made a file where this one needs a directory; skip it.
        try {
          mkdirSync(join(target, ".."), { recursive: true });
          writeFileSync(target, isIgnored ? "SECRET" : "plain");
        } catch { continue; }
        if (!isIgnored) kept.push(relative(project, target));
      }
      copyProjectForInitDryRun(project, copy);
      const walk = (directory: string): string[] => readdirSync(directory, { withFileTypes: true }).flatMap((item) =>
        item.isDirectory() ? walk(join(directory, item.name)) : [relative(copy, join(directory, item.name))]);
      const copied = existsSync(copy) ? walk(copy) : [];
      for (const path of copied) {
        assert.ok(!path.split(sep).some((part) => part.startsWith(".env") || (IGNORED_SOURCE_ENTRY_NAMES as readonly string[]).includes(part)), `${path} must not be copied`);
      }
      for (const path of kept) {
        if (!path.split(sep).some((part) => part.startsWith(".env") || (IGNORED_SOURCE_ENTRY_NAMES as readonly string[]).includes(part))) {
          assert.ok(copied.includes(path), `${path} was not copied`);
        }
      }
    }), { numRuns: 100 });
  });
});
