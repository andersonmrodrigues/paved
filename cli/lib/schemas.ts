import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parse } from "yaml";
import { Ajv2020, type ErrorObject, type ValidateFunction } from "ajv/dist/2020.js";
import { loadYaml } from "./documents.ts";

export interface ValidationResult {
  valid: boolean;
  errors: string[];
}

export interface SchemaRegistry {
  /** Check the document's `apiVersion`, then validate it against the schema registered for its `kind`. */
  validate(document: unknown): ValidationResult;
  validateAs(schemaId: string, document: unknown): ValidationResult;
  schemaIds(): string[];
}

type SchemaObject = { $id: string } & Record<string, unknown>;

export function loadSchemas(schemasDir: string): SchemaObject[] {
  return readdirSync(schemasDir)
    .filter((file) => file.endsWith(".schema.yaml"))
    .sort()
    .map((file) => {
      const schema = loadYaml(join(schemasDir, file));
      if (schema === null || typeof schema !== "object" || typeof (schema as { $id?: unknown }).$id !== "string") {
        throw new Error(`${file}: schema must be a mapping with a string $id`);
      }
      return schema as SchemaObject;
    });
}

// Maps a document `kind` to the schema that validates it. Kept explicit so that adding
// a kind is a deliberate change reviewed alongside its schema.
const KIND_TO_SCHEMA: Readonly<Record<string, string>> = {
  Core: "urn:paved:schema:manifest:v1",
  Project: "urn:paved:schema:manifest:v1",
  Lock: "urn:paved:schema:lock:v1",
  Adapter: "urn:paved:schema:adapter:v1",
  CapabilityRegistry: "urn:paved:schema:capability-registry:v1",
  Rule: "urn:paved:schema:rule:v1",
  Skill: "urn:paved:schema:skill:v1",
  Workflow: "urn:paved:schema:workflow:v1",
  WorkflowFragment: "urn:paved:schema:workflow-fragment:v1",
  WorkflowRun: "urn:paved:schema:workflow-run:v1",
  DelegationPlan: "urn:paved:schema:delegation-plan:v1",
  DelegationResult: "urn:paved:schema:delegation-result:v1",
  HarnessCase: "urn:paved:schema:harness-case:v1",
  HarnessEvaluation: "urn:paved:schema:harness-evaluation:v1",
  Check: "urn:paved:schema:check:v1",
  Decision: "urn:paved:schema:decision:v1",
  Tool: "urn:paved:schema:tool:v1",
  ToolImplementation: "urn:paved:schema:tool-implementation:v1",
  Evidence: "urn:paved:schema:evidence:v1",
  VerificationProfile: "urn:paved:schema:verification:v1",
  Feature: "urn:paved:schema:feature:v1",
  ContextDocument: "urn:paved:schema:project-context:v1",
  Overrides: "urn:paved:schema:override:v1",
  Generator: "urn:paved:schema:generator:v1",
  GeneratedArtifact: "urn:paved:schema:generated-artifact:v1",
  GardenerObservation: "urn:paved:schema:gardener-observation:v1",
  GardenerProposal: "urn:paved:schema:gardener-proposal:v1",
  GardenerReviews: "urn:paved:schema:gardener-review:v1",
  CoreImprovementCandidate: "urn:paved:schema:core-improvement-candidate:v1",
  AgentIntegration: "urn:paved:schema:agent-integration:v1",
  PreviewReview: "urn:paved:schema:preview-review:v1",
  ChangeReview: "urn:paved:schema:change-review:v1",
  ChangeReviewBundle: "urn:paved:schema:change-review-bundle:v1",
  DeliveryApproval: "urn:paved:schema:delivery-approval:v1",
  ReviewPolicy: "urn:paved:schema:review-policy:v1",
  ModelPolicy: "urn:paved:schema:model-policy:v1",
  PerformanceMeasurement: "urn:paved:schema:performance-measurement:v1",
  AutoUpdateConfig: "urn:paved:schema:auto-update-config:v1",
  AutoUpdateState: "urn:paved:schema:auto-update-state:v1",
  VerificationGuide: "urn:paved:schema:verification-guide:v1",
};

export function schemaIdForKind(kind: string): string | undefined {
  return KIND_TO_SCHEMA[kind];
}

const API_VERSION = /^paved\/v(\d+)$/;

/**
 * Compatibility of a document's `apiVersion` with the versions this Core reads. Checked
 * before schema validation so that a version problem is reported as such, not as a
 * list of unrelated field errors.
 */
export function checkApiVersion(apiVersion: unknown, supported: readonly string[]): string | undefined {
  if (apiVersion === undefined) {
    return "document has no `apiVersion`; every Paved document declares one";
  }
  const match = typeof apiVersion === "string" ? API_VERSION.exec(apiVersion) : null;
  if (!match) {
    return `apiVersion ${JSON.stringify(apiVersion)} is not a Paved API version (expected paved/v<N>)`;
  }
  if (supported.includes(apiVersion as string)) {
    return undefined;
  }
  const version = Number(match[1]);
  const known = supported.map((v) => Number(API_VERSION.exec(v)?.[1])).filter((n) => !Number.isNaN(n));
  if (known.length > 0 && version > Math.max(...known)) {
    return `apiVersion ${apiVersion} is newer than this Core supports (${supported.join(", ")}); update Paved`;
  }
  if (known.length > 0 && version < Math.min(...known)) {
    return `apiVersion ${apiVersion} is older than this Core supports (${supported.join(", ")}); migrate the document`;
  }
  return `apiVersion ${apiVersion} is not supported by this Core (${supported.join(", ")})`;
}

// Building a registry used to parse every schema file and meta-validate each one, which cost
// far more than the validation it was built for; most commands also built one many times
// (once per decision, gate or record). Now a registry is reused within the process while the
// schema files are byte-for-byte unchanged, so an edited schema still takes effect on the next
// call, and a registry only parses the schemas a validation reaches through `$ref`.
const registryCache = new Map<string, { fingerprint: string; registry: SchemaRegistry }>();

// strictRequired is off because conditional `required` in if/then branches is idiomatic
// JSON Schema; every other strict check stays on.
export const AJV_OPTIONS = { strict: true, strictRequired: false, allErrors: true, allowUnionTypes: true } as const;

export interface SchemaSources {
  fingerprint: string;
  /** File name to raw text, in sorted order. */
  files: Map<string, string>;
}

export function readSchemaSources(schemasDir: string): SchemaSources {
  const hash = createHash("sha256").update(JSON.stringify(AJV_OPTIONS)).update("\0");
  const files = new Map<string, string>();
  for (const file of readdirSync(schemasDir).filter((name) => name.endsWith(".schema.yaml")).sort()) {
    const text = readFileSync(join(schemasDir, file), "utf8");
    files.set(file, text);
    hash.update(file).update("\0").update(text).update("\0");
  }
  return { fingerprint: hash.digest("hex"), files };
}

export function createRegistry(schemasDir: string, supportedApiVersions: readonly string[]): SchemaRegistry {
  const key = `${resolve(schemasDir)}\0${supportedApiVersions.join("\0")}`;
  const sources = readSchemaSources(schemasDir);
  const cached = registryCache.get(key);
  if (cached?.fingerprint === sources.fingerprint) {
    return cached.registry;
  }
  const registry = buildRegistry(sources, [...supportedApiVersions]);
  registryCache.set(key, { fingerprint: sources.fingerprint, registry });
  return registry;
}

const CONVENTIONAL_ID = /^urn:paved:schema:([a-z0-9]+(?:-[a-z0-9]+)*):v\d+$/;

export function parseSchema(file: string, text: string): SchemaObject {
  const schema: unknown = parse(text);
  if (schema === null || typeof schema !== "object" || typeof (schema as { $id?: unknown }).$id !== "string") {
    throw new Error(`${file}: schema must be a mapping with a string $id`);
  }
  return schema as SchemaObject;
}

function externalRefs(value: unknown, into: Set<string>): Set<string> {
  if (Array.isArray(value)) {
    for (const item of value) externalRefs(item, into);
  } else if (value !== null && typeof value === "object") {
    for (const [key, item] of Object.entries(value)) {
      if (key === "$ref" && typeof item === "string" && item.startsWith("urn:")) into.add(item.split("#")[0]!);
      else externalRefs(item, into);
    }
  }
  return into;
}

// The build compiles each schema into a standalone validator module next to this one (see
// schema-precompile.ts), stamped with the fingerprint of the schemas it was compiled from. A
// registry whose schemas have exactly that fingerprint loads the module it needs and compiles
// nothing; any other schemas (an edited checkout, a different Core, running from source)
// compile as before. One module per schema keeps each file small and loads only what is used.
export const PRECOMPILED_DIR = "schema-validators";
const precompiledModules = new Map<string, { id?: unknown; fingerprint?: unknown; validate?: unknown } | null>();

function precompiledValidator(id: string, fingerprint: string): ValidateFunction | undefined {
  const name = CONVENTIONAL_ID.exec(id)?.[1];
  if (!name) return undefined;
  let module = precompiledModules.get(name);
  if (module === undefined) {
    module = null;
    const file = fileURLToPath(new URL(`./${PRECOMPILED_DIR}/${name}.cjs`, import.meta.url));
    if (existsSync(file)) {
      try {
        module = createRequire(import.meta.url)(file) as { id?: unknown; fingerprint?: unknown; validate?: unknown };
      } catch {
        // An unreadable build output only costs the speedup.
      }
    }
    precompiledModules.set(name, module);
  }
  return module?.id === id && module.fingerprint === fingerprint && typeof module.validate === "function"
    ? module.validate as ValidateFunction
    : undefined;
}

function buildRegistry(sources: SchemaSources, supportedApiVersions: readonly string[]): SchemaRegistry {
  const ajv = new Ajv2020({ ...AJV_OPTIONS });
  const added = new Set<string>();
  let everything: SchemaObject[] | undefined;
  const add = (schema: SchemaObject) => {
    if (added.has(schema.$id)) return;
    ajv.addSchema(schema);
    added.add(schema.$id);
  };
  const loadAll = (): SchemaObject[] => {
    if (!everything) {
      everything = [...sources.files].map(([file, text]) => parseSchema(file, text));
      for (const schema of everything) add(schema);
    }
    return everything;
  };
  // Schema `urn:paved:schema:<name>:v<N>` lives in `<name>.schema.yaml`. Follow that convention
  // from the requested schema through its references; anything off-convention loads every file.
  const ensure = (id: string) => {
    if (everything || added.has(id)) return;
    const pending = [id];
    while (pending.length > 0) {
      const next = pending.pop()!;
      if (added.has(next)) continue;
      const file = `${CONVENTIONAL_ID.exec(next)?.[1]}.schema.yaml`;
      const text = sources.files.get(file);
      const schema = text === undefined ? undefined : parseSchema(file, text);
      if (!schema || schema.$id !== next) {
        loadAll();
        return;
      }
      add(schema);
      for (const ref of externalRefs(schema, new Set())) if (!added.has(ref)) pending.push(ref);
    }
  };
  const compiled = new Map<string, ValidateFunction>();
  const validatorFor = (id: string): ValidateFunction => {
    let fn = compiled.get(id);
    if (!fn) {
      const prebuilt = precompiledValidator(id, sources.fingerprint);
      if (prebuilt) {
        compiled.set(id, prebuilt);
        return prebuilt;
      }
      ensure(id);
      fn = ajv.getSchema(id);
      if (!fn) {
        throw new Error(`Unknown schema ${id}`);
      }
      compiled.set(id, fn);
    }
    return fn;
  };

  const run = (id: string, document: unknown): ValidationResult => {
    const fn = validatorFor(id);
    const valid = fn(document) === true;
    return { valid, errors: valid ? [] : formatErrors(fn.errors ?? []) };
  };

  return {
    validateAs: run,
    validate(document) {
      const fields: { apiVersion?: unknown; kind?: unknown } =
        document !== null && typeof document === "object" ? document : {};
      const versionProblem = checkApiVersion(fields.apiVersion, supportedApiVersions);
      if (versionProblem) {
        return { valid: false, errors: [versionProblem] };
      }
      const kind = fields.kind;
      if (typeof kind !== "string") {
        return { valid: false, errors: ["document has no string `kind`"] };
      }
      const id = schemaIdForKind(kind);
      if (!id) {
        return { valid: false, errors: [`unknown kind "${kind}"`] };
      }
      return run(id, document);
    },
    schemaIds: () => loadAll().map((schema) => schema.$id),
  };
}

function formatErrors(errors: ErrorObject[]): string[] {
  return errors.map((error) => `${error.instancePath || "/"} ${error.message ?? "is invalid"}`);
}
