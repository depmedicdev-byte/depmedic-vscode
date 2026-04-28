# Changelog

## 0.2.0 - 2026-04-28

- Bundled ci-doctor upgraded to 0.5.0 -> two new rules visible inline:
  `docker-no-pin` (security) and `service-no-healthcheck` (cost).
- No setting changes. No breaking changes.

## 0.1.0 - 2026-04-28

Initial release.

- Inline VS Code Diagnostics for `.github/workflows/*.yml`.
- Bundled `ci-doctor` engine (no external runtime needed; works offline).
- 14 ci-doctor rules surface as Diagnostics with rule-id and docs link.
- Per-rule docs Code Action (free).
- Per-rule autofix Code Action (Pro): `missing-timeout`,
  `missing-concurrency`, `token-permissions`, `artifact-no-expiration`,
  `missing-fetch-depth`.
- Settings: `depmedic.run`, `depmedic.disable`, `depmedic.proLicenseKey`.
- Commands: `Scan workspace`, `Scan file`, `Apply safe autofixes (Pro)`,
  `Open Cursor Rules Pack (Pro)`, `Set Pro license key`.
