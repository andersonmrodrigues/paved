---
name: codebase-audit
description: >-
  Audit existing code for low-value code and tests, and report what could be removed without changing anything. Use when the user asks to find dead, redundant or needless code, useless tests or generated clutter across a repository or directory; use change-review for a single change.
---

# Codebase audit

## When to use

A person asks what in the existing code is not worth keeping. A change review looks only at
the lines a change touched, so clutter that was already there needs this audit.

## Required context

None is required. Useful: project rules and architecture, which can explain why code that
looks needless exists, and the feature map for splitting a large repository.

## Preconditions

- The scope is stated: the whole repository or named directories. Leave out generated,
  vendored and third-party files, and say so in the report.
- The request is for a report. This skill never edits, deletes or stages a file.

## Procedure

1. **Record the start.** Note the revision and, with `core.repository.status`, the state of
   the working tree.
2. **List the files in scope** and split them into parts one reader can read in full. For a
   large scope, say how many files that is and agree on where to start.
3. **Read every file in the part**, tests included, against
   [references/low-value-code.md](references/low-value-code.md). A search finds candidates;
   it does not replace reading. Note the location, the category and the line count.
4. **Try to prove each candidate is needed.** Give this step to an isolated second agent
   when the host offers one, with the candidate and not your reasoning. Look for every kind
   of user listed under "Proof of need" in the reference. Drop a candidate as soon as one
   real user or stated reason is found.
5. **Mark what stays uncertain.** When a user outside the repository is possible and cannot
   be checked, the candidate is `uncertain`, never safe to remove.
6. **Merge duplicates.** One finding per cause, listing all its locations.
7. **Report** with the format below, largest safe reduction first, and stop. Real defects
   found on the way go in their own section; do not fix them here.
8. **Confirm nothing changed** by comparing the working tree with step 1.

Removal is a separate request. Each group a person picks becomes its own change through
`paved execute` with the refactor workflow, so the behavior is pinned before code goes.

### Report

Start with the scope, the revision, the files read and the files left out. Then one entry
per finding: category, locations, removable lines, who was looked for and not found, risk
of removal (`low`, `medium`, `high` or `uncertain`) and what would break if the finding is
wrong. End with the defects found and the parts not read.

## Tools

`core.repository.status` before and after. Otherwise read-only search and file reading.

## Rules

`core.quality.unknowns-stay-unknown`: a user that could not be ruled out is reported as an
open question.

## Verification

None is required: nothing changes. For a test reported as unable to fail, show it: break the
behavior in a throwaway copy outside the repository and run the test there, or mark the
finding as reasoned from reading.

## Evidence

A review artifact holding the report. It supports no claim about behavior.

## Completion criteria

- Every file in scope was read or is listed as not read.
- Every finding names the users that were looked for.
- The working tree is as it was at the start.

## Failure modes

| Failure | Signal | Response |
|---|---|---|
| Audit by search | Findings come only from pattern matches | Read the files in full |
| Dynamic use missed | Only direct callers were checked | Go through every row of "Proof of need" |
| Taste as finding | The entry says the code could be nicer | Drop it; the question is whether it is needed |
| Edits during the audit | The working tree changed | Restore only your own edits and report the slip |
| Safety removed as clutter | A finding targets validation, access control or data-loss handling | Drop it unless another layer provably does the same job |

## References

- [references/low-value-code.md](references/low-value-code.md)
