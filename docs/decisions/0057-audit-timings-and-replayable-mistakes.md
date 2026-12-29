# ADR 0057: Codebase audit, check timings and replayable mistakes

- **Status:** Accepted
- **Date:** 2026-12-29

## Context

Three gaps showed up when comparing Paved with published agent-maintenance prompts:

- Change review discards anything that was there before the change, so needless code and
  tests that already exist are never looked at.
- Evidence records when each check started and finished, but nothing reports it.
- The Gardener asks for proof that a new check catches a recorded mistake, and the harness
  evaluation compares agent configurations, but nothing connects a recorded mistake to a
  task that can be run again.

## Decision

**Audit as a skill.** `core.code-review.codebase-audit` is a read-only procedure with a
catalog of low-value code. It is a skill, not a command: judging need takes reading, and
Paved never scans source for patterns ([ADR 0023](0023-read-only-consumer-gardener.md)). Each
candidate must survive an attempt to prove it is needed. Removal is a separate change.
`change-review` names the same catalog, so there is one list.

**Timings as a listing.** `paved gardener timings` aggregates recorded durations per Check.
It has no threshold and creates no proposal, because how slow is too slow depends on the
project. Self-reported times are excluded.

**Cases derived from records.** `paved gardener cases` emits a `HarnessCase` for a proposal
when a workflow run records the request, its starting commit still exists and the evidence
names the check, rule or verification type that failed. Otherwise it gives the reason. The
command starts no agent; the `harness-refinement` skill runs the case and first requires the
baseline to repeat the failure.

Reading agent chat transcripts for any of this was rejected. They can hold secrets and
free text, and the existing boundary keeps the Gardener on structured records.

## Consequences

- A case copies the request a person wrote, which other Gardener output never does. It is
  derived on demand from local records and printed, not stored by Paved.
- Runs are disposable, so a mistake is replayable only while its run record is kept.
- A dirty working tree at the start of a run is not reproduced; the baseline run shows when
  that matters.
- `HarnessCase` is a new document kind. No existing document changes.
