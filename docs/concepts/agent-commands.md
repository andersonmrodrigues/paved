# Agent command reference

Paved defines one agent-neutral command contract and projects it into supported
agent-native command surfaces. Through the installed plugin, Claude Code exposes
`/paved:intent` and Codex exposes the `paved:intent` skill; the project-local
Codex projection uses `$paved-intent`. Names are presentation syntax only: all
resolve the same stable `paved.<name>` contract.

The contract is discoverable with `paved agent commands --json`. Resolve an
individual command and its current availability with
`paved agent command <name> --json`. The result includes its input/output
shape, required context, side effects, lifecycle states, and actionable
unavailability reason. Discovery is read-only; native
commands invoke the packaged runtime through a project-local bootstrap launcher.

Paved projects seven agent commands:

| Command | Purpose and input | Lifecycle / relevant context | Side effects and output | Failure behavior |
|---|---|---|---|---|
| `init` | Bootstrap and initialize Paved; no input | `UNINITIALIZED`; repository evidence | Acquires a pinned runtime, initializes `.paved/`, asks which detected checks gate verification, which detected module test commands workflows run, which observed conventions become rules, maintains the `AGENTS.md` block, then generates context | Never resets existing state; malformed or unverified runtime state fails. |
| `status` | Inspect Paved state and offer repairs; answer a repair decision with `--answer` | Any lifecycle; manifest and lock | Lifecycle, lock, adapters, context, verification profile, open runs, diagnostics and repair decisions. Read-only unless the user answers a repair decision | Reports missing/invalid state without writes; no repair is applied without the user's answer. |
| `intent` | The user's request, verbatim; `--workflow <feature\|bug\|refactor> [--lane <trivial\|standard\|risky>] --because "<evidence>"` when the evidence shows the kind of change | `RESOLVED`, `GENERATED`, `VALIDATED`, or `READY`; project context, rules and the Core workflows | Creates the run and its Intent document, settles the classification (or asks the user), and runs `context` and `discovery`, including a bug's failing regression test and a refactor's baseline | A workflow without evidence is refused; uncertainty becomes a decision; Paved never guesses. |
| `plan` | A new request, classified like `intent`; or the run, when several are open (`--run <id>`) | Same development states; the run's workflow and verification profile | Records the plan at `.paved/documents/plans/<run-id>.md`, opens it in the preview, and records the approval the user gives in the conversation (`--approve`) | A changed plan needs a new approval; only the user approves. |
| `execute` | A new request, or the run when several are open (`--run <id>`) | Any state that `init` or `update` resolves (it runs them first); the run's workflow, verification profile and tool bindings | Implementation, tests, verification, evidence, independent review, completion, and new gardener proposals | Nothing is implemented before the user approves the plan, unless the run's lane skips planning; failed tests or verification fail the phase within bounded retries; gardener proposals never block completion. |
| `preview` | Review a Markdown file, or a folder of them, with selected-text comments | Same development states; Markdown file or folder | Loopback preview and comments with received, working and resolved status | A comment on a stale document is refused; the preview approves nothing. |
| `update` | Update local Core/adapters/inputs; no input | Initialized lifecycle; manifest and lock | Uses the existing safe update transaction, then rewrites an outdated managed `AGENTS.md` block | Unknown compatibility, migrations and ownership conflicts stop unsafe writes; remote update is unsupported. |

Removed agent commands (Core 2.0): `feature`, `fix`, `refactor`, the 1.x `plan` (an alias
of `feature`; the 2.0 `plan` is the new step), `debug`, `implement`, `review`, `test`,
`verify`, `doctor` and `gardener`. `paved agent install` and `paved agent update` delete the
Paved-generated files of removed commands; files without the Paved header are never
touched. See [migrating to 2.0](../getting-started/migrating-to-2.md).

CLI subcommands kept: `test`, `verify`, `doctor` and `gardener` are not projected to agents
but remain CLI subcommands for CI, the launcher and the runtime itself; `decision`, `tool`,
`generate`, `agent` and `workbench` are unchanged. `workbench` serves a loopback-only,
read-only dashboard over existing run records and volatile agent hook activity.
`paved gardener debt` lists tracked `shortcut:` comments with their revisit condition;
it is read-only and does not create or modify a ledger file. `paved gardener timings` and
`paved gardener cases` are read-only too: they list [how long checks took](gardener.md#check-timings)
and [recorded mistakes that can be replayed](gardener.md#harness-cases). `paved gardener correction`
drafts a project rule from a correction a person stated, for that person to adopt (see
[Gardener](gardener.md#stated-corrections)).

`paved review --base <ref>` or `--range <a>..<b>` is a CLI subcommand, not an agent
command: the `change-review` skill uses it when a person asks for a review outside a
workflow run (see [workflow state](workflow-state.md#review-outside-a-run)).

Each command contract also reports its interaction mode, decision source (`runtime` or
`agent`) and answer channel (`relayed` or `human-authored`). Conversational commands
return questions at top-level `decisions[]`; agents present them and resume the same
command with the user's answer. See [conversational decisions](decisions.md) and the
[canonical decision skill](../../core/skills/decisions/decisions/SKILL.md).

## Steps and phase ownership

`intent`, `plan` and `execute` persist one `WorkflowRun` under `.paved/generated/runs/`,
and each owns a fixed range of its workflow's phases:

| Step | Phases |
|---|---|
| `intent` | classification, `context`, `discovery` |
| `plan` | `planning` |
| `execute` | `implementation` through `completion` |

Within its range a step advances with `--advance`, `--note`, `--evidence` and `--answer`. A
step invoked outside its range returns `PAVED_WORKFLOW_STEP_OUT_OF_RANGE` and changes
nothing. Its remediation starts with the exact command to run next, and its data names
the owning step (`owner`), the `requestedStep`, the run's `currentPhase`, that command
as `nextCommand` (`paved <owner> --run <id> --json`) and an `abandonCommand` for a run
that is no longer wanted. `intent` and `plan` do not act for the owning step, because
their flags mean something else there: replaying `plan --advance --evidence <plan>` in
`context` would record the plan as a context observation and advance a phase the user
did not ask to advance. `execute` is the exception: it acts as the step
that owns the current phase, so one command can drive a whole run, and `execute --approve`
records the plan approval like `plan --approve`. Implementation still starts only once the
plan is approved.

`execute "<request>"` starts work without the other commands. When the repository has
no Paved state it runs `init` first, and when `init` needs answers it returns them and
asks for the same call to be repeated with `--answer`. When the state needs `paved update`
(initialized but not generated, stale or incompatible), it runs `update` first. It then records the request as
`intent "<request>"` does, with the same `--workflow`, `--lane`, `--because`, `--recommend`,
`--part` and `--input` options, and runs only the phases the lane keeps. A request together with `--run` is refused
(`PAVED_EXECUTE_REQUEST_WITH_RUN`).

`intent "<request>"` stops after classification, and `plan "<request>"` starts a run the
same way and stops once its plan is approved. `plan` refuses a lane that skips planning
(`PAVED_LANE_SKIPS_PLANNING`) and a workflow without planning (`PAVED_PLAN_UNAVAILABLE`).
On an open run, `--lane risky --because "<evidence>"` with any of the three steps
escalates it: a skipped `planning` reopens and the plan needs approval before
completion; any other lane change is refused (`PAVED_LANE_ESCALATION_INVALID`).
`--lane` requires `--workflow` on a new request (`PAVED_INTENT_FLAGS_INVALID`) and is
covered by its `--because`. [Workflow stages](workflow-stages.md#lane-skips) lists what
each lane skips. The agent supplies observations and code changes; the runtime checks phase
order and plan approval, calls the testing Tool, runs authoritative Paved verification,
and requires matching workflow evidence before completion. When those return decisions
of their own, the step returns them and passes the user's answers through when it resumes.

### Delivering, amending and abandoning

- `execute --auto` advances through every phase the runtime runs itself (validation,
  verification, evidence, completion) and stops at the first phase that needs the agent
  or the user, such as review, or at a decision. Paved writes the workflow evidence
  itself: it diffs the change against the run's revision (excluding `.paved/`), copies
  the authoritative verification record and records each recommended check type that
  did not run as a gap, using the profile's `unavailable` reason when there is one.
- When no source or test file changed since the run started, `implementation` asks
  whether the approved work is already in the repository instead of failing.
- A setup problem (an unresolved Tool, an invalid Check or binding) blocks with
  `PAVED_WORKFLOW_SETUP_INVALID` and does not consume a phase attempt.
- Tests that cannot reach their environment (a refused connection, no container engine,
  a missing program) block with `PAVED_WORKFLOW_ENVIRONMENT_UNAVAILABLE` and do not
  consume a phase attempt either. Approving the plan runs the tests once as a baseline
  and reports `PAVED_WORKFLOW_BASELINE_FAILING` with the approval when they already fail;
  a later validation failure on those tests carries it again, separating Tools that
  started failing from Tools that already failed. When only Tools that already failed
  still fail, validation asks the user whether to accept those pre-existing failures for
  the run or fix them; an accepted failure stays in the run and its evidence as a gap.
- During a run, validation runs only the testing Tools whose working directory (or
  `applies_to`) holds a changed file and records the others as `skipped`.
- `execute --run <id> --checkpoint --note <part>` records a finished part of a multi-part
  plan without leaving implementation; advancing implementation starts validation. The
  checkpoint also stores a portable handoff summary and checkout fingerprint. `status`,
  workflow resume results, and supported SessionStart hooks expose it to another agent;
  check its `fresh` value and inspect current changes before continuing.
- `status` reports `PAVED_WORKFLOW_EVIDENCE_STALE` when files changed after the latest
  completed run was verified.
- When a phase runs out of attempts, the step asks whether to `retry` (a new round of
  attempts), `amend` the plan or `abandon` the run.
- `plan --amend --note <what changed>` re-submits an edited plan for approval mid-run.
  `execute` is refused until `plan --approve`; approval restarts the failed phase.
- `--abandon --note <why>` cancels the run. A cancelled run no longer holds its request,
  so the same request starts a new run.
- `status` reports `PAVED_WORKFLOW_RUN_STALE` for each open run in the checkout that has
  had no event for 24 hours (`status --stale-after <hours>` changes the period, from 1 to
  8760), or that is still in a phase `intent` owns while a newer run was started. Its
  `openRuns` entry carries `owner`, `lastEventAt` and `stale` (`reasons`, `lastEventAt`,
  `supersededBy`, `abandonCommand`), and the remediation gives both the command that
  continues the run and `paved <owner> --run <id> --abandon --note "<reason>" --json`.
  Paved never cancels a run on its own; the agent asks the user first.
- A lifecycle block that `paved init` or `paved update` resolves carries
  `data.remediation.command`; agents run it and repeat the original command.

A run created by Paved 1.x (`feature-…`, `fix-…`, `refactor-…`) is resumed by the step that
owns its current phase.

## Selecting the run

`plan` and `execute`, and `intent` without a request, take `--run <id>`. Without it they act
on the only open run. With several open runs, the runtime raises a decision listing them
(request, workflow and current phase) with no recommendation; it never picks one.

## The CLI `test` subcommand

The CLI `test` operation invokes every test Tool adopted from detected modules,
or one manually declared testing Tool, using the existing Tool contracts,
ToolImplementation resolver and bounded process runner. It records sanitized
evidence per command as incomplete/unverified; `verify`
continues to execute only checks configured in the project verification
profile. The workflow steps call the same testing Tool during `discovery` and `validation`.
For Maven projects with local dependencies, the Java adapter orders the modules
and installs consumed artifacts before downstream tests in both testing suites
and newly adopted verification profiles.

## Distribution status

Paved is distributed as a native Codex and Claude Code plugin through
GitHub-backed marketplace distribution from this repository; see
[Installing the Paved plugin](../getting-started/installing-the-plugin.md). The
plugin bundles the `paved-core` runtime unpacked, so activation needs no registry.
`paved-core` is not published to npm and the plugin is not listed in a public
plugin directory; the launcher's registry path applies only to a lock that pins a
runtime the plugin does not bundle.
