# Property-based regression tests

All 53 bug-fix commits in the Git history were reviewed for a property that would have caught it. Where
one exists, a [fast-check](https://fast-check.dev/) property lives beside the suite that owns
the behavior (as `*.property.test.ts`, or `*.property.e2e.test.ts` when it drives the CLI or a
hook process) and names the fixing commit in a comment above it.

Each property was run against the parent of its fixing commit and failed there. Where the fix
introduced the function under test, the property was run against the pre-fix behavior instead,
extracted from that parent commit; those rows say "extracted".

## New bug found

The `72ff7764` property found a bug that fix left open: `tierFor("valueOf")` (or any other
name inherited from `Object.prototype`) returned a malformed tier instead of throwing. The lookup
now checks own keys only.

## Covered: 19 fixes

| Fix | Bug | Property | Pre-fix counterexample |
|---|---|---|---|
| `f552e455` | The plugin always took a patch bump, so Core 2.0.0 shipped in plugin 1.9.13. | `scripts/release-scripts`: the plugin moves by the Core's bump kind and its major never trails the Core's. | Core `0.0.0`, plugin `0.0.0`, `major` |
| `30351377` | Pending changelog entries were dated under the current version instead of the released one. | `scripts/release-scripts`: every pending entry ships under the released version; history is untouched. | One entry under `## [Unreleased]` |
| `6caf65f8` | Path containment was lexical, so a symbolic link let generators read outside the repository. | `cli/paths`: no path is read whose real location is outside the repository. | `a/file-link.txt/a/..` |
| `ec5e2e35` | Discovery walked past the repository root and adopted a workspace's Paved state. | `cli/paths`: state above the nearest repository root is never adopted. | Repository one level below the workspace |
| `9b538a2b` | `init --dry-run` copied `.env*` files and agent state the generators never read. | `cli/paths`: the dry-run copy holds exactly what generators may read (extracted). | `.env` at the project root |
| `aa8b1e49` | `\b` key matching leaked `GITHUB_TOKEN`-style values and over-redacted `tokenizer`. | `tools/tool-secrets`: every key with a sensitive segment is redacted in all shapes; others are kept. | `secret_github=…`; `tokenizer` |
| `3faf7144` | Tool approval requests spread raw contracts, so secrets and argv reached the request and its hash. | `tools/tool-secrets`: no sensitive input, default or implementation argument is exposed (extracted). | Implementation argv with no inputs |
| `72ff7764` | `tierFor` returned the canonical tier, so callers could weaken later decisions; unknown effects passed. | `decisions/effects`: returned tiers are copies; unknown effects throw. | Mutating `risk` of `record-only`; effect `""` |
| `fe3bb0f5` | `readDecision` trusted hand-edited YAML, including forged `answered_by: agent`. | `decisions/store`: every tampered record is rejected on read and list. | `risk: whatever` |
| `1f3f01f0` | A replaced question left the old pending decision live beside the new one. | `decisions/gate`: exactly one live decision per handler however often its question changes. | Questions `A` then `a` |
| `1711cb7f` | Every human-authored decision was described as irreversible. | `decisions/renderer`: output claims only what the channel guarantees. | A reversible human-authored decision |
| `9fc0e8e6` | Only a script named exactly `test` was offered; `test:unit` and similar were missed. | `decisions/check-detection`: every namespaced test script is offered at its declared level. | `test:0` |
| `1b55ec3b` | Module tests ran alphabetically, before the local modules they depend on. | `decisions/check-detection`: every local dependency is tested first; exactly consumed modules are installed (extracted). | Module `mod-aa` depending on `mod-e` |
| `b8ea7701` | `--because` without a choice and `--input` before classification were silently dropped. | `workflows/runs`: intent never silently ignores a flag. | `--input` after a classified run |
| `1f35fa21` | A repeated request reused a cancelled run; a contradicting `--workflow` was ignored. | `workflows/runs` (same property). | `feature` then `refactor`; cancel then repeat |
| `51606fed` | One unreadable run document hid every open run from status. | `workflows/runs`: status lists every readable run and names every unreadable one. | A run file containing `{}` |
| `68688ba9` | A corrupt decision record made status fail with an internal error. | `workflows/runs`: status reports the corrupt record and keeps its data. | An empty decision file |
| `2edd972b` | The Stop hook compared every branch with the default branch. | `integrations/lifecycle-hook`: the base is the branch the work was cut from. | Branch cut from `staging` |
| `1e810d4f` | stdin chunks were decoded one by one, corrupting a multibyte character split across chunks. | `integrations/lifecycle-hook`: the project is found for any UTF-8 path, wherever stdin splits it. | `projeto-ç` split mid-character (ASCII paths pass pre-fix) |

## Not covered: 34 fixes

**Already exhaustive or deterministic tests (7).** A property would restate them.
`9475f7ac`, `a527b850`, `9c75ce50`, `62b33aca` and `23f69c8c` harden enum and schema parity
tests that already enumerate every value. `e3f82ca8` and `b1fd823e` (Tool policy enforcement)
are covered by tests parameterized over every workflow kind, phase and allow/ask/deny action.

**Platform races (1).** `2fa6c603` (macOS reports `EPERM` for an exited, unreaped process
group) has a deterministic regression test. Random inputs cannot reproduce the OS race.

**Wording, UI and documentation (11).** No input space to generate.
`79808ec6` and `7368c673` reworded text an external scanner flagged. `f8a9d68f`, `b1e59d60`
and `185957a2` are preview layout, approval UX and Mermaid rendering in the browser. `a008bb6e`
and `4755f635` change which diagnostic is shown. `800b212b` exposes extra phase context.
`5394f25a` and `1885f56e` change skill and guidance content. `16d027b8` only updates test
fixtures.

**Release and packaging plumbing (3).** `12fb5bb3` and `12218566` fixed the Bash release
script, which is checked by version-consistency tests. The `release-versions.mjs` helper that
`12fb5bb3` added is covered above. `4e2d1f1b` widened adapter manifest ranges for Core 2, a
fixed data set that tests already enumerate.

**Expressible, but not written yet (12, plus the uncovered halves of 2 covered fixes).** Each needs a fixture larger than one property
justifies today. These are good next candidates:

| Fix | Candidate property |
|---|---|
| `a409ba8e` | The bootstrap's dependency copy and `packRuntime` normalize to the same tree for any `CHANGELOG.md` casing and placement. |
| `ec6f74d7` | Any check that binds a sensitive Tool input to argv is blocked before spawn. Declared output formats round-trip. |
| `b1deb1c6` | A check's environment always holds the toolchain selectors and never holds anything outside the allowlist. |
| `a0e4a8a1` | Delegation scope violations only accumulate across retries. |
| `94d16317` | Any change to any file under a digested Core path changes `hashLocalCore`. |
| `bac181bf` | `status`, `doctor` and `update` report a finding, never an internal error, for any `AGENTS.md` that is a symbolic link, unreadable or malformed. |
| `250d8789`, `9b538a2b` (hash half), `8a64a284` | Update and dry-run planning agree with a real run for any generator lock state. |
| `80948328` | Source drift alone never marks a project `STALE`; integrity problems always do. |
| `abc6566c` | Regeneration leaves no orphaned generated Feature for any change to the feature map. |
| `30351377` (Checkstyle half) | Every build-enforced Checkstyle module, and never the suppressions file, gets one decision option. |
| `056f2ed5`, `6da35b51` | Bug runs always complete once their gates pass. These are broad workflow changes and need a model of the run state machine first. |

Coverage counts each commit once. `9b538a2b` and `30351377` appear in both tables because only
one half of each fix is covered. `16947f10` matches a search for "fix" but only adds tests, so it
is not counted.
