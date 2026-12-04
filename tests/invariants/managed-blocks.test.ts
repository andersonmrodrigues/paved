import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, describe, it } from "node:test";
import { ensureAgentsBlock, inspectAgentsBlock } from "../../cli/lib/agents-block.ts";
import { assessProvenance, parseManagedBlocks } from "../../cli/lib/provenance.ts";
import { at } from "../helpers.ts";
import { forAll } from "./random.ts";

const sandbox = mkdtempSync(join(tmpdir(), "paved-invariant-blocks-"));
after(() => rmSync(sandbox, { recursive: true, force: true }));

describe("invariant: a managed-block marker means exactly what it says", () => {
  it("keeps every attribute value whole, including values that contain '='", () => {
    forAll(1000, (random) => Array.from({ length: 1 + random.int(3) }, (_, index) => [
      ["id", "sources", "confidence", "k"][index]!,
      Array.from({ length: 1 + random.int(4) }, () => random.pick(["a", "=", "b", ",", "1"])).join(""),
    ] as const), (pairs) => {
      const marker = `<!-- paved:begin generated ${pairs.map(([key, value]) => `${key}=${value}`).join(" ")} -->`;
      const parsed = parseManagedBlocks(`${marker}\n<!-- paved:end generated -->`);
      assert.deepEqual(parsed.problems, []);
      assert.deepEqual(parsed.blocks[0]!.attributes, Object.fromEntries(pairs));
    });
  });

  it("refuses a confidence it does not know, however it is written", () => {
    // Counterexample before the fix: `confidence=observed=bogus` read as "observed" and passed.
    const body = "<!-- paved:begin generated id=a sources=s confidence=observed=bogus -->\n<!-- paved:end generated -->";
    assert.deepEqual(assessProvenance({ provenance: { sources: [{ id: "s" }] } }, body), ['block on line 1 has unknown confidence "observed=bogus"']);
  });

  it("refuses a marker that states an attribute twice instead of keeping the last", () => {
    const body = "<!-- paved:begin generated id=a id=b sources=s -->\n<!-- paved:end generated -->";
    assert.deepEqual(parseManagedBlocks(body).problems, ["line 1: marker repeats an attribute"]);
  });
});

describe("invariant: the AGENTS.md block is maintained idempotently and owns only its own text", () => {
  const block = readFileSync(at("core", "templates", "AGENTS.md"), "utf8").trimEnd();
  const BEGIN = "<!-- paved:begin managed -->";
  const END = "<!-- paved:end managed -->";
  const coreRoot = at();

  it("converges after one write, keeps the text around an existing block, and reads as current", () => {
    let index = 0;
    forAll(300, (random) => {
      const text = () => Array.from({ length: random.int(4) }, () => random.pick(["# Notes", "keep me", "", "  ", "x\r", "<!-- other -->"])).join("\n");
      const before = text();
      const afterText = text();
      const existing = random.pick([undefined, "", `${before}`, `${before}\n${BEGIN}\nold\n${END}\n${afterText}`, `${before}${BEGIN}${END}${afterText}`]);
      return { existing, before, after: afterText };
    }, ({ existing, after: afterText }) => {
      const project = join(sandbox, `p${index++}`);
      rmSync(project, { recursive: true, force: true });
      mkdirSync(project);
      const path = join(project, "AGENTS.md");
      if (existing !== undefined) writeFileSync(path, existing);
      const first = ensureAgentsBlock(coreRoot, project);
      assert.notEqual(first.status, "invalid");
      const written = readFileSync(path, "utf8");
      assert.deepEqual(ensureAgentsBlock(coreRoot, project), { status: "unchanged" }, "a second write changed the file");
      assert.deepEqual(inspectAgentsBlock(coreRoot, project), { state: "current" });
      assert.equal(written.split(BEGIN).length - 1, 1, "not exactly one block");
      if (existing?.includes(BEGIN)) {
        // Only the block changes: the bytes before and after it are kept exactly.
        const start = existing.indexOf(BEGIN);
        assert.equal(written, `${existing.slice(0, start)}${block}${existing.slice(existing.indexOf(END, start) + END.length)}`);
        assert.ok(written.startsWith(existing.slice(0, start)) && written.endsWith(afterText));
      }
    });
  });
});
