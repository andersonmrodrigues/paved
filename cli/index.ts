#!/usr/bin/env node
import { enableCompileCache } from "node:module";
import { fileURLToPath } from "node:url";

// Node's on-disk code cache spares each short-lived invocation (agent hooks run one per turn)
// most of the cost of compiling the CLI's modules again. It must start before they load, so
// everything else is imported dynamically below. Failure to cache is harmless.
try {
  enableCompileCache?.();
} catch {
  // Caching is an optimization only.
}

const { renderHuman, renderJson } = await import("./output.ts");
const { createDiagnostic, createResult, exitCode } = await import("./result.ts");
const { dispatchCli } = await import("./runtime.ts");
const { withPavedCommand } = await import("./lib/paved-command.ts");
type CommandResult = import("./result.ts").CommandResult;

function outputMode(argv: readonly string[]): "json" | "human" {
  return argv.includes("--json") ? "json" : "human";
}

function internalResult(error: unknown): CommandResult {
  return createResult({
    command: "cli",
    status: "failed",
    diagnostics: [
      createDiagnostic({
        severity: "error",
        category: "internal",
        code: "PAVED_CLI_UNHANDLED",
        component: "cli.index",
        message: error instanceof Error ? error.message : "Unhandled CLI failure.",
      }),
    ],
  });
}

const argv = process.argv.slice(2);
const dispatched = await dispatchCli({
  argv,
  cwd: process.cwd(),
  executablePath: fileURLToPath(import.meta.url),
  // The plugin launcher names the Core it carries, which may be newer than the pinned one.
  ...(process.env.PAVED_LAUNCHER_CORE_VERSION ? { launcherCoreVersion: process.env.PAVED_LAUNCHER_CORE_VERSION } : {}),
}).catch((error: unknown) => internalResult(error));
const result = withPavedCommand(dispatched, process.env.PAVED_COMMAND);

const selectedOutput = outputMode(argv) === "json" ? renderJson(result) : renderHuman(result);
process.stdout.write(selectedOutput.endsWith("\n") ? selectedOutput : `${selectedOutput}\n`);
process.exitCode = exitCode(result);
