# Migration Incomplete

## Status definitions

- **Complete** — implementation exists and the relevant check passed.
- **Implemented, Not Verified** — implementation exists, but its runtime behavior has not been exercised.
- **In Progress** — only part of the feature or migration is implemented.
- **Pending** — implementation has not started.
- **Blocked** — cannot be completed until an external decision or prerequisite is provided.

## Complete

- Existing React frontend production build passed with Node 20.20.2 (`npm run build`).
- Existing frontend landing page returned HTTP 200 in runtime validation.
- Rust/Tauri backend passed `cargo check` with the Windows MSVC toolchain.
- SQLite migration test passed: schema initializes, one default business is seeded, and foreign keys are enabled (`cargo test`; 1 test passed).

## Implemented, Not Verified

- Tauri 2 configuration, Windows app metadata, capabilities, and Rust command bridge exist under `frontend/src-tauri`.
- SQLite schema and seed defaults cover the ERP foundation, but the schema has not had comprehensive integrity, upgrade, or business-rule testing.
- Customer and vehicle Tauri commands compile; they have not been exercised through a running desktop app.
- Backup creation, verification, and restore commands are implemented but unverified. Code review found direct database-file copy while WAL is enabled and restore replacing files while the app connection remains open; treat backup/restore as unsafe until redesigned and tested.
- `frontend/src/lib/api.ts` routes only customer search/create and vehicle search through Tauri in desktop mode; the remaining functions still use the HTTP API.

## In Progress

- Migrating the existing web/API feature set to local SQLite and Tauri commands.
- Establishing the SQLite schema foundation from the blueprint; this is not yet a production-ready or fully validated database migration.

## Pending

- Repair workflow, quotations, purchase orders, inventory operations, invoices, payments, VAT documents, expenses/P&L, and reports in the Tauri backend.
- Multi-user authentication, password handling, role/permission enforcement, and audit coverage.
- Frontend migration for the remaining API calls and removal of web/API fallbacks.
- Backup/restore user interface and end-to-end restore verification.
- Printing/hardware integration validation and Windows installer packaging.
- MySQL-to-SQLite data migration and data reconciliation.
- Removing Express, Prisma, MySQL, Docker, and Cloud Run only after target parity and cutover checks pass.

## Blocked

- Production tax documents cannot be finalized until the business supplies/confirms its registered legal name, tax ID, registered address/branch details, applicable VAT rate by effective date, and document requirements. The prototype must not treat placeholder business data or a sample tax rate as verified production values.
- Runtime-validation test coverage is not green: the captured source baseline and the latest run both fail the existing Vitest setup before all suites can be collected (`TypeError: Cannot read properties of undefined (reading 'on')`; 5 suites reported failed). An individual POS test also exposed missing `BusinessProvider` setup. A standalone POS cart-store run passed 28 tests. These are existing validation defects, not evidence that the migrated desktop features pass.

## Latest evidence

- Repository comparison and domain-by-domain findings: `migration-gap-audit.md`
- Runtime-validation plan: `frontend/.tsupgrader/runtime-validation/eval-plan.json`
- Latest persisted runtime-validation result: `frontend/.tsupgrader/runtime-validation/standalone-result.json`
- The latest runtime-validation run passed frontend build and landing-page HTTP probe; `frontend-tests-pass` failed as described above.
- Tauri validation run: `cargo check` passed; `cargo test` passed 1 database migration test.

**Overall:** Foundation Complete; Feature Migration In Progress; Cutover Pending. This is not yet a complete ERP replacement or production-ready desktop release.
