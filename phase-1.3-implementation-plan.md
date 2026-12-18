# Phase 1.3 — Implementation Plan

**Date:** 2026-12-18  
**Status:** In Progress — D14 capability matrix approved by the owner on 2026-12-18; command mapping recorded in [the Phase 1.3 matrix](./phase-1.3-command-permission-matrix.md)
**Specification:** [Phase 1.3 Feature Specification](./phase-1.3-feature-specification.md)  
**Decision baseline:** [Phase 1.2C Owner Decision Record](./phase-1.2c-owner-decision-record.md)  
**Scope:** Windows Desktop, single-business, local-first ERP. Legacy and Production changes are excluded because no specific scope was supplied. Production migration/cutover remains gated by Development reconciliation and rollback evidence.

## Summary

Deliver the approved Option C Order model and the local-first ERP workflows in risk-ordered increments. Establish test isolation first, then backup/restore safety, master data and inventory, POS/Repair, administration/reporting, offline printing, and Development-clone reconciliation. Each task carries one or more `REQ-XXX` IDs from the Feature Specification. The owner authorized scoped implementation and approved the D14 capability matrix on 2026-12-18. Enforce the mapped grants in Rust and do not add any permission to `OWNER`.

**Execution boundary:** Do not launch the Tauri UI or test against a real, Development-clone, Legacy, or Production database without separate approval. Source changes and isolated temporary-file tests are in scope. Legacy and Production remain unchanged.

## Technical Context

**Language/Version:** Rust 2021, TypeScript, React; exact installed toolchain versions must be captured when the implementation environment is available.  
**Primary Dependencies:** Tauri 2, rusqlite/SQLite, Vitest, existing Express/Prisma/MySQL source as a read-only behavior reference.  
**Storage:** Local SQLite; current migrations `001_initial_schema.sql` and `002_security_data_safety.sql`, plus the approved Option C model, are inputs to a versioned migration design.  
**Testing:** Rust unit/integration tests, frontend Vitest tests, and Windows Tauri runtime acceptance against isolated Development data.  
**Target Platform:** Windows Desktop only.  
**Performance Goals:** No numeric latency/throughput target was approved; preserve responsive completion of the listed user journeys and record measured results during acceptance rather than inventing a threshold.  
**Constraints:** No grants beyond the approved D14 matrix; no automatic `OWNER` grants; no fabricated payment/invoice records; no direct stock balance writes; no Production migration/cutover or Legacy changes without a separately stated target/action scope and all applicable gates.

## Constitution Check

No `constitution.md` was found in the repository. This plan therefore checks against the explicit approved project constraints:

| Principle | Result | Evidence / guard |
|---|---|---|
| Single-business ERP, Windows Desktop only | Pass | REQ-001; no business/branch selection work is planned |
| Local-first business operations | Pass | REQ-035/041; HTTP must not be a desktop runtime fallback |
| Rust-side authorization | In progress | REQ-008/009/039; current commands are guarded and tested; planned commands are mapped and must be guarded before exposure |
| Preserve data and Legacy until gates pass | Pass | REQ-037/038/043; clone-only rehearsal and rollback evidence precede cutover |
| No fabricated financial evidence | Pass | REQ-026/027; Paid remains a state, not a tender transaction |
| Immutable inventory audit trail | Pass | REQ-014–017/024/025; reversals reference original movements |
| Owner-approved scope only | Pass with gate | D14 approved; exact Legacy/Production scope remains unresolved |

## Applied Guidelines

- **Guideline lookup:** No top-level Express-to-Tauri/Rust migration guideline was available in the loaded guideline catalog.
- **Rules used:** Treat Phase 1.1 and Phase 1.2A/1.2B as source-backed architecture evidence; preserve approved decisions; enforce the D14 command matrix and keep Legacy/Production actions as explicit gates.
- **References:** [Express-to-Tauri Audit](./express-to-tauri-migration-audit.md), [Tauri Migration Plan](./tauri-migration-implementation-plan.md), [Order Schema Comparison](./phase-1.2a-order-schema-comparison.md), [Business Rules](./phase-1.2b-business-rules.md), [Owner Decision Record](./phase-1.2c-owner-decision-record.md).

## Implementation Steps

No project topology artifact exists, so no G-group labels are assigned. Plan items follow the feature stories and preserve prerequisite order.

### Phase 1 — Setup and foundational gates

#### Step 1.1 — Approve command-level permission matrix
- **Requirements:** REQ-008, REQ-009, REQ-039
- **Design inputs:** Owner-approved D14 role capability matrix and [Phase 1.3 command mapping](./phase-1.3-command-permission-matrix.md); no new `OWNER` grant.
- **Description:** Map every current and planned Tauri command to the owner-approved D14 capability grants and exact permission codes. Record deny behavior and preserve existing `OWNER` permissions without adding new grants.
- **Acceptance:** Every protected command has one approved permission mapping; `OWNER` receives no implicit grant; unresolved commands are marked blocked rather than default-allowed.

#### Step 1.2 — Establish safe validation and test infrastructure
- **Requirements:** REQ-034, REQ-039, REQ-040, REQ-042, REQ-043
- **Design inputs:** Existing Rust/Vitest tests; runtime capability findings below.
- **Description:** Make Rust/frontend test commands repeatable, use isolated SQLite test files, define test cleanup, and identify the approved Development clone location before any clone access.
- **Acceptance:** Unit/integration tests cannot point at Production by default; every test records the database target; no clone is read or modified until its path and identity are verified.

#### Step 1.3 — Enforce desktop/offline boundary
- **Requirements:** REQ-001, REQ-035, REQ-041, REQ-043
- **Design inputs:** Frontend API call-site inventory and Tauri command inventory in Phase 1.1.
- **Description:** Define the supported local desktop workflow boundary and ensure HTTP-only endpoints are classified as Legacy-only or replaced by local operations.
- **Acceptance:** The in-scope command/UI matrix identifies every desktop workflow and its local path; no desktop workflow uses remote HTTP as a silent fallback.

### Phase 2 — User Story 1: Local authentication and Rust RBAC

#### Step 2.1 — Implement local credential and account lifecycle
- **Requirements:** REQ-002, REQ-003, REQ-004, REQ-005, REQ-006
- **Design inputs:** Existing `auth.rs`, `lib.rs`, SQLite user/role migrations, approved recovery separation.
- **Description:** Preserve/complete local bootstrap, login/logout, Argon2id verification, account activation, last-Admin protection, and healthy-database Recovery Key password recovery.
- **Acceptance:** No default master credential or bypass exists; password recovery cannot invoke restore; account state is auditable.

#### Step 2.2 — Apply approved Rust-side permissions
- **Requirements:** REQ-008, REQ-009, REQ-039
- **Design inputs:** Approved Step 1.1 permission matrix.
- **Description:** Apply permission guards to every protected Tauri command and test direct invocation for each role/permission pairing.
- **Acceptance:** Unauthorized calls fail before data writes; frontend-only restrictions are not relied upon; no automatic `OWNER` grant exists.

### Phase 3 — User Story 5: Backup, restore, and emergency recovery

#### Step 3.1 — Implement WAL-safe backup and validation
- **Requirements:** REQ-030, REQ-042
- **Design inputs:** Existing `backup.rs`, `database.rs`, manifest/schema-version contract, attachment handling.
- **Description:** Create consistent backups and validate manifest, digest, schema version, SQLite integrity, foreign keys, and attachment inventory.
- **Acceptance:** A valid backup verifies; each invalid component is rejected with a specific error; backup schema requirements are versioned with database migrations.

#### Step 3.2 — Implement Admin-only staged normal restore
- **Requirements:** REQ-007, REQ-031, REQ-040, REQ-042
- **Design inputs:** Restore authorization and safe replacement requirements.
- **Description:** Stage candidate restore, take a safety snapshot when possible, validate before replacement, and roll back on any failure.
- **Acceptance:** Non-Admin restore is denied; injected restore failures leave the pre-restore database usable; audit evidence is retained.

#### Step 3.3 — Implement controlled offline emergency restore
- **Requirements:** REQ-006, REQ-032, REQ-033
- **Design inputs:** Missing/Corrupt state detection, Windows Local Administrator verification, authentication-state invariants.
- **Description:** Restrict emergency restore to a missing/corrupt database; validate backup/attachments; write sidecar audit before replacement and SQLite audit after success; restore accounts from the backup and require fresh login.
- **Acceptance:** Emergency restore cannot create an Admin, change role/permission/password, or use a Recovery Key; failure rolls back when possible.

#### Step 3.4 — Verify restore acceptance scenarios on a Development clone
- **Requirements:** REQ-034, REQ-040, REQ-042
- **Design inputs:** DB Missing, DB Corrupt, Backup Invalid, Attachment Missing, Restore Failure, Rollback.
- **Description:** Execute the six required failure/rollback scenarios plus a successful restore and post-restart authentication check in a Windows Tauri runtime.
- **Acceptance:** Every case has captured evidence and the expected outcome; no Production or Legacy data is used.

### Phase 4 — User Story 2: Master data and product foundation

#### Step 4.1 — Design and add versioned Option C schema
- **Requirements:** REQ-010–013, REQ-018–020, REQ-022, REQ-038
- **Design inputs:** Approved D1–D4, D12–D13; current migrations 001–002; backup manifest/schema contract.
- **Description:** Add the Order sales aggregate and optional one-to-one Repair extension, required constraints/indices, precise money/quantity columns, and migration/back-up manifest changes. Preserve existing Repair records pending D15 mapping.
- **Acceptance:** Foreign keys and uniqueness match approved cardinality; migration is non-destructive; backup validation recognizes the new schema version.

#### Step 4.2 — Complete customer and vehicle local workflows
- **Requirements:** REQ-010–012, REQ-039
- **Design inputs:** `customers.ts`, `vehicles.ts`, existing customer/vehicle Tauri commands, Frontend DTOs.
- **Description:** Implement local list/search/detail/create/update/link behavior, optional customer linkage, normalization, and Rust authorization; align Rust/Frontend DTO contracts.
- **Acceptance:** API parity cases pass locally; duplicate normalized identifiers are rejected; every write is permission-checked and audited.

#### Step 4.3 — Complete products and ledger-derived availability
- **Requirements:** REQ-013, REQ-014, REQ-039
- **Design inputs:** `products.ts`, product DTOs, product and stock tables.
- **Description:** Implement local product list/detail/create/update/delete-or-approved-archive behavior and report current availability from the ledger.
- **Acceptance:** Product changes do not directly mutate stock; historical references remain intact; permission checks cover every write.

### Phase 5 — User Story 4: Inventory ledger

#### Step 5.1 — Implement movement repository and invariants
- **Requirements:** REQ-014, REQ-015, REQ-017, REQ-022, REQ-040
- **Design inputs:** Approved movement source rules, fixed quantity scale, idempotency and reversal requirements.
- **Description:** Implement immutable movements, typed source/effect keys, actor attribution, exact reversal links, and ledger balance queries using fixed-precision quantities.
- **Acceptance:** Repeated effects cannot duplicate; movements cannot be edited/deleted; balance equals the signed ledger sum.

#### Step 5.2 — Implement atomic stock issue, return, and reversal flows
- **Requirements:** REQ-016, REQ-017, REQ-024, REQ-025, REQ-040
- **Design inputs:** Approved stock trigger matrix and Order/Repair ownership.
- **Description:** Aggregate product demand before writes; atomically update status, movement, and audit; reverse only original movements for cancellation/unpay.
- **Acceptance:** Insufficient stock or any write failure leaves no partial movement/status/audit mutation; no shared Order/Repair line posts twice.

### Phase 6 — User Story 3: Order, Repair, POS, and payment state

#### Step 6.1 — Implement Order/Repair repositories and contracts
- **Requirements:** REQ-018–020, REQ-022, REQ-038
- **Design inputs:** Approved Option C and cardinality; Legacy Order/OrderItem field mapping.
- **Description:** Implement Order identity and billable items as canonical sale data; implement optional Repair linkage and non-billed operational details without duplicate totals.
- **Acceptance:** One Order has at most one Repair; each new Repair has exactly one Order; DTO contract tests preserve field meaning.

#### Step 6.2 — Implement calculation, discount, and money rules
- **Requirements:** REQ-021, REQ-022
- **Design inputs:** Approved satang, two-decimal quantity, half-up line rounding, discount persistence, no-VAT rule.
- **Description:** Implement authoritative product price lookup, custom-line price validation, persisted discount, deterministic line rounding, and total floor.
- **Acceptance:** Every specified boundary case produces exact integer satang totals; results are compared with Legacy Decimal behavior before parity sign-off.

#### Step 6.3 — Implement status machine and state-only payment operations
- **Requirements:** REQ-023–027, REQ-039, REQ-040
- **Design inputs:** Approved transition graph, stock triggers, empty-order rule, Legacy Payment architecture decision.
- **Description:** Enforce allowed transitions, separate `mark_paid`/`unpay` from generic status updates, preserve credit due date/status behavior, and do not write tender/payment/invoice records.
- **Acceptance:** Invalid transitions and empty payment are rejected; paid/unpay status behavior is auditable; movements are consistent with Step 5.

#### Step 6.4 — Wire local POS, Orders, Repair, and receivables UI
- **Requirements:** REQ-018–027, REQ-035, REQ-039
- **Design inputs:** Existing POS/Order pages and approved Rust command contracts.
- **Description:** Replace desktop HTTP call sites with typed Tauri commands and present only valid role/status actions.
- **Acceptance:** Critical POS and repair journeys work with network disconnected; no frontend path bypasses Rust authorization or invokes remote HTTP.

### Phase 7 — User Story 6: Expenses, reports, and dashboard

#### Step 7.1 — Implement local expense workflows
- **Requirements:** REQ-028, REQ-039, REQ-040
- **Design inputs:** `expenses.ts`, Expense DTOs, role/permission matrix.
- **Description:** Implement expense list/create/delete behavior with date, amount, actor, audit, and authorization rules.
- **Acceptance:** Invalid amount/date is rejected; unauthorized changes fail; persisted expense appears in filtered reads.

#### Step 7.2 — Implement local reports and dashboard
- **Requirements:** REQ-029, REQ-035, REQ-039
- **Design inputs:** `reports.ts`, `dashboard.ts`, `expenses.ts`, approved Order source and status definitions.
- **Description:** Implement summary, dashboard, receivables, and P&L calculations against the canonical Order source with explicit time boundaries.
- **Acceptance:** Controlled fixtures produce expected totals and category/date series; no Repair/Order double counting occurs.

### Phase 8 — User Story 7: Offline operation and local printing

#### Step 8.1 — Remove HTTP dependencies from desktop workflows
- **Requirements:** REQ-035, REQ-041, REQ-043
- **Design inputs:** Frontend API call-site inventory; Google OAuth remains Legacy-only.
- **Description:** Replace or exclude each in-scope Axios/HTTP call site; keep Legacy-only web flows isolated and prevent silent remote fallback in Tauri.
- **Acceptance:** Network-disabled acceptance succeeds for in-scope workflows; code-level inventory shows no active HTTP business call site in the desktop path.

#### Step 8.2 — Implement local Windows receipt printing
- **Requirements:** REQ-036
- **Design inputs:** Existing receipt DTO/print behavior and Windows Tauri runtime.
- **Description:** Implement a local Windows print path, receipt formatting, and explicit device/driver/paper/connection errors; do not depend on Express Print Server.
- **Acceptance:** Receipt is printed or a specific recoverable printer error is shown in Windows acceptance.

### Phase 9 — User Story 8: Development data migration and reconciliation

#### Step 9.1 — Rehearse approved mappings and reconciliation on a Development clone
- **Requirements:** REQ-037, REQ-038, REQ-042, REQ-043
- **Design inputs:** Approved mapping rules, source constraints, clone identity, rollback/snapshot plan.
- **Description:** Generate a source-to-target mapping, duplicate report, reconciliation totals, unresolved-record report, and rollback evidence. Do not infer sale/payment/customer data.
- **Acceptance:** Every migrated record is traceable; every mismatch is reported; rollback restores the pre-rehearsal clone; no Production/Legacy writes occur.

### Phase 10 — Final Windows acceptance and release gates

#### Step 10.1 — Verify P1 journeys and release evidence
- **Requirements:** REQ-034, REQ-039–043
- **Design inputs:** Approved spec, task evidence, runtime-validation strategy, migration/backup results.
- **Description:** Run full Windows Tauri acceptance, command/role matrix, offline checks, all restore scenarios, reconciliation, and rollback review.
- **Acceptance:** Every P1 scenario passes with evidence; all required release gates pass; unresolved blockers are reported and Production remains blocked otherwise.

## Task Breakdown

The complete T-ID breakdown with task dependencies, exact files, source anchors, acceptance criteria, and tests is in [Phase 1.3 Implementation Task Breakdown](./phase-1.3-implementation-task-breakdown.md). The same file is the executable task list for this plan; tasks remain unchecked until their implementation and required verification are complete.

## Project Structure

```text
frontend/
  src/
    lib/                         # local typed Tauri adapters; no HTTP fallback
    pages/                       # existing React workflows wired to local commands
    types/                       # frontend command/domain DTO contracts
  src-tauri/
    src/
      auth.rs                    # local identity, sessions, permission enforcement
      backup.rs                  # backup, validation, normal/emergency restore
      database.rs                # connection, WAL, versioned migrations
      domains/
        customers/
        vehicles/
        products/
        inventory/
        orders/
        expenses/
        reports/
        dashboard/
        printing/
    migrations/                  # additive/versioned SQLite changes after approval
backend/                          # Legacy behavioral reference; no changes without scoped approval
```

## Testing Strategy

### Test tiers and primary stack

- **appType:** Windows desktop app with React UI in Tauri WebView and Rust/SQLite backend.
- **Critical user journeys:**
  1. Login → direct command authorization → denied write causes no data change.
  2. Create/find Customer/Vehicle/Product → create Order → issue stock exactly once → mark Paid/unpay.
  3. Create and verify backup → restore → close/reopen new binary → authenticate from restored state.
  4. Emergency restore for missing/corrupt DB → verify no auth/role changes and correct rollback/audit.
  5. Run supported workflows offline → print locally → reconcile Development-clone data.
- **primaryValidationStack:** Rust unit tests + file-backed temporary SQLite integration tests; frontend Vitest component tests; full Tauri Windows runtime acceptance against an isolated Development clone. Native Tauri UI acceptance is mandatory; unit tests do not substitute for it.
- **infra-tier:** SQLite bundled/in-process with a unique temporary database per test → no Docker fallback required for the local data tier. Development-clone migration rehearsal uses a separately identified copy only.
- **browser/UI tier:** Native Windows Tauri runtime acceptance is required. No Playwright suite or Tauri UI automation harness was discovered; choose/provision an approved harness before claiming automated UI coverage. Do not substitute browser tests for real Tauri acceptance.
- **Environment requirements:** Windows; supported WebView2 runtime; Node.js/npm for Vitest and frontend build; Rust/Cargo for Rust tests and Tauri build; access to an identified Development clone for migration/restore acceptance; approved local printer or test printer for print acceptance.
- **Known gaps at planning time:** Docker, Node.js/npm, Cargo, and rustc are unavailable in the current session. A WebView2 registry probe at one key did not find an entry and is not conclusive. No baseline tests or UI automation were run during this documentation task. Playwright/Tauri automation and the Development clone path remain to be verified in the actual Windows test environment.
- **Test data strategy:** Use unique temporary file-backed SQLite databases and synthetic fixtures for unit/integration tests; use a read-only verified copy of the explicitly designated Development clone for data rehearsals; attach a run ID to generated artifacts; clean only test-owned files. Never point tests at Production. Do not assume pre-existing data.
- **Legacy test assets:** Backend Vitest includes `backend/src/__tests__/orderService.test.ts`; frontend Vitest includes component/store tests. Keep these as behavior references and preserve/update frontend unit tests where applicable; add Rust parity tests for migrated behavior. No browser E2E suite was discovered.
- **Acceptance criteria:** Every implementation task runs its module-level tests and reports pass/fail/skip counts. Full acceptance requires all P1 Windows journeys above, the six restore cases in REQ-034, per-command RBAC evidence, zero unauthorized writes, and reconciliation/rollback evidence.
- **Validation review expectations:** Confirm the tested binary matches the current source, verified database path is a Development clone, each command/role case is covered, no HTTP fallback remains, and reports distinguish automated tests from interactive Windows evidence.

### Current test command inventory

| Area | Existing command/evidence | Planning action |
|---|---|---|
| Frontend | `package.json` has Vitest and tests but no `test` script | Add `test: vitest run` in an approved implementation task; do not add dependencies unless a missing-tool failure requires it |
| Backend Legacy | `npm test` (`vitest run`) | Preserve as read-only behavior reference unless separately scoped |
| Rust/Tauri | `cargo test --manifest-path frontend/src-tauri/Cargo.toml` | Run after Rust toolchain is available |
| Windows runtime | Tauri dev/build scripts in `frontend/package.json` | Build and test a fresh binary only after the test DB path is verified |

## Requirement Mapping

| REQ ID | Description | Plan Items | Implementation Evidence |
|---|---|---|---|
| REQ-001 | One business, no branches | 1.3 | `frontend/src-tauri/src/lib.rs`; app navigation/context |
| REQ-002 | Multiple local accounts | 2.1 | `frontend/src-tauri/src/auth.rs`; user-management commands |
| REQ-003 | Argon2id password verification | 2.1 | `frontend/src-tauri/src/auth.rs`; Rust auth tests |
| REQ-004 | Explicit safe bootstrap, no default secret | 2.1 | `auth.rs`, `lib.rs`; bootstrap tests |
| REQ-005 | Last Admin protection and audit | 2.1 | `auth.rs`, audit repository; account lifecycle tests |
| REQ-006 | Recovery Key isolated from restore | 2.1, 3.3 | `auth.rs`, `backup.rs`; recovery/restore negative tests |
| REQ-007 | Admin-only normal restore | 3.2 | `backup.rs`, `lib.rs`; role denial tests |
| REQ-008 | Rust-side authorization | 1.1, 2.2 | Tauri command handlers and permission tests |
| REQ-009 | No unapproved grants / no implicit OWNER | 1.1, 2.2 | Approved permission map, role seed and command matrix |
| REQ-010 | Customer management and unique phone | 4.2 | Customer commands/repository; customer contract tests |
| REQ-011 | Vehicle operations and optional Customer | 4.2 | Vehicle commands/repository; Vehicle DTO contract tests |
| REQ-012 | Normalized unique plate and duplicate reporting | 4.1, 4.2, 9.1 | Migration constraints, duplicate report, vehicle tests |
| REQ-013 | Product management | 4.3 | Product domain commands/repository and UI tests |
| REQ-014 | Ledger-derived stock balance | 4.3, 5.1 | Inventory repository and balance tests |
| REQ-015 | Immutable movements | 5.1 | Movement repository and mutation-denial tests |
| REQ-016 | Aggregate preflight and all-or-none issue | 5.2 | Inventory service and shortage/rollback tests |
| REQ-017 | Canonical source and idempotency | 5.1, 5.2 | Movement source/effect key and retry tests |
| REQ-018 | Order owns sale amounts and lines | 4.1, 6.1 | Versioned Order migration, Order repository |
| REQ-019 | 0..1 Repair per Order; Repair has one parent | 4.1, 6.1 | Foreign-key/unique constraints and relation tests |
| REQ-020 | Repair references billable items; non-billed details excluded from sales | 6.1 | Order/Repair DTOs and report tests |
| REQ-021 | Authoritative price, discount, no implicit VAT | 6.2 | Order calculation service and parity tests |
| REQ-022 | Integer satang and fixed quantity rounding | 4.1, 6.2 | Money/quantity domain types and boundary tests |
| REQ-023 | Approved status graph and dedicated mark-paid | 6.3 | Order service/commands and transition matrix tests |
| REQ-024 | Stock issue triggers by Repair/POS mode | 5.2, 6.3 | Order/inventory transaction tests |
| REQ-025 | Lock edits after issue; exact reversal | 5.2, 6.3 | Item commands, reversal repository and tests |
| REQ-026 | Empty Order rejected; Paid is state only | 6.3 | Payment-state command and empty-order tests |
| REQ-027 | InvoicePending without fabricated records | 6.3 | Order persistence and payment/document tests |
| REQ-028 | Expense CRUD with validation/actor | 7.1 | Expense commands/repository and tests |
| REQ-029 | Reports/Dashboard formulas and date boundaries | 7.2 | Reports/dashboard domains and fixture-based tests |
| REQ-030 | WAL-safe backup/manifest/hash/integrity | 3.1 | `backup.rs`, backup validation tests |
| REQ-031 | Staged normal restore and rollback | 3.2 | `backup.rs`, fault-injection restore tests |
| REQ-032 | Controlled emergency restore guards | 3.3 | `backup.rs`, Windows-admin and state tests |
| REQ-033 | Restore identity/auth reset and audit | 3.3 | Sidecar/SQLite audit and post-restore login tests |
| REQ-034 | Six Development-clone restore cases | 3.4, 10.1 | Windows acceptance evidence and restore test reports |
| REQ-035 | No HTTP dependency/fallback for desktop | 1.3, 8.1 | Frontend API call-site inventory and offline tests |
| REQ-036 | Local Windows printing | 8.2 | Printing command/service and Windows print evidence |
| REQ-037 | Preserve and reconcile source data | 9.1 | Mapping/reconciliation report and rollback evidence |
| REQ-038 | Traceable source IDs/counts/totals | 4.1, 9.1 | Migration provenance and reconciliation output |
| REQ-039 | Zero unauthorized writes | 1.1, 2.2, 10.1 | Command/role matrix and database assertions |
| REQ-040 | Atomic failure behavior | 3.2, 5.2, 10.1 | Transaction/fault-injection tests |
| REQ-041 | Network-independent local workflows | 1.3, 8.1 | Offline Windows acceptance report |
| REQ-042 | Reproducible Development-clone evidence | 1.2, 3.4, 9.1 | Clone identity, schema version, test and reconciliation reports |
| REQ-043 | Legacy/Production gates | 1.1, 9.1, 10.1 | Scope approval record and release gate report |

## Complexity Tracking

No Constitution Check violation is proposed. Additional domains/layers are justified by the approved security boundary and ledger invariants; no unrelated abstraction or service is proposed.
