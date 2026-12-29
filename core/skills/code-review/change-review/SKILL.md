---
name: change-review
description: >-
  Review a completed code change for correctness, scope, architecture, tests, security, performance and evidence. Use when the user asks for a code review or a verified change reaches its review gate; use task-review for issue text and threat-modeling for a design not yet built.
---

# Change review

## When to use

In the `review` phase, after verification and evidence. Also when a human asks for a
review of a change made by anyone, such as a branch or a commit range.

## Required context

None is required beyond the diff and its evidence record. Useful: the rules that apply
to the changed files and the architecture context.

## Preconditions

Verification has run and an evidence record exists (it may be incomplete).

## Procedure

Read the stated intent first (the task, its claims and plan), then read the diff with
`core.repository.diff` top to bottom and confirm with `core.repository.status` that
nothing is left out. Review against that intent: a hunk the intent does not explain is a
scope finding; code that does something other than the intent is a correctness finding.

In the `review` phase of a Paved workflow, the implementing agent starts one isolated
reviewer per lens in the brief, gives each only that brief, and does not review the change
itself. Each reviewer records only its assigned lens with a distinct identity; combine results in
the brief's bundle format. It names intent, plan, evidence, diff, rules and digests. Paved
rejects missing, extra or duplicate lenses, repeated identities, non-isolated reviews and stale evidence.

Outside a workflow, `paved review --base <ref> --json` (all changes since the merge base,
uncommitted files included) or `--range <a>..<b>` writes the same kind of brief with no
run or gate; review against its commit messages, then check the bundle with the same
target and `--evidence <record>`.

Run three passes, each reading the diff afresh. When possible, run each pass as an isolated
reviewer with only the intent and diff, using a different model when the host offers one:

- **Rules pass**: the rules in scope. A rule applies to a file only when its scope
  covers that file's path; a violation quotes the exact rule text it breaks.
- **Diff pass**: defects visible in the changed lines alone, without outside context.
- **Change pass**: defects in what the change introduces, reading surrounding code where
  the diff alone cannot settle it.

Each pass goes through the dimensions below and notes candidates; stop at none.

1. **Scope**: every hunk is explained by the task; nothing unrelated rode along.
2. **Correctness**: the code does what the claims say, including absent or empty
   values, boundaries, error paths, concurrency and resource cleanup.
3. **Architecture**: dependencies respect declared boundaries; responsibilities sit in
   the layer where siblings put them.
4. **Consistency**: naming, structure, error handling and logging match the siblings.
5. **Maintainability**: no dead code, debug output or leftovers; no duplication a reader
   must keep in sync; no pattern from the `codebase-audit` catalog; comments explain why.
6. **Tests**: they assert the claimed behavior, including the edge cases from step 2,
   and would fail if the behavior broke.
7. **Security**: if the change touches input, access control, sensitive data,
   configuration or dependencies, run `security-review`.
8. **Performance**: look for work inside loops that could be done once, unbounded
   growth, and new remote calls on hot paths.
9. **Evidence**: each supporting check actually exercises its claim. A passing suite
   that never touches the changed code supports nothing.
10. **Rules**: compliance entries in the evidence match the diff.

**Write each finding so the owner can act on it in one read:** state what the code currently does, the concrete impact, the suggested correction, and the consequence of leaving it as-is. Keep these separate from notes and avoid generic recommendations without a traced path.

**Prove** each candidate as far down this ladder as is cheap: `asserted` (said so), `cited`
(`file:line` in the change or library source), `reasoned` (the failure walked step by step),
`executed` (a command running the real code shows it: a test, script, build, boundary or
rule check, or the diff for an unexplained hunk) or `reproduced` (shown in the running
system). For the last two, record the command, the SHA-256 of its output and what the
intent `expected`. Never edit the change to prove a finding.

**Classify** each candidate. A *blocking* finding is a defect proven at `executed` or
`reproduced`: code that will not build or load; wrong behavior for an input or state you
can name; a dependency a declared boundary forbids; an unexplained hunk; a claim its
evidence does not exercise; a violation of an in-scope rule whose text you can quote.
Any other surviving candidate, including a defect you could not run, is a *note* with the
level it reached: recorded, never a reason to hold the change.

**Discard** candidates that are:

| Candidate | Why it is not a finding |
|---|---|
| Present before the change | Not introduced here; raise it separately if it matters |
| Caught by a configured check | The check reports it with better precision |
| Silenced on purpose in the code | Someone already decided; the silence is the record |
| Dependent on an input or state you cannot name | Speculation; name the input or drop it |
| A preference a senior reviewer would not raise | Noise that buries real findings |

**Validate** every blocking finding before recording it: re-open the code and confirm
the defect exists as stated (the symbol is really undefined, the branch is really
reachable, the rule's scope really covers the file), apart from the pass that found it
when the agent supports that. A finding that does not survive validation is dropped.
Keep one finding per defect, even when several passes found it, and merge findings that
share a root cause into one that names it.

Fix findings in scope, then re-run the checks the fixes affect. Record the rest. No
findings is a valid result: say so and list what was examined (the passes, the rules in
scope and the claims whose evidence was confirmed).

## Tools

`core.repository.diff` and `core.repository.status`.

## Rules

All rules in scope; `core.architecture.follow-existing-patterns` for step 4 and
`core.quality.evidence-before-completion` for step 9.

## Verification

None is required of the review itself. Recommended: `static-analysis` on the final diff.
Any fix made during review is verified like any other change.

## Evidence

In a Paved workflow, the findings bundle at
`.paved/generated/reviews/<run-id>-findings.yaml` contains the run and state digests, plus
one isolated entry per required lens with a distinct reviewer identity, the passes it ran
and each finding (`blocking` or `note`) with its `proof` and the in-scope `rule` it breaks,
if any. Blocking findings go to the user, who decides to fix them (implementation reopens,
and the fix is tested, verified and reviewed again) or to accept them on record. Outside a
workflow the bundle names its `target` and diff digest instead of a run. The review supports
no claim.

## Completion criteria

- No unexplained hunk in the diff.
- Every claim's support was confirmed to exercise the claim.
- Every blocking finding was validated and carries `executed` or `reproduced` proof.
- Findings are fixed, or recorded with a reason; notes are recorded apart from them.

## Failure modes

| Failure | Signal | Response |
|---|---|---|
| Self-review | The agent that wrote the change reviews it | Start an isolated subagent with only the brief |
| Rubber stamp | Review finds nothing in a non-trivial diff | Go through steps 2 and 9 explicitly |
| Evidence theater | Claims backed by checks unrelated to the change | Downgrade the claim or add a real check |
| Style over substance | Findings are all about formatting | Revisit correctness and tests first |
| False positive | A recorded finding the code does not bear out | Validate before recording; drop what fails |
| Unproven block | A blocking finding resting on reading or reasoning alone | Run it, or record it as a note |
| Inherited blame | A finding points at lines the diff did not touch | Discard it, or raise it outside this review |
| Rule by vibe | A rule finding without quoted text or out of the rule's scope | Quote the rule and check its scope, or drop it |

## References

None.
