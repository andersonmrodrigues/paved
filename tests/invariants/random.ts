// A small seeded generator for property tests. Every property test runs a fixed number of
// cases from a fixed seed, so a failure reproduces exactly; set PAVED_PROPERTY_SEED to
// explore other cases. Failure messages name the seed and the case.

export const SEED = Number(process.env.PAVED_PROPERTY_SEED ?? 20261204);

export interface Random {
  /** Uniform integer in [0, n). */
  int(n: number): number;
  pick<T>(items: readonly T[]): T;
  bool(probability?: number): boolean;
  subset<T>(items: readonly T[], probability?: number): T[];
  shuffle<T>(items: readonly T[]): T[];
}

/** mulberry32: tiny, fast and good enough to drive test-case generation. */
export function random(seed: number = SEED): Random {
  let state = seed >>> 0;
  const next = (): number => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const self: Random = {
    int: (n) => Math.floor(next() * n),
    pick: (items) => items[self.int(items.length)]!,
    bool: (probability = 0.5) => next() < probability,
    subset: (items, probability = 0.5) => items.filter(() => self.bool(probability)),
    shuffle: (items) => {
      const copy = [...items];
      for (let i = copy.length - 1; i > 0; i -= 1) {
        const j = self.int(i + 1);
        [copy[i], copy[j]] = [copy[j]!, copy[i]!];
      }
      return copy;
    },
  };
  return self;
}

/** Runs `property` on `cases` generated inputs; a failure names the seed and the case. */
export function forAll<T>(cases: number, generate: (random: Random, index: number) => T, property: (value: T) => void): void {
  const rng = random(SEED);
  for (let index = 0; index < cases; index += 1) {
    const value = generate(rng, index);
    try {
      property(value);
    } catch (error) {
      const shown = (() => { try { return JSON.stringify(value); } catch { return String(value); } })();
      throw new Error(`Property failed (PAVED_PROPERTY_SEED=${SEED}, case ${index}): ${shown}\n${error instanceof Error ? error.message : String(error)}`);
    }
  }
}
