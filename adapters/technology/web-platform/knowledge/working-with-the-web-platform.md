# Working with the web platform

Use this guidance when a change touches browser-facing HTML, CSS or client-side
JavaScript: pages, components, styles, forms, client-side performance, accessibility or
browser security. Skip it for backend code, build tooling, tests and infrastructure. The
repository decides which framework, design system and browsers apply. Detection looks for a browser framework or
Vite in `package.json`. A repository of plain HTML files without one of those
dependencies is not detected, and selecting the adapter there is rejected as
undetected. This adapter only says how to find current platform guidance and how to choose between a native feature
and a fallback.

## Where web platform knowledge comes from

Browsers ship features faster than training data or this guidance can follow, so prefer
live, versioned sources over memory:

- If the Modern Web Guidance skill (`modern-web-guidance`) is installed, follow it at the
  start of the change. Run one focused `search` per capability, `retrieve` the matching
  guides, and check the result against them before finishing.
- If the skill is not installed but network access is allowed, the same CLI works
  directly. Ask for approval for the exact command prefix, never bare `npx`:

  ```sh
  npx -y modern-web-guidance@latest search "<2-5 word capability>"
  npx -y modern-web-guidance@latest retrieve "<guide-id>"
  ```

- If neither is available, say so once, suggest installing Modern Web Guidance, and cite
  MDN or the feature's web-features entry for any compatibility claim. Record an
  unconfirmed compatibility detail as an unknown instead of presenting it as fact.

The guides use plain HTML, CSS and JavaScript. Adapt them to the project's framework
without dropping the native feature.

## Browser support policy

Whether a feature needs a fallback depends on the browsers the project supports
(`adapter-web-platform.compatibility.follow-browser-support-policy`).

- Look for a recorded policy in the project context, AGENTS.md or CLAUDE.md, for example
  `Browser support: Baseline Widely available; newly available features only with
  feature detection and a fallback of at most 20 lines and no new dependency.`
- When none exists, use Baseline Widely available as the working default, and propose a
  one-line policy to the user. Ask in particular when the project targets a restricted
  runtime (Electron, Tauri, a webview, a kiosk browser), excludes specific browsers, or
  the choice between a native feature and a polyfill is close. Record the confirmed
  policy in the project context so later sessions do not ask again.
- For a policy written as `Baseline YYYY`, a feature qualifies when its Baseline date is
  in or before that year.

## Modernizing existing code

Run the legacy pattern scan only when the user asks for a broad modernization or audit,
not for a change to a specific feature:

```sh
npx -y modern-web-guidance@latest legacy-scan <path> --json
```

Treat its output as candidates, not results. It covers only part of the guidance corpus,
exits successfully whether or not it finds anything, and reports fallbacks, vendor code
and lookalikes that are correct as they are. Check each finding against its
`keepWhen` / `dropWhen` rubric, report the ones that hold, and modernize only when asked.
Do not record a clean scan as verification that the interface is modern, accessible or
correct.

## Tests and verification

- Follow the repository's Paved verification profile. Browser behavior is verified by
  the project's end-to-end, accessibility or visual checks, or by inspecting the
  rendered page. Reading the code is not enough.
- Check keyboard operation, visible focus, both light and dark color schemes when the
  interface supports them, and reduced-motion behavior for changed interactions.
- Record a browser, device class or assistive technology that was not checked as a
  verification gap.
