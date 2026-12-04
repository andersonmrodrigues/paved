import { existsSync, readFileSync, realpathSync } from "node:fs";
import { join } from "node:path";

export interface RuntimeLock {
  readonly package: "paved-core";
  readonly version: string;
  readonly integrity: string;
  readonly content_sha256: string;
}

function readSelection(projectRoot: string): { runtime: RuntimeLock; directory: unknown } | undefined {
  const path = join(projectRoot, ".paved/runtime/selection.json");
  if (!existsSync(path)) return undefined;
  const raw = JSON.parse(readFileSync(path, "utf8")) as Record<string, unknown>;
  if (raw.package !== "paved-core"
    || typeof raw.version !== "string" || !/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/.test(raw.version)
    || typeof raw.integrity !== "string" || !/^sha512-[A-Za-z0-9+/]+={0,2}$/.test(raw.integrity)
    || typeof raw.content_sha256 !== "string" || !/^[a-f0-9]{64}$/.test(raw.content_sha256)) {
    throw new Error("Invalid .paved/runtime/selection.json; restore a verified runtime selection.");
  }
  return {
    runtime: { package: "paved-core", version: raw.version, integrity: raw.integrity, content_sha256: raw.content_sha256 },
    directory: raw.directory,
  };
}

/** The launcher validates the full installation; the Core records its immutable selection. */
export function readRuntimeSelection(projectRoot: string): RuntimeLock | undefined {
  return readSelection(projectRoot)?.runtime;
}

/**
 * The selection the launcher verified and activated, when this Core is executing from it.
 * Only then may an update move the lock to a runtime that differs from the pinned one.
 */
export function readActiveRuntimeSelection(projectRoot: string, coreRoot: string): RuntimeLock | undefined {
  const selection = readSelection(projectRoot);
  if (selection === undefined || typeof selection.directory !== "string" || !/^[a-zA-Z0-9.-]+$/.test(selection.directory)) return undefined;
  const installed = join(projectRoot, ".paved/runtime/versions", selection.directory, "node_modules", "paved-core");
  try {
    return realpathSync(installed) === realpathSync(coreRoot) ? selection.runtime : undefined;
  } catch {
    return undefined;
  }
}

const SEMVER = /^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?$/;

export function isCoreVersion(value: string): boolean {
  return SEMVER.test(value);
}

/**
 * SemVer 2.0.0 precedence (section 11), the same order as the launcher's: numeric parts
 * first, a prerelease sorts before its release, and prerelease identifiers compare one by
 * one, numeric ones numerically and below alphanumeric ones, a shorter prefix first.
 * Callers validate both versions with isCoreVersion first.
 */
export function compareCoreVersions(a: string, b: string): number {
  const left = SEMVER.exec(a);
  const right = SEMVER.exec(b);
  if (left === null || right === null) throw new Error(`Not a Core version: ${left === null ? a : b}.`);
  for (let index = 1; index <= 3; index += 1) {
    const difference = compareNumeric(left[index]!, right[index]!);
    if (difference !== 0) return difference;
  }
  const [leftPre, rightPre] = [left[4], right[4]];
  if (leftPre === rightPre) return 0;
  if (leftPre === undefined) return 1;
  if (rightPre === undefined) return -1;
  const [leftIds, rightIds] = [leftPre.split("."), rightPre.split(".")];
  for (let index = 0; index < Math.min(leftIds.length, rightIds.length); index += 1) {
    const [x, y] = [leftIds[index]!, rightIds[index]!];
    const [xNumeric, yNumeric] = [/^\d+$/.test(x), /^\d+$/.test(y)];
    const difference = xNumeric && yNumeric ? compareNumeric(x, y)
      : xNumeric ? -1 : yNumeric ? 1 : x < y ? -1 : x > y ? 1 : 0;
    if (difference !== 0) return difference;
  }
  return Math.sign(leftIds.length - rightIds.length);
}

/** Exact order of unsigned decimal strings of any length (Number() loses precision past 2^53). */
function compareNumeric(a: string, b: string): number {
  const [x, y] = [a.replace(/^0+(?=\d)/, ""), b.replace(/^0+(?=\d)/, "")];
  return x.length !== y.length ? Math.sign(x.length - y.length) : x < y ? -1 : x > y ? 1 : 0;
}
