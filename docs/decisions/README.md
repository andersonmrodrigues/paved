# Architecture decisions

Significant decisions about the Paved Core, one file each. A decision is changed by
writing a new record that supersedes it, not by editing the old one.

| # | Decision | Status |
|---|---|---|
| [0001](0001-core-vs-project-context.md) | Core vs Project Context | Accepted |
| [0002](0002-adapter-architecture.md) | Adapter architecture | Accepted |
| [0003](0003-composition-and-overrides.md) | Composition and overrides | Accepted; amended by 0012 |
| [0004](0004-generated-vs-human-owned.md) | Generated vs human-owned knowledge | Accepted |
| [0005](0005-verification-evidence-separation.md) | Separating claims from observations | Accepted |
| [0006](0006-versioning-boundaries.md) | Versioning boundaries | Accepted |
| [0007](0007-skill-format.md) | Skill format | Accepted |
| [0008](0008-schema-format.md) | Schema and document format | Accepted |
| [0009](0009-knowledge-states-and-provenance.md) | Knowledge states and provenance | Accepted |
| [0010](0010-machine-readable-dependency-model.md) | Machine-readable dependency model | Accepted |
| [0011](0011-tooling-stack.md) | Tooling stack | Accepted |
| [0012](0012-qualified-references.md) | Qualified references and namespaces | Accepted |
| [0013](0013-generated-artifact-metadata.md) | Generated artifact metadata | Accepted |
| [0014](0014-skill-contract.md) | Skill contract, versioning and composition | Accepted |
| [0015](0015-workflow-contract.md) | Workflow contract, run state and no workflow composition | Accepted |
| [0016](0016-verification-check-and-completion.md) | Check definitions, revision-bound evidence and deterministic completion | Accepted |
| [0017](0017-tool-capability-and-resolution.md) | Capability contracts and implementation resolution | Accepted |
| [0018](0018-tool-safety-and-evidence.md) | Tool safety boundaries and evidence capture | Accepted |
| [0019](0019-source-control-boundary.md) | Source-control capability ownership | Accepted |
| [0020](0020-generator-runtime-and-baselines.md) | Generator runtime and trusted regeneration baselines | Accepted |
| [0021](0021-adapter-capabilities-and-local-resolution.md) | Adapter capabilities and local resolution | Accepted |
| [0022](0022-consumer-lifecycle-and-atomic-local-update.md) | Consumer lifecycle and atomic local update | Accepted |
| [0023](0023-read-only-consumer-gardener.md) | Read-only consumer-scoped Gardener | Accepted |
| [0024](0024-agent-integration-projections.md) | Agent integration projections | Accepted |
| [0025](0025-packaged-runtime-and-workflow-execution.md) | Packaged runtime and executable workflow state | Accepted |
| [0026](0026-native-plugin-distribution.md) | Native plugin distribution and explicit runtime upgrade | Accepted |
| [0027](0027-scoped-capability-provider-resolution.md) | Scoped capability provider resolution | Accepted |
| [0028](0028-conversational-decision-resolution.md) | Conversational decision resolution | Accepted |
| [0029](0029-module-testing-suites.md) | Module testing suites | Accepted |
| [0030](0030-local-markdown-review.md) | Local Markdown review for plans and specs | Accepted |
| [0031](0031-prompt-aware-plugin-hooks.md) | Prompt-aware plugin hooks | Accepted; amended by 0037 |
| [0032](0032-update-adopts-newer-plugin-runtime.md) | Update adopts a newer plugin runtime | Accepted |
| [0033](0033-comment-only-folder-preview.md) | Comment-only preview of files and folders | Accepted |
| [0034](0034-unpacked-plugin-runtime.md) | Unpacked plugin runtime | Accepted; amended by 0035 |
| [0035](0035-host-specific-plugin-directories.md) | Host-specific plugin directories | Accepted |
| [0036](0036-intent-plan-execute.md) | Intent, plan and execute | Accepted |
| [0037](0037-session-scoped-prompt-guidance.md) | Session-scoped prompt guidance | Superseded by 0042 |
| [0038](0038-local-workbench-and-hook-activity.md) | Local workbench and hook activity | Accepted |
| [0039](0039-host-native-task-delegation.md) | Host-native task delegation and model policy | Accepted |
| [0040](0040-task-level-harness-experiments.md) | Task-level harness experiments | Accepted |
| [0041](0041-shared-state-across-worktrees.md) | Shared state across linked worktrees | Accepted |
| [0042](0042-natural-language-routing.md) | Natural-language routing on every prompt | Superseded by 0044 |
| [0043](0043-initiating-host-plugin-update.md) | Plugin update scoped to the initiating host | Accepted |
| [0044](0044-phase-routing-and-token-economy.md) | Phase routing and a one-line prompt reminder | Accepted |
| [0045](0045-authorized-automatic-plugin-updates.md) | Authorized automatic plugin updates | Accepted |
| [0046](0046-bounded-workflow-fragment-composition.md) | Bounded workflow fragment composition | Accepted |
| [0047](0047-investigation-and-performance-workflows.md) | Investigation and performance workflows | Accepted |
| [0048](0048-proven-review-findings.md) | Blocking review findings carry executed proof | Accepted |
| [0049](0049-corrections-feed-the-gardener.md) | Human corrections feed the Gardener; guide drift is a doctor finding | Accepted |
| [0050](0050-governed-change-delivery.md) | Governed change delivery and patch-identity evidence | Accepted |
| [0051](0051-stated-corrections-and-run-less-review.md) | Stated corrections become rule proposals; review works without a run | Accepted |
| [0052](0052-patch-bound-delivery-approval.md) | Patch-bound approval at the delivery boundary | Accepted |
| [0053](0053-adaptive-lanes-and-honest-verification.md) | Adaptive lanes and honest verification | Accepted |
| [0054](0054-offer-paved-in-uninitialized-repositories.md) | Offer Paved in uninitialized repositories | Accepted |
| [0055](0055-route-code-changes-through-execute.md) | Route code changes through execute from session start | Superseded by 0056 |
| [0056](0056-ask-once-per-session-in-initialized-repositories.md) | Ask once per session in initialized repositories | Accepted |
| [0057](0057-audit-timings-and-replayable-mistakes.md) | Codebase audit, check timings and replayable mistakes | Accepted |

## Format

Each record has: Status (`Proposed`, `Accepted`, `Superseded by NNNN`), Date, Context,
Decision, Consequences, Alternatives considered, References. Number records
sequentially; never reuse a number.
