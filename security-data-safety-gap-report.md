# Security & Data Safety Sprint — Source Review and Migration Gap Report

**Review date:** 2026-12-18  
**Review type:** Read-only source review; no application launch, UI test, database access, migration, or legacy-system modification.

## Executive status

| Area | Status | Evidence-based summary |
|---|---|---|
| Local authentication and recovery | **Implemented; unit-tested** | Argon2id hashes, one-time Recovery Key rotation, in-memory sessions, progressive rate limits, and audited auth actions are present. Windows runtime behavior is unverified. |
| Rust RBAC | **Implemented for exposed Tauri commands only** | User/account and backup permissions are checked in Rust; customer and vehicle commands also check permissions. It does not cover the still-HTTP-backed ERP modules. |
| SQLite schema/migrations | **In Progress** | Versioned schema setup and additive security migration exist. No MySQL-to-SQLite data migration or reconciliation was found. |
| Backup/restore | **Implemented; unit-tested, E2E pending** | WAL-safe snapshot, manifest and attachment checks, safety snapshots, and rollback paths exist. Windows Tauri flows and OS elevation are not verified. |
| Legacy feature parity | **Blocked / incomplete** | Most active ERP operations still call Express over HTTP; corresponding Rust commands are absent. |
| Production release | **Not Ready** | Desktop integration, data migration, parity, and restore acceptance evidence are missing. |

The prior automated baseline recorded **18/18 Rust tests**, **80/80 frontend tests**, Rust formatting, and the production frontend build as passing. This review did not rerun them.

## Findings

### P0 — Tauri authentication does not cover all ERP data operations

The frontend switches only customer search/create and vehicle search to Tauri. Product, POS/order, reporting, expense, dashboard, customer-detail, and vehicle-detail operations still use Axios/HTTP in [`api.ts`](./frontend/src/lib/api.ts#L24). The Tauri handler currently exposes authentication, customer/vehicle, and backup commands in [`lib.rs`](./frontend/src-tauri/src/lib.rs#L778).

The Express app mounts the API router without visible authentication middleware in [`index.ts`](./backend/src/index.ts#L33); the operational route handlers also do not perform local-user/Rust permission checks. Consequently:

- The Windows app is not yet offline-capable for core operations.
- Local Rust RBAC does not enforce access to those HTTP-backed modules.
- The UI’s authenticated state is not proof that every operation is authorized by Rust.

**Required before release:** migrate each required module to Tauri commands and enforce permissions in Rust, or formally retain a secured backend architecture. The approved desktop-only direction requires the former. Do not remove the legacy backend until parity and data migration are accepted.

### P0 — No legacy MySQL-to-SQLite data migration or reconciliation was found

The SQLite [`001_initial_schema.sql`](./frontend/src-tauri/migrations/001_initial_schema.sql) creates the local schema; [`002_security_data_safety.sql`](./frontend/src-tauri/migrations/002_security_data_safety.sql) adds security tables, roles, permissions, and backup metadata. The legacy [`run-migration.js`](./backend/prisma/run-migration.js) is a Cloud SQL/MySQL DDL script; it alters existing MySQL tables and does not export rows into SQLite.

No source was found that maps/imports legacy customers, vehicles, products, orders, expenses, account data, identifiers, statuses, decimal currency values, or attachments into SQLite, nor a reconciliation report. The SQLite schema also models `repair_orders`/satang amounts differently from Prisma’s `Order`/decimal amounts.

**Required before cutover:** document source-to-target mappings, implement an approved migration on a Development clone, reconcile row counts and financial totals, and retain rollback evidence. Production and legacy systems remain untouched.

### P1 — Existing legacy users can reach a migration dead end

`status()` reports `legacyAccountMigrationRequired` when users exist without an active `ADMIN` or Recovery Key ([`auth.rs`](./frontend/src-tauri/src/auth.rs#L184)). In that state, `bootstrap_admin` rejects setup when any user row already exists ([`auth.rs`](./frontend/src-tauri/src/auth.rs#L221)). Role mapping requires `users.manage` ([`auth.rs`](./frontend/src-tauri/src/auth.rs#L621)), but no offline migration command or UI path was found to grant the first authorized mapper.

For a database in this state, the UI can explain that migration is required but cannot complete it. This preserves the no-backdoor rule, but leaves access and explicit role mapping unresolved.

**Required before adopting such a database:** define and approve a separate, auditable migration procedure that does not use Recovery Key or Emergency Restore to create/promote an Admin. Test it on a clone.

### P1 — Missing-database detection depends on a marker stored beside the database

The marker path is derived from the database path, and the app treats a missing DB as an emergency-restore case only when that marker exists ([`lib.rs`](./frontend/src-tauri/src/lib.rs#L54), [`lib.rs`](./frontend/src-tauri/src/lib.rs#L58)). If both the database and marker are lost together, startup follows first-run initialization instead of forcing Emergency Restore.

**Required before release:** distinguish a genuinely new profile from loss of an initialized database using state that survives database-file loss, then test both ordinary DB deletion and profile-loss cases without touching Production.

### P1 — Legacy uniqueness and input-validation behavior is not preserved

The Prisma model declares `Customer.phone` and `Vehicle.licensePlate` unique ([`schema.prisma`](./backend/prisma/schema.prisma#L14), [`schema.prisma`](./backend/prisma/schema.prisma#L23)). SQLite has only non-unique indexes for customer phone and vehicle plate ([`001_initial_schema.sql`](./frontend/src-tauri/migrations/001_initial_schema.sql#L86), [`001_initial_schema.sql`](./frontend/src-tauri/migrations/001_initial_schema.sql#L105)); the Tauri create commands do not reproduce the legacy duplicate checks or Zod input validation ([`lib.rs`](./frontend/src-tauri/src/lib.rs#L312), [`lib.rs`](./frontend/src-tauri/src/lib.rs#L463)).

This permits duplicate phone numbers/plates and accepts less-validated customer/vehicle input than the current API.

**Required before parity:** agree on uniqueness rules (including plate/province semantics), add constraints/indexes and backend validation, and test conflicts against migrated data.

### P1 — Emergency restore rollback remains a Windows integration risk

The emergency command opens the restored database and then invokes rollback on validation/audit/sidecar failures ([`lib.rs`](./frontend/src-tauri/src/lib.rs#L653)). The restored `Connection` remains in scope on those failure branches. Existing rollback tests exercise file helpers, not the full Tauri command while SQLite handles are open ([`backup.rs`](./frontend/src-tauri/src/backup.rs#L1482)).

This is **not confirmed as a failure**, but Windows file replacement/rollback behavior is unverified. A failure during post-install validation or auditing must restore the prior DB, WAL/SHM, and attachments reliably.

**Required before marking Complete:** add command-level tests or otherwise prove the connection is closed before rollback, and run the mandated Missing, Corrupt, Invalid Backup, Missing Attachment, Restore Failure, and Rollback cases in the authorized Windows Development-clone workflow.

### P2 — SQLite index coverage is sparse

The initial schema defines only three explicit indexes: customer phone, vehicle plate/province, and stock movement lookup ([`001_initial_schema.sql`](./frontend/src-tauri/migrations/001_initial_schema.sql#L86)). SQLite does not automatically index child foreign-key columns. Several frequently joined or checked references—such as repair-order/customer/vehicle and invoice/payment relations—have no dedicated index in this schema.

This is primarily a scale/query-performance and referential-check cost concern, not evidence of broken foreign-key enforcement. Review query plans and add indexes where expected access patterns require them.

### P2 — SHA-256 detects changes but does not authenticate backup origin

The package validates manifest, database, and attachment SHA-256 values in [`backup.rs`](./frontend/src-tauri/src/backup.rs#L690). Because the manifest checksum is stored alongside the package, an actor able to rewrite the package can recompute the checksums. Treat this as corruption/tamper detection, not a signed proof of origin. If protection against a maliciously rewritten backup is required, define a separate signing/key-management requirement; do not reuse the Admin Recovery Key.

## Positive implementation evidence

- Argon2id-backed password and Recovery Key hashing, one-time key rotation, login/recovery rate limits, audit events, and last-active-Admin protection are implemented in [`auth.rs`](./frontend/src-tauri/src/auth.rs#L194).
- Rust permission checks exist for the currently exposed customer, vehicle, account, and backup commands ([`lib.rs`](./frontend/src-tauri/src/lib.rs#L263), [`lib.rs`](./frontend/src-tauri/src/lib.rs#L514)).
- Migration 002 is applied transactionally through the versioned runner, and the migration tests cover foreign keys and preservation of `OWNER` ([`database.rs`](./frontend/src-tauri/src/database.rs#L14)).
- Backup creation uses SQLite’s online backup API; package validation checks schema, SQLite integrity, foreign keys, attachments, and checksums ([`backup.rs`](./frontend/src-tauri/src/backup.rs#L148), [`backup.rs`](./frontend/src-tauri/src/backup.rs#L800)).
- Normal restore is Admin-only and clears the local session after success; Emergency Restore is gated by Windows Local Administrator checking, restricted to Missing/Corrupt states, writes a sidecar, and clears the session after success ([`lib.rs`](./frontend/src-tauri/src/lib.rs#L587), [`lib.rs`](./frontend/src-tauri/src/lib.rs#L606)).

## Acceptance gaps before real testing

1. Define the legacy MySQL-to-SQLite migration and reconciliation plan before any cutover.
2. Resolve legacy-user first-admin mapping without a backdoor.
3. Close the HTTP/Rust RBAC and offline-parity gap for all in-scope modules.
4. Preserve uniqueness and validation rules in SQLite commands.
5. Make missing-database detection robust to loss of the adjacent marker.
6. Prove Emergency Restore rollback behavior in the full Windows command path.
7. Inspect query plans and add needed FK indexes.
8. Only after approval, run the real Tauri tests against the verified Development DB clone; do not infer them from unit tests.

## Overall conclusion

**Automated tests passed; the security/data-safety code is partly implemented; migration parity and reconciliation are incomplete; Desktop integration and Emergency Restore E2E remain blocked/pending. Production release is not ready.**
