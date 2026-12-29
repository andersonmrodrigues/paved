import { join, posix, relative, sep } from "node:path";
import { assessEvidence, loadEvidenceRegistry } from "./evidence.js";
import { files, readValidated } from "./gardener.js";
const RAN = new Set(["passed", "failed", "error", "inconclusive"]);
const median = (sorted) => {
    const middle = Math.floor(sorted.length / 2);
    return sorted.length % 2 === 1 ? sorted[middle] : Math.round((sorted[middle - 1] + sorted[middle]) / 2);
};
/**
 * How long each configured Check took, from Evidence already on disk, the most total time
 * first. Only times the Paved runner or CI recorded count: an agent's own are not measured.
 */
export function collectCheckTimings(projectRoot, coreRoot) {
    const registry = loadEvidenceRegistry(join(coreRoot, "core/verification/registry.yaml"));
    const skipped = [];
    const executions = new Map();
    for (const path of [
        ...files(join(projectRoot, ".paved/generated/evidence"), ".yaml"),
        ...files(join(projectRoot, ".paved/verification/evidence"), ".yaml"),
    ]) {
        const record = readValidated(path, coreRoot).value;
        const problems = assessEvidence(record, registry);
        if (problems.length > 0) {
            skipped.push({ record: relative(projectRoot, path).split(sep).join(posix.sep), problems });
            continue;
        }
        for (const check of record.checks) {
            const { recorded_by, started_at, finished_at } = check.execution;
            if (recorded_by === "agent" || finished_at === undefined || !RAN.has(check.status))
                continue;
            const ms = Date.parse(finished_at) - Date.parse(started_at);
            if (!Number.isFinite(ms) || ms < 0)
                continue;
            // A workflow record repeats the checks of the verification record it was built from.
            executions.set(`${check.check}\u0000${started_at}\u0000${finished_at}`, { check, ms });
        }
    }
    const groups = new Map();
    for (const execution of executions.values())
        groups.set(execution.check.check, [...(groups.get(execution.check.check) ?? []), execution]);
    const timings = [...groups].map(([check, entries]) => {
        const durations = entries.map(({ ms }) => ms).sort((a, b) => a - b);
        const latest = entries.reduce((a, b) => Date.parse(b.check.execution.started_at) > Date.parse(a.check.execution.started_at) ? b : a);
        return {
            check, tool: latest.check.tool.id, runs: entries.length,
            failures: entries.filter(({ check: { status } }) => status === "failed" || status === "error").length,
            median_ms: median(durations), max_ms: durations.at(-1), total_ms: durations.reduce((sum, ms) => sum + ms, 0),
            last_run: latest.check.execution.started_at,
        };
    });
    return { timings: timings.sort((a, b) => b.total_ms - a.total_ms || a.check.localeCompare(b.check)), skipped };
}
