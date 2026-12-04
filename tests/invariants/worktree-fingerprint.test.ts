import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, describe, it } from "node:test";
import { companionDocuments } from "../../cli/lib/review-block.ts";
import { fingerprintWorktree } from "../../cli/lib/verification-runner.ts";
import { forAll } from "./random.ts";

const sandbox = mkdtempSync(join(tmpdir(), "paved-invariant-fingerprint-"));
after(() => rmSync(sandbox, { recursive: true, force: true }));

const git = (cwd: string, ...args: string[]) => execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.com", "-c", "commit.gpgsign=false", ...args], { cwd, stdio: "pipe" });

function repository(name: string): string {
  const path = join(sandbox, name);
  mkdirSync(path, { recursive: true });
  git(path, "init", "-q");
  writeFileSync(join(path, "tracked.txt"), "one\n");
  git(path, "add", ".");
  git(path, "commit", "-q", "-m", "init");
  return path;
}

describe("invariant: the working tree fingerprint exists for every tree and changes with its content", () => {
  it("fingerprints a tree that holds an untracked nested repository, and sees changes inside it", () => {
    // Counterexample before the fix: Git lists a nested repository as one "sub/" entry, which
    // was read as a file and threw, so paved verify and paved test failed in such a project.
    const project = repository("nested");
    const nested = join(project, "vendor", "lib");
    mkdirSync(nested, { recursive: true });
    git(nested, "init", "-q");
    writeFileSync(join(nested, "a.txt"), "a\n");
    const first = fingerprintWorktree(project);
    assert.equal(first.uncommitted, true);
    assert.equal(fingerprintWorktree(project).worktreeSha, first.worktreeSha, "not deterministic");
    writeFileSync(join(nested, "a.txt"), "b\n");
    const edited = fingerprintWorktree(project);
    assert.notEqual(edited.worktreeSha, first.worktreeSha, "an edit inside the nested repository went unseen");
    git(nested, "add", ".");
    git(nested, "commit", "-q", "-m", "n");
    const committed = fingerprintWorktree(project);
    writeFileSync(join(nested, "a.txt"), "c\n");
    git(nested, "commit", "-q", "-am", "n2");
    assert.notEqual(fingerprintWorktree(project).worktreeSha, committed.worktreeSha, "a commit inside the nested repository went unseen");
  });

  it("gives equal trees equal digests and different trees different digests (unversioned)", () => {
    // The unversioned digest is a length-prefixed, tagged encoding of (path, mode, bytes) in
    // sorted order, so it is injective up to SHA-256 collisions. Checked on random small trees.
    let index = 0;
    forAll(40, (random) => {
      const files = new Map<string, string>();
      for (let i = 0; i < 1 + random.int(4); i += 1) files.set(random.pick(["a", "b", "d/a", "d/e/f", "a b"]), random.pick(["", "x", "xx", "\0", "x\n"]));
      const variant = new Map(files);
      const key = random.pick([...files.keys()]);
      variant.set(key, `${files.get(key)}!`);
      return { files: [...files], variant: [...variant] };
    }, ({ files, variant }) => {
      // The digest also binds the location, so both trees are written at the same place.
      const root = join(sandbox, "plain", `t${index++}`);
      const write = (entries: [string, string][]) => {
        rmSync(root, { recursive: true, force: true });
        for (const [path, content] of entries) {
          mkdirSync(join(root, path, ".."), { recursive: true });
          writeFileSync(join(root, path), content);
        }
        return fingerprintWorktree(root).worktreeSha;
      };
      const original = write(files);
      assert.equal(write(files), original, "equal content, different digest");
      assert.notEqual(write(variant), original, "different content, same digest");
    });
  });
});

describe("invariant: a run's companion documents are its own", () => {
  it("never lists the documents of a run whose id only extends this one", () => {
    // Counterexample before the fix: a second run for the same request gets the id "<run>-2",
    // and the first run's review listed .paved/documents/*/<run>-2.md as its own.
    const project = join(sandbox, "companions");
    for (const id of ["fix-login", "fix-login-2"]) {
      mkdirSync(join(project, ".paved/generated/runs"), { recursive: true });
      writeFileSync(join(project, ".paved/generated/runs", `${id}.yaml`), "kind: WorkflowRun\n");
    }
    mkdirSync(join(project, ".paved/documents/plans"), { recursive: true });
    for (const name of ["fix-login.md", "fix-login-design.md", "fix-login-2.md", "fix-login-2-design.md"]) {
      writeFileSync(join(project, ".paved/documents/plans", name), "# doc\n");
    }
    assert.deepEqual(companionDocuments(project, "fix-login", ""), [".paved/documents/plans/fix-login-design.md", ".paved/documents/plans/fix-login.md"]);
    assert.deepEqual(companionDocuments(project, "fix-login-2", ""), [".paved/documents/plans/fix-login-2-design.md", ".paved/documents/plans/fix-login-2.md"]);
  });
});
