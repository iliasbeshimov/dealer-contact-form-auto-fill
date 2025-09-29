# Repository Guidelines

## Project Structure & Module Organization
- `manifest.json` defines Chrome permissions, entry points, and action UI.
- `background.js` runs the service worker logic, while `content.js` detects forms and delegates filling to `form-filler.js`.
- Popup UI lives in `popup.html` and `popup.js`; shared assets are stored in the `icons/` directory.
- Use `example-contact-us-page.html` for local smoke checks; keep demo assets lightweight and up to date with real dealer patterns.

## Build, Test, and Development Commands
- No bundler is required; load the folder directly via `chrome://extensions` → "Load unpacked" during development.
- Package updates with `zip -r build/dealer-autofill.zip . -x 'build/*'` to generate a Chrome Web Store-ready archive.
- Reload the extension from the extensions page whenever you modify background or content scripts to pick up changes.

## Coding Style & Naming Conventions
- JavaScript uses ES2020 syntax with 4-space indentation, semicolons, and single quotes (see `background.js`).
- Prefer `const`/`let` over `var`, camelCase for functions and variables, and PascalCase only for constructor-like helpers such as `FormFiller`.
- Keep modules focused: background handles lifecycle, content scripts observe the DOM, and form filler owns field heuristics.
- Document non-obvious selector logic with short comments and keep console logging behind `debugMode` flags.

## Testing Guidelines
- Manual testing is the norm: load the extension, open `example-contact-us-page.html`, and trigger "AutoFill Contact Form" from the toolbar and context menu.
- Verify badge state, notifications, and activity logging in `chrome://extensions` → "service worker" console.
- When shipping dealer-specific fixes, capture a before/after screenshot or screencast and note the dealer URL.

## Commit & Pull Request Guidelines
- Follow concise, imperative commit messages (e.g., `Add activity log trimming`).
- Each PR should include: summary bullet list, testing notes ("Manually tested on example page"), and screenshots for popup changes.
- Reference Trello/Jira tickets or GitHub issues in the PR description when applicable, and request review before merging.

## Security & Configuration Tips
- Ensure new storage keys live under `chrome.storage.local` and respect the existing `settings` schema.
- Avoid adding host permissions without documenting why; keep the extension scoped to dealer contact flows.
- Scrub customer data from logs and example assets before committing.
