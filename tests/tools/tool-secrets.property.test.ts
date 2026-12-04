// Property-based regression tests for bugs fixed in Tool secret handling.
// Each property names the commit whose fix it guards; see tests/PROPERTY-REGRESSIONS.md.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import fc from "fast-check";
import type { ToolInvocation } from "../../cli/lib/tools.ts";
// A namespace import keeps each property runnable against revisions that predate one of these exports.
import * as tools from "../../cli/lib/tools.ts";

const sensitiveWord = fc.constantFrom(
  "secret", "secrets", "token", "tokens", "password", "passwords", "passwd", "credential", "credentials",
  "authorization", "private_key", "private-key", "privatekey", "api_key", "api-key", "apikey",
);
const plainWord = fc.constantFrom("github", "aws", "db", "client", "access", "refresh", "user", "x");
const separator = fc.constantFrom("_", "-");
const casing = fc.constantFrom((text: string) => text, (text: string) => text.toUpperCase(), (text: string) => text[0]!.toUpperCase() + text.slice(1));

/** A key whose `_`/`-` separated segments contain a sensitive word, e.g. GITHUB_TOKEN or db-password-file. */
const sensitiveKey = fc.tuple(fc.option(plainWord, { nil: undefined }), sensitiveWord, fc.option(plainWord, { nil: undefined }), separator, casing)
  .map(([before, word, afterWord, sep, cased]) => cased([before, word, afterWord].filter(Boolean).join(sep)));
/** Values carry a marker that cannot occur in a key or in the redaction text. */
const secretValue = fc.stringMatching(/^[A-Za-z0-9]{6,16}$/).map((text) => `Zq9${text}`);

describe("sanitizeToolOutput", () => {
  // aa8b1e49: keys were matched with \b word boundaries, so prefixed names such as
  // GITHUB_TOKEN or db_password (where `_` is a word character) leaked their values.
  it("redacts the value of every key with a sensitive segment, in every supported shape", () => {
    const shape = fc.constantFrom(
      (key: string, value: string) => `${key}=${value}`,
      (key: string, value: string) => `${key} = "${value}"`,
      (key: string, value: string) => `${key}: ${value}`,
      (key: string, value: string) => `{"${key}": "${value}"}`,
      (key: string, value: string) => `'${key}': '${value}'`,
      (key: string, value: string) => `export ${key}=${value} && run`,
    );
    fc.assert(fc.property(sensitiveKey, secretValue, shape, fc.constantFrom("", "log line ", "[info] "), (key, value, render, prefix) => {
      const text = `${prefix}${render(key, value)}\n`;
      const output = tools.sanitizeToolOutput(text);
      assert.equal(typeof output, "string");
      assert.ok(!(output as string).includes(value), `${JSON.stringify(text)} -> ${JSON.stringify(output)}`);
      const object = tools.sanitizeToolOutput({ nested: { [key]: value } }) as { nested: Record<string, unknown> };
      assert.equal(object.nested[key], "[REDACTED]");
    }), { numRuns: 500 });
  });

  it("leaves keys without a sensitive segment intact", () => {
    // Words that only *contain* a sensitive word are not secrets (tokenizer, passwordless, secretary).
    const benign = fc.constantFrom("tokenizer", "passwordless", "secretary", "author", "keyboard", "api", "private", "name", "count");
    const key = fc.tuple(benign, fc.option(plainWord, { nil: undefined }), separator).map(([word, extra, sep]) => [word, extra].filter(Boolean).join(sep));
    fc.assert(fc.property(key, secretValue, (name, value) => {
      const object = tools.sanitizeToolOutput({ [name]: value }) as Record<string, unknown>;
      assert.equal(object[name], value, `${name} was over-redacted`);
    }), { numRuns: 200 });
  });
});

describe("publicToolInvocation", () => {
  // 3faf7144: Tool approval requests spread the raw contract, implementation and inputs, so
  // sensitive input values, sensitive defaults and opaque argv literals reached the request
  // (and the approval id hash, a guessing oracle over them).
  const inputSpec = fc.record({
    sensitive: fc.boolean(),
    type: fc.constantFrom("string", "integer", "boolean"),
    hasDefault: fc.boolean(),
    supplied: fc.boolean(),
  });

  it("never exposes a sensitive input value, sensitive default or implementation argument", () => {
    fc.assert(fc.property(fc.array(inputSpec, { minLength: 1, maxLength: 6 }), fc.integer({ min: 100000, max: 999999 }), (specs, seed) => {
      const hidden: string[] = [];
      const secret = (index: number, kind: string) => {
        const value = `Zq9${kind}${seed}x${index}`;
        hidden.push(value);
        return value;
      };
      const inputs = specs.map((spec, index) => ({
        name: `input-${index}`, description: "An input", type: "string", required: false,
        ...(spec.sensitive ? { sensitive: true } : {}),
        ...(spec.hasDefault ? { default: spec.sensitive ? secret(index, "default") : `visible-default-${index}` } : {}),
      }));
      const supplied = Object.fromEntries(specs.flatMap((spec, index) => spec.supplied
        ? [[`input-${index}`, spec.sensitive ? secret(index, "input") : `visible-${index}`]] : []));
      const argument = secret(99, "argv");
      const invocation = {
        tool: {
          id: "core.testing.run", version: "0.1.0", capability: "testing", safety: "read-only", permissions: [], environments: ["local"],
          side_effects: [], preconditions: [], idempotency: "idempotent", timeout_seconds: 30, retry: { max_attempts: 1, backoff_seconds: 0 },
          availability: "available", confirmation: "none", inputs, description: `Mentions ${argument} in prose`,
        },
        implementation: {
          id: "core.testing.impl", version: "0.1.0", source: "core", contract: "^0.1.0", environments: ["local"], availability: "available",
          invocation: { type: "command", executable: "node", arguments: ["-e", argument], working_directory: ".", timeout_seconds: 30 },
        },
        inputs: supplied,
      } as unknown as ToolInvocation;
      const serialized = JSON.stringify(tools.publicToolInvocation(invocation));
      for (const value of hidden) assert.ok(!serialized.includes(value), `${value} leaked into ${serialized}`);
      // Visible inputs are still shown so the approval covers them.
      for (const [name, value] of Object.entries(supplied)) {
        if (!hidden.includes(value as string)) assert.ok(serialized.includes(value as string), `${name} hidden unnecessarily`);
      }
    }), { numRuns: 300 });
  });
});
