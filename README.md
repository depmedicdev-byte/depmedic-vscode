# depmedic - GitHub Actions linter (ci-doctor) for VS Code & Cursor

Inline lint for `.github/workflows/*.yml`. 14 cost / security / hygiene
rules from [`ci-doctor`](https://www.npmjs.com/package/ci-doctor),
surfaced as native VS Code Diagnostics. Squiggle, hover, jump-to-rule.

## What it does

- Activates on YAML files inside `.github/workflows/`.
- Runs the bundled `ci-doctor` engine on save (default), on change, or
  manually via `depmedic: Scan current workflow file`.
- Each finding becomes a Diagnostic: severity, line/column, rule id,
  one-line explanation, link to `rules.html` for the rule's full docs.
- Code Actions:
  - **Free**: open the docs page for the rule under the cursor.
  - **Pro**: per-rule autofix (5 safe rules to start - `missing-timeout`,
    `missing-concurrency`, `token-permissions`, `artifact-no-expiration`,
    `missing-fetch-depth`). Pro license unlocks the bundled
    [Cursor Rules Pack](https://depmedicdev-byte.github.io/cursor-rules-pack.html).

## Install

- VS Code Marketplace: search "depmedic". (Listing pending publish.)
- Cursor: search "depmedic" in Extensions. Cursor pulls from Open VSX,
  see the sister listing under publisher `depmedic`.
- Manual: download the `.vsix` from
  <https://depmedicdev-byte.github.io/downloads/depmedic-vscode-0.1.0.vsix>
  and `code --install-extension depmedic-vscode-0.1.0.vsix`.

## Pricing

- **Free**: lint, diagnostics, jump-to-docs.
- **Pro ($5/mo)**: per-rule autofix code actions + access to the
  Cursor Rules Pack v2. Same license as
  <https://buy.polar.sh/polar_cl_SUzmX5RCQCV8MJV3dDEBFMu3MGWu2WQhzZ1s02ZhK09>.
  Paste the license key into VS Code Settings -> `depmedic.proLicenseKey`.
  Validation hits the `depmedic-license` Cloudflare Worker once and
  caches for 24 hours.

## Configuration

| Setting                    | Default   | What it does                                                  |
| -------------------------- | --------- | ------------------------------------------------------------- |
| `depmedic.run`             | `onSave`  | When to scan: `onSave` / `onChange` / `manual`.               |
| `depmedic.disable`         | `[]`      | Rule ids to ignore.                                           |
| `depmedic.proLicenseKey`   | `""`      | Polar license key for Pro features.                           |

## Privacy

- No telemetry.
- The lint engine runs entirely locally (bundled).
- The only outbound request is the optional license validation when
  `depmedic.proLicenseKey` is set.

## Build from source

```bash
npm install
npm run build      # writes src/ci-doctor-bundled.js + out/extension.js
npm run package    # writes depmedic-vscode-<version>.vsix
```

## License

MIT. Source: <https://github.com/depmedicdev-byte/depmedic-vscode>.
