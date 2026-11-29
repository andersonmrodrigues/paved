# ADR 0056: Ask once per session in initialized repositories

- **Status:** Accepted
- **Date:** 2026-11-29

## Context

[ADR 0055](0055-route-code-changes-through-execute.md) told agents in an initialized
repository to route every code change through the execute command, while uninitialized
and broken repositories got a once-per-session question. In practice the routing line was
read in two ways at once. Agents treated a small fix as too minor to route and edited
directly, with only the Stop hook's verification catching it afterwards. Users who wanted
Paved for that change never got a say, and users who wanted to work directly for a
session had to repeat that on every request. Making Paved mandatory (for example with a
pre-edit gate) closes the bypass, but it also removes the user's choice to work without a
workflow, which the instructions promise.

## Decision

- An initialized repository gets the same question as the other states: before the first
  code change in a session (feature, bug fix, refactor), ask the user once whether to use
  Paved for it.
- On yes, the request goes through the execute command, and so do later code changes in
  that session. On "not now", work directly and do not ask again that session.
- Questions, investigation and operational tasks proceed without asking. Explicit user
  direction still wins, and the hook stays stateless: the answer lives in the
  conversation, so a new session asks again.
- The managed `AGENTS.md` block and the Core agent instructions state the same rule, so
  the session-start guidance and the repository instructions do not contradict each other.

## Consequences

Every session in a Paved repository starts with a visible choice instead of an
instruction agents can silently skip. A user who says yes gets the full workflow for the
whole session, including one-line fixes; a user who says no is not asked again until the
next session. `paved update` refreshes the managed `AGENTS.md` block to the new wording.

## Alternatives considered

- **Keep "route code changes through execute".** That is what was skipped for small
  changes, and it gave the user no explicit choice.
- **Ask before every code change.** Too much friction for a session of related changes;
  one answer per session is enough.
- **Block edits outside an execute run with a `PreToolUse` gate.** Enforces Paved, but
  turns a "not now" answer into a dead end and breaks the promise that a request to work
  without a workflow is honored.

## References

- [Hook handler](../../integrations/shared/prompt-submit-hook.mjs)
- [Hook tests](../../tests/integrations/prompt-submit-hook.test.ts)
- [Managed AGENTS.md block](../../core/templates/AGENTS.md)
- [ADR 0055](0055-route-code-changes-through-execute.md)
