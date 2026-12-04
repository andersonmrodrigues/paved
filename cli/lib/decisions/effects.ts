import type { AnswerChannel, DecisionReversibility, DecisionRisk, EffectClass } from "./record.ts";

export type { EffectClass };

export interface EffectTier {
  readonly risk: DecisionRisk;
  readonly reversibility: DecisionReversibility;
  readonly channel: AnswerChannel;
}

/**
 * The answer channel is derived from the apply handler's registered effect class, never
 * from a field the caller supplies (spec 6.1). An agent that chooses a handler also
 * chooses its channel, and cannot select a weaker one.
 */
const effectTiersTable: Record<EffectClass, EffectTier> = {
  "record-only": { risk: "low", reversibility: "reversible", channel: "relayed" },
  "config-additive": { risk: "low", reversibility: "reversible", channel: "relayed" },
  "config-mutating": { risk: "medium", reversibility: "recoverable", channel: "relayed" },
  "lock-transaction": { risk: "medium", reversibility: "recoverable", channel: "relayed" },
  // Rewrites only Paved-generated context under .paved/. Generators keep human edits as
  // proposals and can rebuild their output from the repository at any time, so this is
  // recoverable; changes to the user's own files stay repository-mutating.
  "context-regenerating": { risk: "medium", reversibility: "recoverable", channel: "relayed" },
  "repository-mutating": { risk: "high", reversibility: "irreversible", channel: "human-authored" },
  destructive: { risk: "high", reversibility: "irreversible", channel: "human-authored" },
};

// Freeze each tier object to prevent runtime mutations
for (const tier of Object.values(effectTiersTable)) Object.freeze(tier);
Object.freeze(effectTiersTable);

export const EFFECT_TIERS: Readonly<Record<EffectClass, EffectTier>> = effectTiersTable;

/** Effect classes an agent-raised decision may reference. */
export const AGENT_ASSIGNABLE_EFFECTS: ReadonlySet<EffectClass> = new Set<EffectClass>([
  "record-only",
]);

export function tierFor(effect: EffectClass, options: { planApproval?: boolean } = {}): EffectTier {
  // Own keys only: an inherited name such as "valueOf" or "constructor" is not an effect class.
  if (typeof effect !== "string" || !Object.hasOwn(EFFECT_TIERS, effect)) throw new Error(`Unknown effect class: ${effect}`);
  const tier = EFFECT_TIERS[effect];
  return { ...tier, ...(options.planApproval === true ? { channel: "human-authored" as const } : {}) };
}
