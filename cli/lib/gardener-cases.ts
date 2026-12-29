import { execFileSync } from "node:child_process";
import { join, posix, relative, sep } from "node:path";
import { analyzeGardener, files, id, type GardenerObservation, type GardenerProposal, type SkippedEvidence } from "./gardener.ts";
import { loadYaml } from "./documents.ts";
import { resolveSafePath } from "./safe-path.ts";
import { createRegistry } from "./schemas.ts";
import type { Run } from "./workflow-runs.ts";

export interface HarnessCase {
  apiVersion: "paved/v1"; kind: "HarnessCase"; id: string; proposal: string; problem: string;
  repository_revision: string; workflow: string;
  inputs: { id: string; value: string; source: "human" | "ticket" | "repository" }[];
  expectation: { type: "check" | "rule" | "verification"; ref: string };
  recorded_failure: { run: string; record: string; item: string };
}
export interface NotReplayable { proposal: string; problem: string; reason: string }
export interface HarnessCaseResult { cases: HarnessCase[]; not_replayable: NotReplayable[]; skipped: SkippedEvidence[] }

type Attempt = { harnessCase: HarnessCase } | { reason: string };

/** What must hold for the recorded mistake not to have happened, when the records say it. */
function expectationOf(observation: GardenerObservation): HarnessCase["expectation"] | undefined {
  switch (observation.category) {
    case "verification-failure": return { type: "check", ref: observation.subject };
    case "rule-violation": return { type: "rule", ref: observation.subject };
    case "missing-verification": return { type: "verification", ref: observation.subject };
    case "correction": return observation.pattern.startsWith("correction:rule:") ? { type: "rule", ref: observation.subject } : undefined;
    default: return undefined;
  }
}

function resolveCommit(sourceRoot: string, revision: string): string | undefined {
  if (!/^[a-f0-9]{7,64}$/.test(revision)) return undefined;
  try {
    return execFileSync("git", ["-C", sourceRoot, "rev-parse", "--verify", "--quiet", `${revision}^{commit}`],
      { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
  } catch { return undefined; }
}

/** Workflow runs by their own path and by every evidence record they produced. */
function runsByRecord(projectRoot: string, coreRoot: string): Map<string, Run> {
  const registry = createRegistry(join(coreRoot, "schemas"), ["paved/v1"]);
  const runs = new Map<string, Run>();
  for (const path of files(join(projectRoot, ".paved/generated/runs"), ".yaml")) {
    let run: Run;
    // An invalid run is already named by the Gardener analysis.
    try { run = loadYaml(path) as Run; } catch { continue; }
    if (!registry.validate(run).valid || run.workflow === undefined) continue;
    runs.set(relative(projectRoot, path).split(sep).join(posix.sep), run);
    for (const ref of [run.evidence, ...(run.events ?? []).map((event) => event.ref)]) {
      if (ref?.startsWith(".paved/") && ref.endsWith(".yaml")) runs.set(ref, run);
    }
  }
  return runs;
}

function preExisting(projectRoot: string, record: string, item: string): boolean {
  const evidence = loadYaml(resolveSafePath(projectRoot, record)) as { checks?: { id: string; pre_existing?: boolean }[] };
  return evidence.checks?.some((check) => check.id === item && check.pre_existing === true) ?? false;
}

/**
 * Turns recurring recorded mistakes into cases an agent can be given again: the request and
 * the commit it started from, and the check or rule that must hold this time. Read-only.
 */
export function collectHarnessCases(input: { projectRoot: string; sourceRoot: string; coreRoot: string }): HarnessCaseResult {
  const { observations, proposals, skipped } = analyzeGardener(input);
  const byId = new Map(observations.map((observation) => [observation.id, observation]));
  const runs = runsByRecord(input.projectRoot, input.coreRoot);

  const attempt = (proposal: GardenerProposal, expectation: HarnessCase["expectation"], { record, item }: GardenerProposal["evidence"][number]): Attempt => {
    const run = runs.get(record);
    if (run === undefined) return { reason: "No workflow run records the request behind this evidence." };
    if (run.inputs.length === 0) return { reason: `Run ${run.id} records no request.` };
    if (expectation.type === "check" && preExisting(input.projectRoot, record, item)) return { reason: "The check already failed before the change, so the agent did not cause it." };
    const revision = resolveCommit(input.sourceRoot, run.revision);
    if (revision === undefined) return { reason: `The commit run ${run.id} started from is not in this repository.` };
    return { harnessCase: {
      apiVersion: "paved/v1", kind: "HarnessCase", id: id("case", `${proposal.id}\u0000${run.id}`),
      proposal: proposal.id, problem: proposal.problem, repository_revision: revision, workflow: run.workflow!.id,
      inputs: run.inputs.map(({ id: name, value, source }) => ({ id: name, value, source })),
      expectation, recorded_failure: { run: run.id, record, item },
    } };
  };

  const cases: HarnessCase[] = [];
  const notReplayable: NotReplayable[] = [];
  for (const proposal of proposals) {
    if (proposal.status === "REJECTED" || proposal.status === "SUPERSEDED") continue;
    const refuse = (reason: string) => notReplayable.push({ proposal: proposal.id, problem: proposal.problem, reason });
    const expectation = expectationOf(byId.get(proposal.observation)!);
    if (expectation === undefined) { refuse("The records do not say which check or rule the work should have met; a person must name it first."); continue; }
    let reason = "";
    let found: HarnessCase | undefined;
    // Evidence is ordered oldest first; the newest replayable incident is closest to today's code.
    for (const incident of proposal.evidence.toReversed()) {
      const result = attempt(proposal, expectation, incident);
      if ("harnessCase" in result) { found = result.harnessCase; break; }
      reason ||= result.reason;
    }
    if (found) cases.push(found); else refuse(reason);
  }
  return { cases, not_replayable: notReplayable, skipped };
}
