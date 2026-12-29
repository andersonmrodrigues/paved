# Low-value code

Code is low-value when removing it changes nothing anyone relies on. A match with a
category below is a candidate, not a finding: it becomes one only after the search for
proof of need comes back empty.

## Tests

| Category | How to recognize it |
|---|---|
| Cannot fail | No assertion, an assertion on a constant, or an error swallowed before the assertion |
| Tests its own double | The asserted value was put there by the test's own stub |
| Repeats the type checker | Asserts only what the compiler or schema already rejects |
| Tests a dependency | Exercises a library or framework, not a decision made in this repository |
| Guards an absence | Asserts that removed behavior stays removed, with no rule or incident behind it |
| Copies the implementation | Recomputes the result with the same steps, so both are wrong together |

## Code

| Category | How to recognize it |
|---|---|
| Unused | No caller, export user, configuration entry or loader reaches it |
| Pass-through | A function, class or module that only forwards to another and adds no meaning |
| Impossible case | Handles a state that a type, schema or earlier check already excludes |
| Expired compatibility | Supports a version, format or flag that no supported consumer uses |
| Unrequested flexibility | An option, parameter or extension point that only ever has one value |
| Repeated logic | The same decision written in several places that must change together |
| Hidden error | A catch that turns a failure into a default with no reason given |

## Comments

| Category | How to recognize it |
|---|---|
| Restates the code | Says what the next line does, not why |
| Narrates the edit | Describes how the code came to be; that belongs in history |
| Outdated | Contradicts the code beside it |

## Proof of need

Look for each of these before keeping a finding, and record which ones you checked:

- direct callers and importers, tests excluded: code only its own test uses is not used;
- entry points, scripts, build steps and scheduled jobs;
- configuration, templates and data files that name it as text;
- names built at run time: reflection, registries, dependency injection, dynamic loading;
- users outside the repository: a published interface, a stored format, another service;
- a project rule, decision record, comment or commit message that explains it.

For a test, also ask whether it ever caught a real defect: a linked issue, or a commit that
fixed code because the test failed. One that did stays, however plain it looks.
