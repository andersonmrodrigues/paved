# Changelog

Notable user-facing changes to Paved Core are recorded here. This file describes
releases, not the development sequence used to build them.

## [Unreleased]

## [3.6.0] - 2026-12-29

### Added

- `codebase-audit` skill: reports low-value code and tests that are already in a repository
  (tests that cannot fail, pass-through wrappers, impossible cases, repeated logic) without
  changing anything. A second agent tries to prove each candidate is needed before it is
  reported. Change reviews use the same catalog for added code.
- `paved gardener timings` lists how long each configured check took, from the evidence
  already recorded, with the most total time first.
- `paved gardener cases` turns recurring recorded mistakes into `HarnessCase` documents
  (the request, the starting commit and the check or rule that must hold), so the
  `harness-refinement` skill can show whether a changed instruction prevents them. It says
  why the other mistakes cannot be replayed.

## [3.5.0] - 2026-12-15

### Added

- `technology/web-platform` adapter for repositories with a browser framework or Vite in
  `package.json`. Its knowledge routes browser-facing HTML, CSS and client-side
  JavaScript work to Modern Web Guidance when the skill is installed, falls back to its
  CLI or to MDN, and explains how to use the advisory legacy-pattern scan without
  treating it as verification. The rule
  `adapter-web-platform.compatibility.follow-browser-support-policy` makes agents check
  features against the project's recorded browser support policy, default to Baseline
  Widely available when none is recorded, and propose a policy for the user to confirm.

### Changed

- The document preview and the Workbench follow the system light or dark preference.
  Colors use `light-dark()`, the pages declare `color-scheme`, and Mermaid diagrams are
  drawn with the matching theme and redrawn when the preference changes.
- The preview's Content Security Policy allows only the pinned Mermaid file from the CDN,
  instead of the whole `cdn.jsdelivr.net` origin.

## [3.4.4] - 2026-12-15

### Changed

- The document preview and the Workbench follow current web platform guidance. A comment
  can now be started from a selection made by touch, pen or keyboard, not only by mouse.
  Both pages stop polling while their tab is hidden and refresh as soon as it is shown
  again. Copying the agent prompt no longer uses the deprecated `execCommand('copy')`;
  when the clipboard is unavailable the prompt is shown selected for manual copying. Font
  sizes are in `rem`, so they follow the browser's text size, and the smallest labels are
  a little larger. Workbench phases show a mark and a screen-reader status besides the
  track color, and also work in forced-colors mode.
- The Workbench enforces Trusted Types in its Content Security Policy. The preview writes
  rendered documents through a Trusted Types policy and reports, without blocking, any
  other HTML write.

### Fixed

- Completed phases in the Workbench now show as completed (green); they were styled as
  pending because the stylesheet expected a `complete` status that runs never use.

## [3.4.3] - 2026-12-04

### Changed

- The CLI, and the agent hooks that run it every turn, start and validate documents much
  faster. Schemas are compiled into standalone validators at build time and used whenever
  the Core's schemas match the ones they were built from; otherwise a schema registry is
  built once per process, reused while the schema files are unchanged, and parses only the
  schemas a validation reaches. Command modules load on demand, and Node's compile cache
  is enabled. On a fresh project `paved verify --changed --recorded` (the Stop hook) drops
  from about 400 ms to about 100 ms, `paved doctor --quick` (SessionStart) from about
  540 ms to about 200 ms, and `paved status` from about 1.1 s to about 250 ms.

### Fixed

- `paved verify` and `paved test` no longer fail with "Cannot fingerprint the working
  tree" in a project that holds an untracked nested Git repository. The fingerprint now
  covers such a repository by its own revision and working tree fingerprint, so edits and
  commits inside it still change the evidence's working tree digest.
- A failed check whose summary happened to contain "is blocked:" no longer makes an
  evidence record read as `blocked` (waiting on others) instead of `incomplete`.
- Decision ids and fingerprints no longer depend on the order of candidates that differ
  only in characters the locale ignores (for example "a" and "a" followed by a zero-width
  space). Every other id and fingerprint is unchanged.
- Managed-block markers keep attribute values that contain `=` whole, so a value such as
  `confidence=observed=x` is refused rather than read as `observed`, and a marker that
  repeats an attribute is reported.
- Runtime versions follow SemVer precedence in both the launcher and the Core:
  `1.0.0-rc.10` is newer than `1.0.0-rc.9`, and the two no longer disagree on prerelease
  identifiers that contain `-`.
- A path named for a linked worktree goes to the state checkout exactly when it lands
  under `.paved/`, however it is spelled (`.paved/../README.md` is source, `.//.paved/x` is
  state).
- A run's review no longer lists the documents of a later run whose id extends its own
  (`<run>-2`).
- A workflow run record that records the same gate of a phase twice is reported, since
  the commands read the first record and the run assessment read the last.
- Decision effect tiers reject inherited object names such as `valueOf` as unknown effect
  classes instead of returning a malformed tier.

## [3.4.2] - 2026-11-29

### Changed

- In an initialized repository the `SessionStart` hook no longer tells agents to route
  every code change through the execute command. Like uninitialized and broken
  repositories, it asks the user once per session, before the first code change, whether
  to use Paved. On yes, that request and later code changes in the session go through the
  execute command; on "not now", the agent works directly and does not ask again that
  session. The managed `AGENTS.md` block and the Core agent instructions say the same, so
  `paved update` refreshes the block ([ADR 0056](docs/decisions/0056-ask-once-per-session-in-initialized-repositories.md)).

## [3.4.1] - 2026-11-26

### Fixed

- The Stop hook compares a branch with the branch it was cut from, not always with the
  default branch. It now considers the branch's upstream and the reflog's "Created from"
  entry next to the remote's default branch and main or master, and picks the one HEAD has
  the fewest commits of its own over. A branch cut from a staging branch (for example
  `hom`) is no longer asked for `paved verify --changed --base origin/main`, which counted
  every commit between staging and main as part of the change.

## [3.4.0] - 2026-11-25

### Changed

- The `SessionStart` hook no longer tells agents to "work directly". In a broken
  repository (`.paved/` without a manifest) it asks the user once per session, before the
  first code change, whether to repair Paved and use it; in an uninitialized one the offer
  now points to the execute command, which sets Paved up as needed; in an initialized one
  it routes code changes through execute. Nothing is initialized or repaired without the
  user's yes (ADR 0055).

## [3.3.0] - 2026-11-23

### Fixed

- The Stop hook no longer runs verification Checks itself, so a turn ends in seconds
  instead of waiting up to two minutes on build and test suites. It reads the recorded
  result for the current change with the new `paved verify --recorded`; without one it
  asks the agent once to run `paved verify --changed --base <branch>`. Its host timeout
  drops from 120 s to 30 s, a timed-out lookup always settles even if a process keeps its
  pipe open, stdin and the SessionStart runtime calls are bounded the same way, and the
  hook exits as soon as it has answered. A pinned runtime that predates the hook's flags
  now gets a non-blocking note to run `paved update` instead of a NOT VERIFIED block.
- Adapter evidence kept only the first 20 matches per file, so routing files with more
  routes lost the rest. The bound is now 100 per file (200 per capability).
- The feature map now removes generated Features whose route no longer exists, when they
  are unedited and unreviewed; edited or reviewed ones are kept with a warning. Before,
  such a file kept citing the old source hash and `PAVED_GENERATED_CONTEXT_STALE` never
  cleared.
- `paved status --answer <id>=apply` reports the project after the repair instead of
  the drift it just repaired.

## [3.2.1] - 2026-11-22

### Changed

- In a repository without Paved, the session guidance now tells the agent to ask once,
  before the first code change, whether to use Paved; "not now" holds for the session
  ([ADR 0054](docs/decisions/0054-offer-paved-in-uninitialized-repositories.md)).
  Paved still never initializes without the user's yes.

## [3.2.0] - 2026-11-22

### Added

- Adaptive lanes ([ADR 0053](docs/decisions/0053-adaptive-lanes-and-honest-verification.md)).
  Classifying a request may pick a lane, `trivial`, `standard` or `risky`, with
  `--lane` and the same `--because` evidence rule as the workflow. Phases declare
  `skip_in_lanes` and `routing_by_lane`. Trivial and standard runs skip planning, and
  the skip is recorded as `skipped_in_lane`. Risky runs plan and need approval.
  Without `--lane` nothing changes.
- `intent`, `plan` and `execute` each work as an entry point: `paved plan "<request>"`
  starts a run and stops at the approved plan. `--run <id> --lane risky --because`
  escalates an open run and reopens planning.
- The optional overrides section `flow` sets `protected_paths` and `max_trivial_files`
  (default 5). A run whose diff touches a protected path, or a trivial run past the
  limit, cannot complete until it is escalated and its plan approved.
- A Check may declare `environment.requires` (`files`, `variables`). When one is
  missing, the Check is `blocked` with `PAVED_CHECK_ENVIRONMENT_UNAVAILABLE` and names
  what is missing. Values are never read or recorded.
- A Check may declare `depends_on`. Checks run in dependency order, cycles are
  rejected, and dependents of a failed or blocked dependency are blocked, not run.
- When a Check fails and a base revision is known, Paved reruns it on the base in a
  temporary detached worktree, or reuses that tree's evidence, and marks matching
  failures `pre_existing`. Verify reports the new overall status `warning` (exit 1)
  when every remaining problem is pre-existing or environment-blocked.
- `paved verify --lock-wait <seconds>` waits for a held operation lock.

### Changed

- The managed project instructions route change requests through `paved execute`,
  which picks the lane.
- The Stop hook verifies against the merge base with the default branch. It waits for
  a held lock and reuses that run's evidence for the same tree. Its NOT VERIFIED
  message names each failing or blocked Check with its output reference and a short
  excerpt. A `warning` does not block; the hook surfaces it as a one-line note.

## [3.1.0] - 2026-11-21

### Added

- `paved verify` reuses the newest verified evidence record when the revision, working
  tree fingerprint, profile and resolved Check configuration (including the
  `--changed` scope) are unchanged, and reports `data.reused: true`. Evidence records
  carry the new optional `verification.configuration_sha256`.

### Fixed

- The Claude Code and Codex Stop hook stops the whole verification process group when
  `verify --changed` exceeds its 110 s budget, instead of leaving the runtime running
  and holding the operation lock. Its NOT VERIFIED reason now distinguishes a timeout
  and a held lock from a failed verification.

## [3.0.0] - 2026-11-21

### Breaking

- Core 3.0.0 defaults agent work to direct task execution instead of mandatory
  workflow-phase sequencing. Existing workflows remain available for explicit use
  and project policies can still require governed steps.
- Updating from Core 2 archives legacy generated workflow runs under
  `.paved/archive/v2/` and updates incompatible bundled adapter ranges. Custom
  adapter selections and human-owned project state are preserved.

### Added

- `paved task start|note|resume|done` manages a persistent task handoff without a
  workflow run. `paved verify --task <slug>` attaches evidence to an open task.
- `paved context "<topic or path>"` retrieves matching feature-map summaries and
  applicable rules with a conservative byte budget and an explicit truncation flag.
- `paved context refresh [--areas <area,...>]` refreshes only stale generated context
  by default, or the named areas and their required generator dependencies. Human-edited
  artifacts remain protected by the generator conflict/proposal flow.
- `paved review plan [--base <ref>]` recommends independent reviewer lenses by
  change size and sensitive paths, treating binary changes conservatively. Projects
  can add sensitive path globs in `.paved/review.yaml`.
- `paved delegation check --file <path>` checks the structure of a subagent result
  without a workflow run; it does not verify its claims.
- `paved doctor --quick` provides a read-only lifecycle and context-drift diagnosis,
  reporting unknown when launcher or provenance evidence is unavailable.
- `paved verify --changed` selects declared checks by staged, unstaged and untracked
  files, runs checks without scope, and records skipped checks in the evidence. Changes
  to tracked Paved configuration trigger all checks. `--base <ref>` includes
  committed branch changes since the merge base.
- `paved delivery approve|merge` binds delivery approval to the exact target, change
  request, head revision and verified patch. The GitHub adapter routes merges through
  this boundary and still requires the repository host's confirmation and protections.

## [2.30.0] - 2026-11-16

### Added

- `paved init` asks, as an optional decision that never holds up setup, whether an
  untracked `AGENTS.md` should be versioned. `keep-local` adds it to the clone's `.git/info/exclude` (shared by
  linked worktrees, never `.gitignore`); `track` keeps today's behavior. A tracked or
  ignored `AGENTS.md`, or a directory outside git, is not asked about.
- `paved status` warns with `PAVED_CORE_UPDATE_AVAILABLE` when the plugin launcher
  carries a newer Core than the project pins, shows both versions in `coreUpdate`, and
  suggests `paved update` as the next action when nothing more urgent is pending. The
  launcher passes its Core version to the runtime in `PAVED_LAUNCHER_CORE_VERSION`.
- `paved gardener correction --text "<words>" --evidence <file[:lines] | commit | url>`
  turns a project rule a person stated in conversation into a draft Rule under
  `.paved/generated/proposals/rules/corrections/`, with the statement verbatim and the
  evidence in its provenance sidecar. A statement an existing Core or project rule already
  makes writes nothing and names that rule; a restatement of a pending draft is merged into
  it and counted. Each draft is a project decision: only the person's `adopt` answer writes
  it to `.paved/rules/corrections/`. The core instructions and the `gardener` skill (0.5.0)
  tell agents to use this after a correction instead of keeping the rule in their own notes.
- `paved review --base <ref>` and `paved review --range <a>..<b>` prepare the independent
  change review for a branch or commit range without a workflow run: the diff, a brief with
  the rules in scope, and the record format. `paved review ... --evidence <record>` checks
  the reviewer's record with the review gate's rules (current diff digest, isolated
  reviewer, proven blocking findings) and renders it; proven blocking findings return a
  warning. `ChangeReview` records accept a `target` with `reviewed.diff_sha256` in place of
  `run`; existing records stay valid, and a workflow's review gate refuses a record without
  a run. The `change-review` skill (0.8.0) describes the flow.
- `paved status` warns with `PAVED_WORKFLOW_RUN_STALE` about open runs left behind:
  no event for 24 hours (`--stale-after <hours>` changes it), or still in a phase
  `intent` owns while a newer run was started. Each warning gives the command that
  continues the run and the `--abandon --note` command that cancels it; `openRuns`
  entries now carry `owner`, `lastEventAt` and `stale`. Paved never cancels a run on
  its own.
- Workflow validation runs only the testing Tools the change concerns. A Tool runs when a
  file the run changed is under its binding's working directory, or matches the new
  ToolImplementation `applies_to` globs. For local Maven modules, the modules that
  depend on a running module run too, and so do the modules a running one must
  install. Other Tools are recorded as `skipped` with the reason and reported as
  `PAVED_WORKFLOW_TESTS_SCOPED`. The baseline at plan approval, a refactor's baseline
  and standalone `paved test` still run every Tool.
- When validation fails only on testing Tools that already failed at plan approval, it
  asks the user (`run.pre-existing-failures`) instead of failing: accept those
  failures for this run, or fix them. Accepting passes validation with a
  `PAVED_WORKFLOW_BASELINE_ACCEPTED` warning. The decision records who answered and
  cites the baseline evidence, and the workflow evidence record lists the failures as a
  gap with `accepted_by`. Paved never answers this decision itself. A Tool that passed at
  approval and fails now still fails validation without asking.

### Changed

- Every review refusal that leaves the run without an acceptable record
  (`PAVED_REVIEW_RECORD_REQUIRED`, `PAVED_REVIEW_RECORD_INVALID`,
  `PAVED_REVIEW_NOT_INDEPENDENT`, `PAVED_REVIEW_STALE`, `PAVED_REVIEW_FINDING_UNPROVEN`)
  now rewrites the brief and returns the `review` block, as `PAVED_REVIEW_STALE` already
  did. `review.independent` also carries the review phase's `routing` and `command`, the
  exact command that records the findings, and each remediation names that command. The
  review must still come from a reviewer that did not write the change.
- Drifted generated context is reported as one `PAVED_GENERATED_CONTEXT_STALE` warning
  that names every drifted generator and why, instead of one
  `PAVED_GENERATOR_SOURCE_SET_STALE` per generator and one `PAVED_GENERATED_SOURCE_STALE`
  per changed cited file; those two codes are retired. Its remediation names
  `paved update --json` and `paved generate <generators> --json`, and `paved status`
  lists the generators in `staleGenerators`. Workflow steps still never report it while a
  run is open.
- A testing Tool that reaches its time limit is reported as `timed-out` with
  `PAVED_TEST_TOOL_TIMED_OUT` and the limit in seconds, apart from
  `PAVED_TEST_TOOL_FAILED`. Test outcomes carry `timeoutSeconds`, and the baseline
  records `timed_out=<ids>`. The limit is still set per Tool contract and lowered per
  binding (`invocation.timeout_seconds`); the schema now documents this.

### Fixed

- `paved execute "<request>"` no longer fails when regenerating merely drifted context
  fails; the request starts and the failure is reported as a warning. An update that
  the lifecycle requires (`STALE`, `INCOMPATIBLE`) still blocks.
- A `.paved-operation-lock` left by a process that no longer runs on this host, or one
  without a readable `owner.json` for 10 minutes, is now reclaimed automatically with a
  `PAVED_OPERATION_LOCK_RECLAIMED` warning naming the previous operation, pid and start
  time. A lock held by a running process still fails with `PAVED_OPERATION_IN_PROGRESS`,
  whose message now names that operation, pid and start time. Locks from another host,
  links and locks holding unexpected files are never reclaimed.
- `PAVED_WORKFLOW_STEP_OUT_OF_RANGE` now gives the exact command to run next, such as
  `paved intent --run <id> --json`, at the start of its remediation and as
  `data.nextCommand`, with the owning step, the requested step and an `abandonCommand`
  in its data. `intent` and `plan` still do not act for another step, since their
  flags would mean something else in its phases.

## [2.29.1] - 2026-11-15

### Fixed

- Source or test changes after verification now reopen implementation before review,
  so the change is tested, verified and independently reviewed again. `paved status`
  warns when an open run reaches review with source that no longer matches verification.

## [2.29.0] - 2026-11-14

### Added

- Workflow verification honors a Check's `applies_to`. When none of the files the run
  changed match it, the check is recorded as `skipped` with the reason, and it is
  neither required nor counted toward completion. Standalone `paved verify` still runs
  every check.
- `PAVED_EVIDENCE_FILE_INVALID` reports an `--evidence` file that is neither Markdown
  nor valid YAML, such as a log, before any phase gate reads it. Previously this showed
  up as `PAVED_WORKFLOW_STATE_INVALID`. `--help` says what `--evidence` takes in each
  phase.

### Fixed

- A `bug` run now completes on its own. The workflow evidence record includes the
  failing regression test recorded at discovery as its `reproduction` artifact, which
  `core.bug` requires. Previously the evidence phase refused every run that had
  reproduced the bug.
- `PAVED_REVIEW_STALE` now rewrites the review brief with the current digests and
  returns the `review` block. When the source digest moved, it explains that files
  written by an editor, build or generator count too.
- Source discovery skips `.idea`, `.vscode`, `.fleet` and `.vs`. An open IDE no longer
  changes the source fingerprint and makes a finished review stale.

## [2.28.0] - 2026-11-13

### Added

- `investigation` workflow (read-only) for questions about the code. Discovery ends with
  an answer document, and each claim in it is labeled observed, inferred or unknown.
  Observed and inferred claims cite `path:line`, `commit <sha>` or `$ command`.
  - Paved checks that cited lines exist and that cited commits resolve.
  - It blocks the run if any source or test file changes.
  - It needs no plan approval.
  - A change the answer recommends starts a new intent.
- `performance` workflow. Discovery requires a baseline measurement record taken before
  any change, and implementation requires an after record taken with the same metric
  and method.
  - Paved compares the sample sets and accepts the improvement only when it clears the
    noise in both.
  - Verification reopens implementation if the code changed after it was measured.
  - Plan approval is required.
- `PerformanceMeasurement` schema (`schemas/performance-measurement.schema.yaml`).
- `investigation` change type. `intent --workflow` and classification decisions offer
  `performance` and `investigation`.
- Quality and runtime check: a workflow without an `implementation` phase may reach only
  read-only Tools, directly or through its skills.
- `paved gardener` reads human corrections already recorded in workflow runs: plans a
  person rejected and blocking review findings a person sent back to implementation.
  They become `correction` observations with the run record as provenance. Review
  findings may name the `rule` they break; when a person chooses to fix them, the run
  keeps the cited rules.
- Gardener proposals for a rule combine its violations and corrections. A rule enforced
  only by the agent or a reviewer with two or more such items is flagged as a promotion
  candidate (`rule_enforcement`) with a stronger recommended layer. Proposals that
  recommend architecture, static analysis or verification carry an
  `adoption_requirement`: the new check must be shown failing on a fixture reproducing a
  recorded mistake before it is adopted.
- `VerificationGuide` frontmatter for app verification guides, and `paved doctor` /
  `paved status` findings when a guide covers features or entry points no longer in the
  feature map, misses user-visible features it does not defer, or was written from
  feature-map documents that have since changed.
- Question triage. Agents classify each question of their own as `observable` (a fact
  they can get by reading or running code) or `preference` (a product, scope, priority
  or taste call), find out observable answers instead of asking, and ask the user only
  about preferences. `paved decision raise` accepts optional `questionKind` and
  `observationBlocker`; the Decision schema gains optional `question_kind` and
  `observation_blocker`, and an observable question without a blocker is refused
  (`PAVED_DECISION_OBSERVATION_REQUIRED`). Approvals and decisions Paved emits are
  unchanged.
- Final run summaries label each substantive claim as observed (naming its evidence),
  inferred or unknown, reusing Project Context's knowledge states.
- Governed delivery after local review. Core Tools `core.change-request.open`
  (high-impact), `core.change-request.status` (read-only) and
  `core.change-request.merge` (destructive, pinned to a head revision) describe change
  requests without naming a service, and the `change-delivery` skill covers opening,
  status, comment triage, bottom-up landing of stacked change requests and merging only
  on an explicit human request.
- Workflow evidence records the change's stable patch fingerprint (`change.patch_id`
  and `change.patch_base`, both optional). Verification and review cover a patch, not a
  commit id, so a rebase that keeps the patch keeps the evidence.
- `paved status --base <ref>` reports `data.delivery`: whether the latest completed
  run's evidence still matches the patch HEAD proposes against that target, and whether
  uncommitted changes would be left out.
- `infrastructure/github` adapter binding the change-request Tools to the GitHub CLI,
  detected from GitHub Actions workflow content.

### Changed

- `profiling` 0.3.0 describes the measurement records of a performance run.
  `backend-performance` and `frontend-performance` 0.1.2 now point to the `performance`
  workflow.
- A workflow gate module can replace a shared phase hook (verification, evidence,
  completion) and build on it.
- The packed runtime no longer carries TypeScript sources under `cli/` that have a
  compiled `cli/build` twin (the runtime only loads the compiled files), except the
  generator runtime source that generated-context provenance hashes. Maintainer-only
  catalogs, Core-authoring templates and the root README, CHANGELOG and SECURITY files are
  also left out. The Claude plugin drops from 511 to about 440 files.
- Agent routing (instructions, hook context and command help) names the new workflows.
  Investigation-only requests use the read-only `investigation` workflow.
- Independent review findings record how far they were proven: asserted, cited,
  reasoned, executed or reproduced. A blocking finding must be executed or reproduced,
  with the command the reviewer ran and the SHA-256 of its output; Paved refuses one with
  weaker proof (`PAVED_REVIEW_FINDING_UNPROVEN`), so the reviewer runs it or records it
  as a note. Records the user already decided on are unaffected. The review brief,
  review document and decision question show each finding's proof, and the
  `change-review` skill (`0.7.0`) pushes every candidate down that ladder and merges
  findings that share a root cause.
- `decisions` skill 0.2.0: triage a question before asking it.
- `gardener` 0.4.0 reads corrections and proposes rule promotions; `app-verification`
  0.2.0 writes guide frontmatter that drift checks read; `change-review` 0.7.0 also names
  the broken `rule` on a finding.
- The feature, bug and refactor workflows point to `change-delivery` after completion
  (guidance only; no phase, gate or approval changed).

## [2.27.0] - 2026-11-13

### Added

- `infrastructure/aws` adapter. It detects AWS CDK, CloudFormation, SAM, Serverless
  Framework and AWS SDK usage from file contents, and ships guidance that routes AWS work
  to the Agent Toolkit for AWS skills and MCP Server when installed. It also adds rules
  against reading secret values into the session and against unconfirmed changes to
  AWS environments, plus suggested `cdk synth`, `sam validate`, `cfn-lint` and
  `cfn-guard` checks.
- `infrastructure.definitions` capability: observed infrastructure-as-code resource
  types and constructs feed the architecture and integrations context.

### Changed

- Source discovery skips generated `cdk.out` and `.aws-sam` directories.

## [2.26.0] - 2026-11-11

### Added

- Implementation checkpoints now save a host-neutral handoff summary, changed paths,
  revision and source/test fingerprint. Workflow results, `status` and supported session
  start hooks surface the handoff and flag stale snapshots for cross-tool resumption.

## [2.25.0] - 2026-11-11

### Added

- The verification registry recognizes project-defined mutation checks and the
  `test-effectiveness` evidence claim they can support. Mutation testing stays optional
  and does not prove production behavior or non-regression.

### Changed

- Feature-development guidance uses a test-first loop when behavior is clear and defers
  lasting test expectations until unresolved behavior has been settled.

## [2.24.0] - 2026-11-03

### Added

- Development guidance now asks agents to choose the smallest complete solution while
  preserving safety and explicit requirements. Review findings state observed behavior,
  impact, correction and consequence. Harness evaluations can compare changed-line counts
  after acceptance criteria pass, and `paved gardener debt` lists tracked, deliberate
  shortcut comments with their revisit conditions without modifying the repository.

## [2.23.0] - 2026-11-02

### Added

- Reusable Core workflow fragments with schema-validated metadata, exact string input
  bindings and composed skill/Tool requirements. Loading rejects unknown references,
  missing or extra bindings, unresolved templates and nested fragments. Active phase
  context exposes bound guidance and composed requirements. Feature workflow `0.5.0`
  adopts context-discovery fragment guidance (ADR 0046).
- Optional per-run autonomy profiles: guided phase-by-phase continuation, balanced
  automatic continuation and autonomous dispatch guidance for ready tasks in an approved
  delegation plan. Creation-time selection overrides workflow defaults and stays fixed
  across classification and resume; mandatory stops, approvals, verification, evidence,
  independent review and host permissions still apply.
- Optional phase-scoped Tool policies with workflow-local definitions and effective actions
  in active phase context. Runtime validation rejects unknown references, conflicting
  actions and denied required Tools before workflow dispatch. Same-action duplicates
  resolve once; deny excludes use, ask requires host approval and allow recommends use
  subject to host permissions. Unspecified Tools retain existing host behavior.
  CLI-owned testing suites and verification Check Tools enforce the active phase's
  policies before invocation; ask suspends automatic delivery for a bounded host-mediated
  acknowledgment without granting host permission. Isolated review briefs carry the
  active review phase's composed guidance and effective policies. Approval requests expose
  only safe capability and invocation summaries: sensitive inputs/defaults and opaque
  implementation arguments never enter the public request or its digest. The acknowledgment
  covers visible parameters; host permissions govern actual execution.

## [2.22.0] - 2026-11-01

### Added

- Opt-in, project-specific automatic plugin/runtime updates through the plugin
  launcher `auto-update configure|status|check`, with a configurable 24-hour default.
  Trusted Claude Code/Codex session-start and prompt hooks run checks deterministically;
  Cursor stays manual. Host refresh preserves installation scope and is throttled
  across projects without starving independent runtime adoption. Busy workflows
  defer, CI/dry-run suppress writes, failures back off, and notify-only reports
  installed inventory without claiming upstream freshness (ADR 0045).

## [2.21.0] - 2026-10-31

### Added

- `paved execute --run <id> --checkpoint --note <part>` records a finished part of a
  multi-part plan while implementation stays open; advancing still starts validation.
- `paved status` reports `PAVED_WORKFLOW_EVIDENCE_STALE` when source or test files
  changed after the latest completed run was verified, so a fix made after review is not
  shipped under the old evidence.
- Workflow phases declare `routing` (`primary`, `subagent` or `cli`, a capacity tier and a
  reasoning effort), and `intent`, `plan` and `execute` return it for the current phase:
  discovery and review go to subagents, planning stays in the primary session at the
  strongest tier, and Paved-run phases are only relayed. `paved delegation capabilities`
  maps the tiers to host models (ADR 0044).

### Changed

- The prompt hook sends the full routing guidance when a session starts or resumes and
  after compaction or clear; each prompt gets a one-line reminder instead of the full text
  (about 1.5 KB to 0.3 KB per prompt). ADR 0044 supersedes ADR 0042.

- Approving a plan reports `PAVED_WORKFLOW_BASELINE_FAILING` right away when the tests
  already fail or cannot reach their environment, naming each testing Tool and its
  evidence, instead of surfacing only at validation after the change is implemented.
- The baseline records which testing Tools failed. A validation failure on a suite now
  separates Tools that started failing since approval from Tools that already failed, and
  `paved test` names every failing Tool of a suite with its working directory.
- `PAVED_TEST_ENVIRONMENT_UNAVAILABLE` names the testing Tool and its working directory.
- A refactor's discovery pins behavior with a passing run of the governed tests; the
  `--evidence` pointer is optional, and a failing or unreachable baseline says which Tools
  failed and how to reclassify the request.
- Approving a plan stops its preview server, and `paved preview wait` returns
  `closed: true` when no preview server is running instead of timing out repeatedly.
- `paved init` asks to run the adopted test commands once, and the testing decision
  explains that commands needing unavailable services block validation.

### Fixed

- The Gardener no longer proposes a "missing verification" workflow fix from the logs the
  testing Tool writes, and proposal problems name the kind of recurring problem.

## [2.20.0] - 2026-10-31

### Changed

- An explicit Paved update request in Claude Code or Codex guides the agent to refresh
  only its own installed marketplace/plugin, discover the new launcher and then update
  the repository. Dry-run and automatic repairs keep host installations unchanged;
  direct CLI updates remain local.

## [2.19.0] - 2026-10-31

### Changed

- Claude Code and Codex receive Paved routing guidance on every prompt in initialized
  repositories, including natural-language development, planning and debugging requests.
  Managed agent instructions reinforce matching-run reuse, scope limits and human plan
  approval; the hook no longer writes temporary session markers.

## [2.18.1] - 2026-10-31

### Fixed

- Claude plugin activation applies the build's dependency changelog normalization
  before integrity verification, so npm-installed documentation does not reject an
  otherwise unchanged runtime. Modified runtime code still blocks activation.

## [2.18.0] - 2026-10-30

### Added

- A curated catalog makes existing adapters, workflows and examples easier to discover.
- Feature plans now scale to the change: bounded work can use a concise plan, while
  broad, ambiguous or high-impact work gets deeper planning. Approval, verification,
  evidence and review remain required.

### Fixed

- Verification proposals no longer execute repository commands during generation,
  feature-map generation no longer requires optional product context, and the adapter
  guide links to the correct template.

## [2.17.1] - 2026-10-30

### Fixed

- Markdown previews render fenced Mermaid diagrams with a version-pinned browser bundle,
  Subresource Integrity and strict security settings. The bundle loads only when a
  document contains a Mermaid diagram.

## [2.17.0] - 2026-10-26

### Added

- A linked Git worktree without its own `.paved/` now uses the main worktree's Paved
  state, while tests, verification, source digests, adapter detection and the run diff
  use the linked worktree's files. `status` reports `stateRoot` and `sourceRoot`, and
  `PAVED_WORKTREE_STATE_IN_MAIN` is now an info diagnostic saying shared state is in use;
  `mainWorktree` is no longer reported. A worktree with its own `.paved/` keeps using it.
- Generated context records the linked worktree it came from (`sourceWorktree` in
  `last-run.json`, `contextWorktrees` in `status`), so changes in another worktree are not
  reported as drift.
- Workflow runs record their linked worktree (`worktree`) and resume only from it;
  `--run` from another checkout fails with `PAVED_WORKFLOW_WORKTREE_MISMATCH`.
- The project command `.paved/runtime/bin/paved` works from a linked worktree and keeps
  working on it.

## [2.16.0] - 2026-10-26

### Fixed

- Source drift in generated project context (a cited file changed, or new relevant
  sources appeared) no longer makes the project `STALE`, so `test`, `intent`, `plan` and
  `execute` keep working during development. `status` reports it as
  `generatedContext: drifted`, and a completed run regenerates the context. Lock, Core,
  generator-input and missing-output problems still block work.
- Regenerating generated context is a recoverable `context-regenerating` effect that a
  user can answer in the conversation instead of authoring an approval file.
- The context repair decision keeps its id while more cited files change, so an answer
  is no longer lost when the findings grow; a regeneration or new evidence still asks
  again. A skipped repair no longer fails `status` once its evidence changes.
- The launcher keeps a version-independent project command at
  `.paved/runtime/bin/paved` that works from non-interactive shells and survives plugin
  updates. Remediation and next-action texts print that command, quoted, so they can be
  pasted as is instead of naming a `paved` that may not exist on `PATH`.
- Tests that fail because a service, container engine or program is unavailable are
  reported as `PAVED_TEST_ENVIRONMENT_UNAVAILABLE` and block validation with
  `PAVED_WORKFLOW_ENVIRONMENT_UNAVAILABLE` without spending attempts. Plan approval
  records a test baseline, and a validation failure on tests that already failed carries
  `PAVED_WORKFLOW_BASELINE_FAILING`.
- In a linked Git worktree without Paved state, `status` finds the main worktree's state
  and reports it (`mainWorktree`, `PAVED_WORKTREE_STATE_IN_MAIN`) with how to share it,
  instead of only suggesting a fresh `init`.

## [2.15.2] - 2026-10-25

### Changed

- The frontend-design skill now asks for concrete visual direction on substantial work,
  checks for choices that lack product-specific rationale, guides clear and actionable
  interface copy, and adds an explicit rendered-result critique.

## [2.15.1] - 2026-10-25

### Changed

- The frontend-design skill now evaluates applicable UX principles, including target
  acquisition, familiar conventions, choice complexity, grouping, and accessible target
  size, while treating them as context-sensitive guidance rather than universal laws.

## [2.15.0] - 2026-10-24

### Added

- Optional task-level harness experiments in approved delegation graphs: one baseline
  and up to two isolated candidates, with equivalent scopes and explicit change rationale.
- A reusable harness-refinement procedure that compares quality before reported cost,
  token use and duration, and treats incomplete comparisons as inconclusive.
- A local paired-run analyzer for task-level harness evaluations, with independent-review
  and acceptance-check requirements before recommending an efficiency variant.

## [2.14.0] - 2026-10-24

### Added

- During initialization, create a project-local app verification skill and feature map
  when repository evidence shows a runnable application or CLI; live evidence is still
  required before the guide is marked ready.

## [2.13.0] - 2026-10-24

### Added

- A schema-validated paired delegation evaluation dataset and CLI analyzer for
  reproducible quality, latency, token, cost and retry comparisons.

## [2.12.1] - 2026-10-24

### Fixed

- Preserve shared-workspace scope violations from failed and recovered attempts, and
  require out-of-scope edits to be restored before retrying.

## [2.12.0] - 2026-10-24

### Added

- Human approval bound to the immutable delegation graph, serialized shared-workspace
  writers, host-reported changed-path checks, interrupted-session recovery, and
  host-specific Claude Code/Codex capability guidance.
- A reproducible paired evaluation protocol comparing sequential and delegated task
  quality, token usage, cost and latency.

## [2.11.0] - 2026-10-23

### Added

- Bounded implementation delegation graphs with task dependencies, write-scope and
  concurrency checks, host-native Claude Code/Codex execution guidance, task-level
  model-capacity policy, and host-reported model, effort and usage records.

## [2.10.0] - 2026-10-23

### Changed

- Feature development guidance now helps agents choose model capacity by task difficulty,
  split independent work across isolated sessions when coordination is worthwhile, and
  keep integration, verification and evidence with the primary agent.

## [2.9.0] - 2026-10-13

### Added

- The Flutter adapter now provides cross-platform implementation guidance for shared
  iOS, Android and Web applications, and feature development loads relevant knowledge
  from the selected technology adapter before implementation.

## [2.8.0] - 2026-10-12

### Added

- `paved execute "<request>"` starts work from a single command. It initializes Paved
  when the repository has none, updates it when its state needs `paved update`, records the request and returns the decisions it needs
  answered. `paved execute --run <id>` then drives the run through context, discovery
  and planning as well, and `--approve` records the user's approval of the plan.
  Nothing is implemented before that approval.

## [2.7.0] - 2026-10-12

### Changed

- The review phase needs findings from a reviewer that did not write the change. Paved
  writes a brief for a subagent with its own context, and the subagent records a
  `ChangeReview` with the digests of the plan, source and evidence it read. A review
  that was not isolated, or that read an older state, is refused. Blocking findings go
  to the user: fixing them reopens implementation, so the fix is tested, verified and
  reviewed again; accepting them keeps them on record.

## [2.6.1] - 2026-10-12

### Changed

- The README now explains why Paved exists and how it is built, and ships in the
  plugins.

## [2.6.0] - 2026-10-12

### Added

- A Check can declare `covers`: further check types a pass also proves, for one suite
  that runs several kinds of test. Evidence records the covered types, completion and
  workflow gaps count them, and a result claiming a type its definition does not
  declare is rejected.

### Changed

- `core.testing.run` 0.1.2, `core.testing.results`, `core.testing.smoke` and
  `core.testing.targeted` 0.1.1 allow up to 3600 seconds, so a project binding can run a
  long suite. Set `timeout_seconds` on the binding to keep a shorter limit.
- An email given to `--answered-by` is stored as a stable pseudonym
  (`person-<digest>`), so versioned decision records do not publish the address.

### Fixed

- A run started before the repository's first commit counts every file as changed,
  instead of finding no changed file once the work is committed.
- Approving an amended plan for a run that is past implementation reopens
  implementation, validation, verification, evidence and review, so the amended plan is
  delivered and reviewed again.
- Each evidence recording writes its own files (`<run>-workflow-2.yaml`, ...), and only
  the evidence in force is checked for integrity. Changed evidence names its file and
  how to recover, and `paved plan --amend` is no longer blocked by it.
- `paved gardener` skips an evidence record that contradicts its own observations,
  naming the file and its problems, instead of stopping the whole analysis.

## [2.5.1] - 2026-10-12

### Fixed

- Testing adoption detects explicitly declared npm `test:*` scripts, including unit,
  integration and end-to-end suites, so development workflows can offer them as governed
  testing commands.
- Tool bindings accept `@` in direct executable paths, as used by some version managers.

## [2.5.0] - 2026-10-12

### Added

- `paved tool add <check-type> [label] [--scope <dir>] -- <command...>` writes a Tool,
  its binding and a Check for one explicit command, adds the Check to the verification
  profile and validates the result in the same call.

### Changed

- `core.testing.run` 0.1.1 declares `text` output: the exit code decides, so an
  ordinary test runner can bind to it without emitting JSON. Implementations that emit
  JSON keep working.

### Fixed

- Answering `amend` or `abandon` on an exhausted phase no longer grants an extra round of
  attempts; only `retry` and an approved amendment do.
- Work confirmed as already done before the run reaches completion with an empty change
  diff instead of blocking the evidence phase.

## [2.4.0] - 2026-10-11

### Added

- `paved execute --auto` delivers an approved plan: tests, verification, workflow
  evidence and completion run on their own until a phase needs the user.
- Paved writes the workflow evidence itself, with the change diff, the authoritative
  checks and a gap for each recommended check type that did not run.
- `paved plan --amend` re-submits an edited plan for approval mid-run; approval restarts
  the failed phase.
- `--abandon` cancels a run on `intent`, `plan` and `execute`; the same request can then
  start a new run.
- Verification detection offers pytest, ruff and mypy (through uv, Poetry or the Python
  module), `go test`/`go vet`, `cargo build`/`cargo test` and Gradle `test`.
- `paved status` reports an unresolved Check, Tool or binding before `execute` reaches
  verification.
- Lifecycle blocks that `paved init` or `paved update` resolve name the command in
  `data.remediation`, and agent commands run it before repeating the original command.

### Changed

- A phase that runs out of attempts asks whether to retry, amend the plan or abandon the
  run instead of failing the run for good.
- A setup problem in testing or verification no longer consumes a phase attempt.
- `implementation` asks whether the approved work already exists instead of failing when
  nothing changed since the run started.
- Review asks for approval in the conversation; the preview is optional.
- A passing testing Tool's stderr is a warning, not an error.

### Fixed

- An override may select a project ToolImplementation of an inherited Tool.
- Verification evidence paths resolve through symlinks, so a project under a symlinked
  directory (macOS `/var`) records valid relative paths.

## [2.3.0] - 2026-10-06

### Added

- `paved workbench start` serves a local dashboard of workflow runs, phases, pending
  decisions and recent Claude Code/Codex hook activity. The loopback-only dashboard is
  read-only; hook activity stays in memory and hooks fail open when it is unavailable.

## [2.2.0] - 2026-10-05

### Changed

- Narrowed all skill and command activation descriptions around the user goal and request
  that should trigger them, with explicit distinctions for nearby skills.
- Expanded `context-discovery` activation to include repository orientation and onboarding
  requests that do not ask for a code change.

## [2.1.0] - 2026-10-05

### Changed

- The plugin's prompt hook adds the Paved routing guidance once per session in each
  repository, instead of on every prompt, and again after the context is compacted or
  cleared ([ADR 0037](docs/decisions/0037-session-scoped-prompt-guidance.md)).
- The `plan` step starts from the run's Intent document and links to it.
- A Core release bumps the plugin version by the same kind of bump, and the plugin's
  major version follows the major version of the runtime it bundles. The next release
  ships the plugin as 2.0.0, matching the 2.0.0 runtime it carries since that release.

### Fixed

- `intent` refuses flags it used to ignore: `--because` without `--workflow` or
  `--recommend`, `--input` before the request is classified, an `--input` that would
  replace the request, and `--workflow`, `--recommend`, `--because` or `--part` on an
  existing run.
- Bug discovery reports why the testing Tool could not run instead of asking for a
  regression test.
- An unreadable run document no longer hides the open runs from `status` or breaks run
  selection; it is named with `PAVED_WORKFLOW_RUN_INVALID`.

## [2.0.0] - 2026-10-04

### Breaking

- Every repository change now goes through three steps over one run: `intent`, `plan`
  and `execute` ([ADR 0036](docs/decisions/0036-intent-plan-execute.md)). Agent commands
  go from fifteen to seven:

  | Before | Now |
  |---|---|
  | `feature`, `fix`, `refactor`, `debug` | `intent` |
  | `plan` (alias of `feature`) | `intent`, then `plan` |
  | `implement`, `review` | `execute` |
  | `test`, `verify` | run inside the steps; CLI subcommands only |
  | `doctor` | `status`; CLI subcommand kept |
  | `gardener` | listed by `execute`; CLI subcommand kept |
  | `init`, `status`, `preview`, `update` | unchanged |

  The `paved feature`, `paved fix`, `paved refactor`, `paved debug`, `paved implement` and
  `paved review` CLI subcommands are removed too.
- The `performance`, `incident` and `release` workflows are removed. Overrides that target
  them fail with `PAVED_OVERRIDE_TARGET_MISSING`. Run performance work as a `refactor` or a
  `feature`.
- `status` shows the diagnostics and repair decisions that `doctor` showed, lists open runs,
  and changes state only when the user answers a repair decision.
- `--approve` is accepted only by `plan`.
- These removals skip the usual deprecation release. See
  [migrating to 2.0](docs/getting-started/migrating-to-2.md).
- A project manifest written by 1.x pins `paved.core` to a 1.x range; change it to `^2.0.0`
  before `update`, which otherwise refuses the new Core with `PAVED_MANIFEST_CORE_INCOMPATIBLE`.

### Added

- `intent` classifies a request as `feature`, `bug` or `refactor` with evidence
  (`--workflow --because`), asks the user when it is uncertain (`--recommend`), and proposes
  a split of a mixed request (`--part`). A step outside its phases names the step to run,
  and with several open runs Paved asks which one.
- Runs record how their workflow was chosen in a `classification` field.
- Each step's result names the documents to review in the preview. `execute` writes a
  review record to `.paved/generated/reviews/<run>.md`, including evidence gaps.
- `execute` lists gardener proposals not reported before when a run completes; they never
  block completion.
- `paved agent update` deletes Paved-generated command and skill files of removed commands.
  Files without the Paved header are left alone.
- `update` rewrites the managed Paved block in `AGENTS.md`, and `status` reports an outdated
  block (`PAVED_AGENTS_BLOCK_OUTDATED`).

### Changed

- Each workflow's gate logic lives in its own handler module, and a test requires every
  gate of every Core workflow to have one.
- The bundled adapters declare compatibility with Core 1 and Core 2 (`^1.0.0 || ^2.0.0`).

## [1.16.1] - 2026-10-02

### Changed

- Reworded the remediation for missing workflow evidence, which Claude's directory
  scan mistook for a credential read.

## [1.16.0] - 2026-10-02

### Changed

- Claude Code installs the plugin from `plugins/claude/paved/`. That copy ships the
  runtime without `node_modules/`, and its `package-lock.json` pins the runtime's
  dependencies. Claude Code installs them, and the launcher checks them with the
  runtime against the same integrity. The plugin now stays within Claude's plugin
  directory limits. Codex and Cursor keep installing `plugins/paved/`
  ([ADR 0035](docs/decisions/0035-host-specific-plugin-directories.md)).
- The plugin launcher moved from `bin/paved.mjs` to `scripts/paved.mjs`.
- The Codex plugin has OpenAI's listing fields: a short description, a logo and a
  composer icon. `npm run package:openai` builds the ZIP for OpenAI's plugin
  directory, without the prompt hook.

## [1.15.3] - 2026-10-02

## [1.15.2] - 2026-10-01

### Added

- The plugin ships a listing icon for Claude's plugin directory.

### Changed

- The plugin ships its `paved-core` runtime unpacked under `runtime/paved-core/`
  instead of as a tarball, so plugin directories can review every file. The launcher
  copies it into `.paved/runtime/` and verifies the copy against a SHA-512 over its
  file digests, without running npm. Projects pinned to an earlier runtime see the
  usual update notice and adopt it with `update`.

## [1.15.1] - 2026-09-30

### Changed

- The preview's document uses the full width between the document list and the
  comments instead of a narrow centered column.

## [1.15.0] - 2026-09-30

### Added

- `paved preview` reviews a folder: every Markdown file in it, with navigation between
  documents and comments on any of them in one review and one `wait` loop.
- Comments show whether the agent received them, is working on them or resolved them;
  `paved preview working` and `paved preview resolve --reply` report it, and the reply
  appears in the browser. When the agent is not watching, the page copies a prompt with
  the pending comments for any agent's terminal.
- `--approve` on executable workflows records the user's conversational approval for
  the current plan digest and resumes the run.

### Changed

- The preview approves nothing and no longer takes `--run`: approvals and
  confirmations are asked in the conversation. `task-specification` and `task-review`
  0.4.0 ask before writing to the tracker and put split tasks in a folder preview.

## [1.14.0] - 2026-09-30

### Changed

- `task-specification` and `task-review` 0.3.0 present every draft and review in
  `paved preview` instead of printing it in the chat: the reply carries the URL and a
  short summary, and the preview's approval is the confirmation to write to the tracker.
  The chat is a fallback only when the user asks or the preview cannot start.

## [1.13.0] - 2026-09-30

### Changed

- `task-specification` 0.2.0 also fills in an existing issue or ticket, including one
  given by link, keeping what its author wrote. Both task skills now use the
  repository's own issue template when there is one (a project addendum still wins),
  offer options instead of guessing when the repository allows several readings, never
  add unsupported content, and may open long drafts in `paved preview`, where approval
  is the confirmation to write to the tracker. The quality bar adds splitting patterns,
  failure-case criteria and a ready-to-implement check.
- The prompt hook routes writing, filling in and reviewing tasks and issues to
  `paved:task-specification` and `paved:task-review`.

## [1.12.0] - 2026-09-30

### Changed

- `paved update` adopts a newer runtime carried by the plugin: it verifies and activates
  it, rewrites `.paved/paved.lock` through the transactional update and keeps the
  previous state for `runtime rollback`. `update --dry-run` reports the runtime it would
  adopt; the same or an older plugin runtime never changes the pin
  ([ADR 0032](docs/decisions/0032-update-adopts-newer-plugin-runtime.md)).

### Fixed

- A runtime upgrade is no longer blocked by the rollback record of the previous
  successful upgrade, so consecutive upgrades work.
- A runtime upgrade works in a fresh clone, where `.paved/runtime/` does not exist yet.
- `paved update` accepts a Core minor within the same stable major (for example 1.10 to
  1.11), as the versioning policy promises; it had applied the `0.x` rule and refused
  every minor. Moving to an older minor or another major still needs a migration.

## [1.11.0] - 2026-09-30

### Added

- A `product` skill category with `task-specification` 0.1.0, which turns a request
  into tracker-ready tasks grounded in the repository (type, description, expected
  result, verifiable acceptance criteria, technical context, steps to reproduce) and
  splits requests too large for one task, and `task-review` 0.1.0, which reviews an
  existing task against the same template and the repository and returns validated
  findings, a verdict and a corrected version. Both write to a tracker only after the
  user confirms the exact text; projects customize the template by extending
  `core.product.task-specification` with an addendum.

### Fixed

- The Markdown preview approves a plan with a single Approve button: it no longer asks
  for the approver's name (the local user running the preview is recorded) and no longer
  fails with "Workflow approval request does not match this version of the plan" when
  the plan is approved before the workflow requests approval for that exact version.
- Preview comments no longer appear to go nowhere: `paved preview wait` records that the
  agent is watching, the page shows whether the agent is following the review and tells
  the reviewer to ask in chat when it is not, and every `wait` result carries a
  `next_action` (a timeout says to wait again instead of ending the turn).

## [1.10.0] - 2026-09-30

### Changed

- `change-review` 0.4.0 reviews against the stated intent in three passes (rules,
  diff, change), separates blocking findings from notes, discards pre-existing,
  tool-caught, silenced and speculative candidates, and validates every blocking
  finding against the code before recording it. Rule findings must quote the rule and
  fall within its scope.
- `security-review` 0.4.0 requires a traced source-to-sink path for every finding and
  keeps untraced hardening ideas as notes.

## [1.9.0] - 2026-09-29

## [1.8.0] - 2026-09-29

### Added

- A shared Codex and Claude Code prompt hook keeps Paved routing guidance available
  on each user turn in initialized repositories. Hook activation follows host trust
  controls and fails open without running Paved commands.

## [1.7.0] - 2026-09-29

### Added

- A Core `frontend-design` skill for frontend changes, activated in feature and bug
  planning/implementation when the interface is affected.

## [1.6.0] - 2026-09-29

### Added

- A versioned `.paved/documents/` workspace for workflow intents, plans, specs, tasks,
  and research. Init scaffolds the document guide; planning commands use the canonical
  plan path for Markdown preview and hash-bound approval.

## [1.5.0] - 2026-09-29

### Added

- Local Markdown preview for plans and specs with selected-text comments, a shared
  Codex/Claude review loop, and browser approval bound to the exact document hash.
  Workflow plans can request approval again after review edits in the same run.

## [1.4.2] - 2026-09-29

### Fixed

- When a runtime update replaces a decision question, init supersedes the old
  pending answer options and presents the current choice instead of leaving a
  stale single-command testing decision in status.

## [1.4.1] - 2026-09-29

### Fixed

- In monorepos, init can adopt every detected module test command and `paved test`
  executes all of them, reporting a failure from any module with per-command evidence.
  Local Maven dependencies run first and install their artifact before consumers test;
  newly adopted verification checks use the same order and lifecycle.

## [1.4.0] - 2026-09-29

### Added

- `paved init` asks which detected test command development workflows run, so
  `feature`, `fix`, `refactor`, `implement` and `test` are available right after init.
- `paved init` writes the managed Paved block to `AGENTS.md` as its layout contract
  declares: it creates the file, appends the block or refreshes only the block, and
  never changes other text. The block no longer cites a nonexistent Core cache path.

### Fixed

- Checks and the testing Tool now inherit the user's toolchain selectors (`JAVA_HOME`,
  `MAVEN_HOME`, `HOME` and similar) and always run with `CI=true`; Maven no longer
  falls back to the newest installed JDK.
- Detected Angular `ng test` checks run once (`--watch=false`, headless Chrome for Karma)
  instead of watching until the timeout, and `ng test` is not offered for a project
  with no spec files. Generated check timeouts are 900 seconds.
- Generators also withhold drafts while the corresponding decision is still open, so
  init never reports proposals for questions it is already asking.

## [1.3.0] - 2026-09-29

### Fixed

- `paved init` asks about every build-enforced Checkstyle module in the same rules
  question instead of leaving per-module rule proposals for manual YAML review, and no
  longer mistakes `checkstyle-suppressions.xml` for the Checkstyle configuration.
- Generators withhold (and remove stale) rule and verification proposals once the
  matching project document exists or the user answered the corresponding decision.
- The release changelog step ships `[Unreleased]` entries under the version being
  released.

## [1.2.0] - 2026-09-29

### Added

- A canonical decision interaction skill that tells agents how to present, relay and
  resume conversational decisions without taking authorship from the user.
- Shared Codex and Claude Code command projections now declare interaction mode,
  decision source and answer channel, and render the same concise answer/resume contract.

### Changed

- `paved update` applies only explicitly registered, deterministic migrations to
  legacy documents in its staged transaction; unknown or ambiguous document versions
  remain blocked.

## [1.1.0] - 2026-09-28

### Changed

- Automatic scoped capability provider resolution for multi-stack repositories.

## [1.0.0] - Unreleased

This is the planned first stable public release. It has not been published or
tagged yet.

### Added

- Shared lifecycle-aware agent command contracts for Codex and Claude Code, with
  structured discovery, command resolution and agent-native command projections.
- Stable `paved/v1` document contracts for Core and Project manifests, locks,
  adapters, capabilities, context, rules, skills, workflows, Tools, verification,
  evidence, generators, provenance and agent integrations.
- A local CLI for `init`, `update`, `generate`, `test`, `verify`, `status`,
  `doctor`, `gardener` and project-local `agent` projections, with structured
  JSON results and explicit exit categories. `test` requires an explicit
  testing Tool and ToolImplementation, and records non-verification evidence.
- Deterministic, evidence-driven project context generation with provenance,
  reviewable proposals, ownership checks and safe regeneration.
- One technology-neutral capability registry and the current Git, Java, Quarkus,
  TypeScript, Angular, Dart, Flutter and PostgreSQL adapters.
- One verification and evidence model with explicit Tool bindings, bounded
  execution, output redaction and lifecycle-aware readiness.
- Project-local Codex and Claude Code skill and command projections from shared
  Core contracts.
- A compiled npm CLI package entrypoint and clean-consumer tarball smoke coverage;
  the package is packable but has not been published.
- Project-local agent bootstrap that verifies package SHA-512 integrity, installs
  under `.paved/runtime/`, pins runtime identity in `.paved/paved.lock`, supports
  offline reuse, and rejects corrupt installed content.
- Durable `feature`, `fix` and `refactor` workflow commands, with plan approval,
  governed test execution, authoritative verification, and evidence gates.
- Native plugin installation for Codex and Claude Code through GitHub-backed
  marketplace distribution from this repository: a generated `plugins/paved/`
  plugin with one skill per command, the shared launcher, and a bundled,
  integrity-pinned `paved-core` runtime that activates offline.
- Launcher `runtime status`, `runtime upgrade` and `runtime rollback`. A different
  runtime is activated only through the Core's transactional update, with the
  previous lock and runtime kept for rollback; legacy locks without a runtime are
  adopted the same way.
- Pre-extraction archive inspection (links, traversal, special bits, unexpected
  executables), stale bootstrap-lock recovery and structured I/O failures.
- Scoped capability provider resolution: in multi-stack repositories, `init`
  resolves each capability per directory from repository evidence instead of
  reporting ambiguity. `capability_providers` also accepts a list of
  `{ path, provider }`. Provider decisions and their provenance are recorded in
  `paved.lock`, and reported by `status` and `agent commands --json`.

### Changed

- `technology/angular` 0.2.0 requires `technology/typescript`, so Angular
  evidence takes precedence over generic TypeScript evidence in the same
  workspace.

### Fixed

- The launcher resolves a nested repository instead of its parent's Paved state,
  compares project paths physically, and passes the resolved project to the
  runtime.
- `init` derives a valid project name from any directory name instead of failing
  schema validation.
- Plugin skills ship the `references/` and `examples/` files their bodies link to.

### Compatibility and limitations

- The Core and document API are at `1.0.0` and `paved/v1`; breaking document API
  changes require a new API version.
- No package has been published to npm, and the plugin is not listed in the
  public Codex or Claude Code plugin directories. It installs from this
  repository as a marketplace source.
- Consumers must review generated proposals and configure an explicit verification
  profile and approved Tool bindings. Initialization does not approve or run checks.
- Automatic schema migrations and executable `paved evidence` and `paved tool`
  command families are not implemented.
- Application code changes and review observations remain agent actions recorded
  in the durable workflow. The runtime enforces phase order, required approval,
  governed testing, verification and evidence before completion.
- Runtime upgrades use artifacts carried by a plugin; there is no registry-side
  release channel yet. `paved update` alone never activates a different runtime.
