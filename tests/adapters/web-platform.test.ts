import assert from "node:assert/strict";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { afterEach, describe, it } from "node:test";
import { loadYaml } from "../../cli/lib/documents.ts";
import { detectAdapters, loadAdapters, resolveAdapters } from "../../cli/lib/adapters.ts";
import { compatible } from "../../cli/lib/tools.ts";
import { discoverSources } from "../../cli/lib/generator-runtime.ts";
import { at, cleanupTemporaryDirectories, coreManifest, formatErrors, schemas, temporaryDirectory } from "../helpers.ts";

const root = at("adapters", "technology", "web-platform");
const adapters = loadAdapters(at());
afterEach(cleanupTemporaryDirectories);

function repository(files: Record<string, string>): string {
  const project = temporaryDirectory("paved-web-platform");
  for (const [path, content] of Object.entries(files)) {
    mkdirSync(dirname(join(project, path)), { recursive: true });
    writeFileSync(join(project, path), content);
  }
  return project;
}

function detection(project: string) {
  return detectAdapters(project, adapters, discoverSources(project)).find((item) => item.adapter.id === "technology/web-platform")!;
}

describe("web platform adapter contract", () => {
  it("is schema-valid, Core-compatible and ships every referenced file", () => {
    const adapter = loadYaml(join(root, "adapter.yaml")) as {
      requires: { core: string };
      provides: { knowledge: string[]; rules: string[] };
    };
    const result = schemas().validate(adapter);
    assert.ok(result.valid, formatErrors("adapter.yaml", result.errors));
    assert.ok(compatible(coreManifest().version, adapter.requires.core));
    for (const path of [...adapter.provides.knowledge, ...adapter.provides.rules]) {
      assert.ok(existsSync(join(root, path)), `${path} is missing`);
    }
  });

  it("namespaces its rules under adapter-web-platform and keeps them schema-valid", () => {
    const adapter = loadYaml(join(root, "adapter.yaml")) as { provides: { rules: string[] } };
    for (const path of adapter.provides.rules) {
      const rule = loadYaml(join(root, path)) as { id: string };
      const result = schemas().validate(rule);
      assert.ok(result.valid, formatErrors(path, result.errors));
      const [, category, file] = path.match(/^rules\/([a-z-]+)\/([a-z-]+)\.yaml$/)!;
      assert.equal(rule.id, `adapter-web-platform.${category}.${file}`);
    }
  });

  it("does not present the advisory legacy scan as verification", () => {
    const knowledge = readFileSync(join(root, "knowledge/working-with-the-web-platform.md"), "utf8");
    assert.match(knowledge, /legacy-scan <path> --json/);
    assert.match(knowledge, /Do not record a clean scan as verification/);
    assert.match(knowledge, /never bare `npx`/);
    const adapter = loadYaml(join(root, "adapter.yaml")) as { provides: Record<string, unknown> };
    assert.equal(adapter.provides.check_suggestions, undefined);
  });
});

describe("web platform adapter detection", () => {
  const positives: Record<string, Record<string, string>> = {
    "React app": { "package.json": '{ "dependencies": { "react": "19.0.0", "react-dom": "19.0.0" } }' },
    "Vue app": { "package.json": '{ "dependencies": { "vue": "3.5.0" } }' },
    "Angular app": { "package.json": '{ "dependencies": { "@angular/core": "20.0.0" } }' },
    "Vite project": { "package.json": '{ "devDependencies": { "vite": "7.0.0" } }' },
  };

  for (const [name, files] of Object.entries(positives)) {
    it(`selects the adapter for a ${name}`, () => {
      const project = repository(files);
      const found = detection(project);
      assert.equal(found.confidence, "strong");
      const resolved = resolveAdapters([found], [{ id: found.adapter.id, version: `^${found.adapter.version}` }], coreManifest().version);
      assert.deepEqual(resolved.diagnostics, []);
    });
  }

  it("does not select the adapter for backend or tooling-only repositories", () => {
    const project = repository({
      "package.json": '{ "dependencies": { "express": "5.0.0", "react-native": "0.80.0" }, "devDependencies": { "typescript": "5.9.0" } }',
      "README.md": "Serves an HTML API with <html> templates rendered elsewhere.\n",
      "templates/email.txt": "<html> is mentioned but this is not a page\n",
      "node_modules/pkg/index.html": "<!doctype html><html></html>",
    });
    assert.equal(detection(project).confidence, "unknown");
  });
});
