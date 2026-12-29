---
name: gardener
description: >-
  Turn user corrections and repeated agent mistakes into an enforceable improvement to the engineering workflow. Use when a person corrects the agent with a project rule, the same correction recurs, a rule keeps being missed, or the user asks to improve Paved.
---

# Gardener

## When to use

- A person corrects you with something that holds for the whole project, not just this
  task (a stated correction; see below).
- A human corrects the same kind of agent mistake a second time.
- A rule is repeatedly violated, overridden or disputed.
- A skill or context document keeps leading agents astray.
- Someone asks to improve rules, skills or verification.

## Required context

The concrete incidents: what the agent did, what the correction was, where it happened.
For a recurring mistake without at least two concrete incidents, record the observation
and stop. A stated correction needs one piece of evidence and the person's words.

`paved gardener` lists the incidents Paved already records: failed checks, violated rules,
missing verification, generator conflicts and human corrections (a plan a person
rejected, blocking review findings a person sent back to implementation, and the rules
those findings cited). It reads structured records only, never chat transcripts or
source code.

## Preconditions

- The correct behavior is agreed with a human: stated by them, or agreed after you ask.
- Outside a stated correction, the pattern is recurring, not a one-off.

## Procedure

### A stated correction

A person who states a project rule has already agreed the correct behavior, so it needs
no second incident. Do not keep it only in your own notes or memory; propose it:

1. Run `paved gardener correction --text "<the person's words, verbatim>" --evidence <ref> --json`.
   Each `--evidence` is a `file[:start[-end]]` in the project, a commit or a URL showing
   the mistake; repeat it for several. Paved does not accept free text as evidence.
2. Read `data.outcome`:
   - `duplicate`: an existing rule (`data.duplicate_of`) already says this. Follow that
     rule and tell the person which one it is; nothing was written.
   - `proposed` or `merged`: Paved wrote a draft Rule under
     `.paved/generated/proposals/rules/corrections/` (`merged` adds this statement to a
     pending draft and counts it). `data.related` lists rules that overlap partly.
3. Present the returned decision to the person: the rule text, where it would go
   (`data.proposal_for`) and the related rules. Adoption is theirs:
   `paved gardener --answer <id>=adopt --answered-by <person> --json` writes the rule to
   `.paved/rules/corrections/`; `decline` writes nothing. Never write `.paved/rules/`
   yourself and never answer for the person.
4. If the person wants a different scope (`applies_to`), severity or a stronger layer, edit
   the adopted rule with them, or continue with the procedure below.

### A recurring mistake

1. **Collect** the incidents: task, mistake, correction, files involved.
2. **Name the pattern** in one sentence ("agents add a second HTTP client instead of
   using the existing one").
3. **Find the root cause in the path**: missing context, missing rule, weak enforcement,
   misleading skill, or an architecture that makes the mistake easy.
4. **Choose the layer**, trying each in order and stopping at the first that works (see
   [references/enforcement-layers.md](references/enforcement-layers.md)):
   architecture, static analysis, CI, rule, skill, documentation. A rule enforced only by
   the agent or a reviewer that keeps being violated or corrected is a promotion candidate.
5. **Choose the owner**: Core (true for every repository), an adapter (true for a
   technology), or the project (true here). Most fixes belong to the project.
6. **Write a proposal**: pattern, incidents, layer, owner, concrete change, and how to
   verify that it prevents the mistake. A proposal that adds a check or a structural
   change states that it must first be shown failing on a fixture reproducing one of the
   recorded mistakes, and passing once that mistake is corrected.
7. Hand the proposal to a human. Do not apply changes to rules, skills, Core or project
   architecture on your own.

### Time lost waiting for checks

`paved gardener timings` lists how long each configured check took in the recorded
evidence, the most total time first. Start with the first entries. Find out why the check is
slow before proposing anything (`profiling`), and propose a faster equivalent: a narrower
scope for a small change, work shared between checks, or a faster tool. Never propose
dropping or weakening a check to save time, and state the time before and after.

### Proving that a fix to the path works

`paved gardener cases` lists recorded mistakes that can be given to an agent again: the
original request, the commit it started from and the check or rule that must hold. Use one
with the `harness-refinement` skill to show that a changed instruction or skill prevents the
mistake.

## Tools

`core.repository.diff` to cite the incidents precisely.

## Rules

`core.quality.unknowns-stay-unknown`: a proposal cites incidents, not impressions.

## Verification

None is required of the proposal itself. A good proposal includes a check or test that
would have caught the original incidents.

## Evidence

A review artifact containing the proposal and the incidents it is based on. For a stated
correction, the draft Rule and its provenance sidecar `paved gardener correction` wrote.

## Completion criteria

- A stated correction was proposed with `paved gardener correction`, and the person
  answered the decision or saw that an existing rule already covers it.
- The proposal names the pattern, incidents, layer, owner and verification.
- A proposed check or structural change names the recorded mistake it must fail on before adoption.
- A stronger layer was considered and rejected with a reason before settling on a weaker one.

## Failure modes

| Failure | Signal | Response |
|---|---|---|
| Documentation by default | Proposal adds prose where a check is possible | Go back to step 4 |
| Unproven check | The check was never seen failing on a recorded mistake | Reproduce the mistake in a fixture and show the check failing first |
| Project knowledge in Core | Proposal puts a project convention into the Core | Move it to the project |
| Rule inflation | Many narrow rules for one underlying issue | Fix the underlying design instead |
| Rule kept in private notes | A person's project rule is saved only in agent memory | Propose it with `paved gardener correction` |
| Answering for the person | The agent adopts its own draft | Present the decision and wait for the person |

## References

- [references/enforcement-layers.md](references/enforcement-layers.md)
