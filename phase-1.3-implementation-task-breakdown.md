# Phase 1.3 — Implementation Task Breakdown

**Status:** In Progress — T001–T008 and T010–T011 complete with passing checks; T009 and T012 onward/release gates remain pending
**Feature Specification:** [Phase 1.3 Feature Specification](./phase-1.3-feature-specification.md)  
**Implementation Plan:** [Phase 1.3 Implementation Plan](./phase-1.3-implementation-plan.md)  
**Decision baseline:** [Phase 1.2C Owner Decision Record](./phase-1.2c-owner-decision-record.md)

## Execution Rules

- D14 capability grants are owner-approved and mapped in [the Phase 1.3 command permission matrix](./phase-1.3-command-permission-matrix.md); enforce them in Rust and do not add grants to `OWNER`.
- Do not launch the Tauri UI or test against real, Development-clone, Legacy, or Production databases without separate approval. Use isolated temporary SQLite files only for local tests in this scope.
- Do not change Legacy or Production; exact scope was not provided. Production migration/cutover and Legacy removal stay blocked by D15 gates.
- Each task runs its targeted tests and reports pass/fail/skip counts. A task is not complete if a required test fails or its environment is unavailable.
- `[Source:]` identifies Legacy behavior to preserve or consciously diverge from; it does not authorize editing Legacy files.
- The owner authorized implementation and approved D14 on 2026-12-18. Do not extend the approved matrix or bypass Rust-side checks.

## Tasks

### Phase 1 — Setup and foundational gates

- [x] T001 [Plan:1.1] Produce the complete Tauri command-to-permission matrix for ADMIN, MANAGER, and EMPLOYEE in `phase-1.3-command-permission-matrix.md`; record exact permission codes, denial behavior, and owner approval; do not grant any new permission to `OWNER` [REQ: REQ-008, REQ-009, REQ-039]
  - **Depends on:** Owner approval of the D14 capability matrix, received 2026-12-18.
  - **Acceptance / verification:** Every protected current/planned command appears once; the owner-approved matrix is recorded; no grant is added to `OWNER`. T001 records policy only; permission seeding/enforcement occurs in dependent implementation tasks.

- [x] T002 [Plan:1.2] Establish repeatable Rust and frontend test commands and isolated SQLite test helpers using `frontend/package.json`, the existing Cargo test target, and test support; verify the approved Development clone identity/path before any data access [REQ: REQ-034, REQ-039, REQ-040, REQ-042, REQ-043]
  - **Depends on:** None.
  - **Acceptance / verification:** Frontend has a canonical Vitest script; Rust tests use unique temporary file-backed databases; tests fail closed if configured with a Production path; report actual toolchain availability.

- [x] T003 [Plan:1.3] Inventory every active desktop HTTP call site and define local/Legacy-only disposition in `frontend/src/lib/api.ts` and module adapters [Source: backend/src/routes/index.ts, frontend/src/lib/api.ts] [REQ: REQ-001, REQ-035, REQ-041, REQ-043]
  - **Depends on:** T002.
  - **Acceptance / verification:** All 32 reviewed routes are classified; Google OAuth remains Legacy-only; each in-scope desktop workflow has a local-command destination or an explicit blocked status; no call site is silently declared migrated without a caller.

#### T003 route and call-site disposition

The audit's 32 Express routes are accounted for below. The Axios request interceptor rejects every HTTP request in Tauri with its method and URL; browser/web-preview requests retain the existing HTTP behavior. Existing Tauri `invoke` branches remain local. The separate HTTP print hook has an explicit Tauri guard. No new Rust command or permission grant was added.

| Express route | Frontend call site / evidence | Tauri disposition |
|---|---|---|
| `GET /api/auth/google` | `SignupPage.tsx`; page is not mounted by current `App.tsx` | Legacy-only OAuth; not a Tauri auth path |
| `GET /api/auth/google/callback` | OAuth provider callback; no frontend call site | Legacy-only |
| `GET /api/customers` | `CustomersPage.tsx` → `getCustomerList` | Local `search_customers`; list summary remains partial (no legacy totals/server pagination) |
| `GET /api/customers/search` | `SearchBar.tsx`, `POSDashboard.tsx` → `searchCustomers` | Local `search_customers` |
| `GET /api/customers/:id` | `CustomerDetailPage.tsx` → `getCustomerDetail` | Blocked pending local detail command |
| `POST /api/customers` | `CustomersPage.tsx` → `createCustomer` | Local `create_customer` |
| `GET /api/vehicles/search` | `SearchBar.tsx`, `POSDashboard.tsx` → `searchVehicles` | Local `search_vehicles` |
| `GET /api/vehicles/:id` | `getVehicle` wrapper; no active caller found | Blocked; no current UI call site or local detail command |
| `POST /api/vehicles` | `VehicleRegistrationModal.tsx` → `createVehicle` | Blocked pending local wiring; existing `create_vehicle` is guarded by approved `vehicles.write` |
| `PATCH /api/vehicles/:id/link` | No frontend wrapper/call site found | No current UI call site; HTTP is blocked in Tauri |
| `GET /api/products` | POS, order, product, AirCon and Sound screens → `getProducts` | Blocked pending local product query |
| `GET /api/products/:id` | No frontend wrapper/call site found | No current UI call site; HTTP is blocked in Tauri |
| `POST /api/products` | `ProductsPage.tsx` → `createProduct` | Blocked pending local product command |
| `PUT /api/products/:id` | `ProductsPage.tsx` → `updateProduct` | Blocked pending local product command |
| `DELETE /api/products/:id` | `ProductsPage.tsx` → `deleteProduct` | Blocked pending local product command |
| `GET /api/orders` | Orders, receivables and order-list UI → `getOrders` | Blocked pending local order query |
| `GET /api/orders/:id` | `OrderDetailPage.tsx` → `getOrder` | Blocked pending local order detail command |
| `POST /api/orders/submit` | `POSDashboard.tsx`, `CheckoutModal.tsx` → `submitBill` | Blocked pending local POS command |
| `POST /api/orders` | `createOrder` wrapper; no active caller found | Blocked; no current UI call site or local command |
| `PATCH /api/orders/:id/status` | Orders, POS and order detail screens → `updateOrderStatus` | Blocked pending local state-transition command |
| `POST /api/orders/:id/items` | `OrderDetailPage.tsx` → `addOrderItem` | Blocked pending local order-item command |
| `DELETE /api/orders/:id/items/:itemId` | `OrderDetailPage.tsx` → `removeOrderItem` | Blocked pending local order-item command |
| `DELETE /api/orders/:id` | No frontend wrapper/call site found | No current UI call site; HTTP is blocked in Tauri |
| `POST /api/orders/:id/pay` | Checkout and order detail screens → `processPayment` | Blocked pending local state-only mark-paid command |
| `POST /api/orders/:id/unpay` | `OrderDetailPage.tsx` → `unpayOrder` | Blocked pending local state-only unpay command |
| `POST /api/hardware/print` | `usePrinter.ts`; no component caller found | Legacy-only HTTP print server; hook now explicitly rejects calls in Tauri |
| `GET /api/reports/summary` | `ReportsPage.tsx` → `getReportSummary` | Blocked pending local reports command |
| `GET /api/dashboard` | `Dashboard.tsx`, `Sidebar.tsx` → `getDashboard` | Blocked pending local dashboard command |
| `GET /api/expenses` | `ExpensesPage.tsx` → `getExpenses` | Blocked pending local expenses command |
| `POST /api/expenses` | `ExpensesPage.tsx` → `createExpense` | Blocked pending local expenses command |
| `DELETE /api/expenses/:id` | `ExpensesPage.tsx` → `deleteExpense` | Blocked pending local expenses command |
| `GET /api/expenses/summary` | `ExpensesPage.tsx` → `getPnlSummary` | Blocked pending local P&L command |

`DesktopHttpBlockedError` is surfaced by existing request error handling. These blocked workflows are not represented as migrated; their Rust commands remain future work. The route list and no-call-site findings are anchored to the read-only inventory in `express-to-tauri-migration-audit.md`.

### Phase 2 — User Story 1: Local authentication and Rust RBAC

- [x] T004 [US1] [Plan:2.1] Complete local bootstrap, Argon2id credential handling, login/logout, account activation, last-Admin protection, and healthy-database Recovery Key handling in `frontend/src-tauri/src/auth.rs`, `frontend/src-tauri/src/lib.rs`, and auth tests [Source: frontend/src-tauri/src/auth.rs] [REQ: REQ-002, REQ-003, REQ-004, REQ-005, REQ-006]
  - **Depends on:** T002.
  - **Acceptance / verification:** Valid/invalid/inactive account cases pass; no default credential or bypass exists; Recovery Key cannot call restore; last active Admin cannot be disabled; Rust auth tests pass.
  - **Implementation evidence:** Verified the Rust auth and restore command boundaries; added regression tests for invalid bootstrap credentials, unknown/wrong-password/inactive login, and logout/session invalidation. No command grants or restore behavior were changed.

- [x] T005 [US1] [Plan:2.2] Apply owner-approved permission codes to every protected Tauri command in `frontend/src-tauri/src/lib.rs`, `frontend/src-tauri/src/auth.rs`, and command authorization tests [Source: frontend/src-tauri/src/lib.rs, frontend/src-tauri/src/auth.rs] [REQ: REQ-008, REQ-009, REQ-039]
  - **Depends on:** T001, T004.
  - **Acceptance / verification:** Direct command invocation for each role/permission pairing passes; denied writes leave the database unchanged; no implicit `OWNER` grants exist; permission tests pass.
  - **Implementation evidence:** Added the approved `backup.restore` permission check alongside the ADMIN-role guard; expanded Rust role-permission tests and verified employee-denied user creation does not change the user count; migration test preserves an existing OWNER permission without adding any D14 grants.

### Phase 3 — User Story 5: Backup, restore, and emergency recovery

- [x] T006 [US5] [Plan:3.1] Implement WAL-safe backup creation and validation for manifest, SHA-256, schema version, SQLite integrity, foreign keys, and attachment inventory in `frontend/src-tauri/src/backup.rs` and backup tests [Source: frontend/src-tauri/src/backup.rs, frontend/src-tauri/src/database.rs] [REQ: REQ-030, REQ-042]
  - **Depends on:** T002.
  - **Acceptance / verification:** Valid backups verify; malformed manifest/hash/schema/database/attachment cases fail explicitly; backup tests pass; no test writes outside its temporary directory.
  - **Implementation evidence:** Added regression cases for manifest and database checksum mismatch, unsupported manifest schema version, and foreign-key violations. Existing coverage verifies WAL snapshots, attachment integrity, invalid databases, and successful package verification.

- [x] T007 [US5] [Plan:3.2] Implement Admin-only staged normal restore, safety snapshot, transactional replacement, and rollback in `frontend/src-tauri/src/backup.rs`, `frontend/src-tauri/src/database.rs`, and restore tests [Source: frontend/src-tauri/src/backup.rs, frontend/src-tauri/src/auth.rs] [REQ: REQ-007, REQ-031, REQ-040, REQ-042]
  - **Depends on:** T005, T006.
  - **Acceptance / verification:** Non-Admin is denied; injected failure restores the pre-restore snapshot where possible; audit evidence is retained; restore tests pass.
  - **Implementation evidence:** `restore_backup` enforces ADMIN plus `backup.restore`; isolated tests verify denied roles, successful database/attachment replacement, retained safety snapshot, restore audit row, and rollback after an injected audit failure. `cargo test` passed 28 tests.

- [x] T008 [US5] [Plan:3.3] Implement controlled emergency restore state checks, Windows Local Administrator verification, sidecar audit, post-success SQLite audit, and authentication-state restoration in `frontend/src-tauri/src/backup.rs`, `frontend/src-tauri/src/auth.rs`, and emergency-restore tests [Source: frontend/src-tauri/src/backup.rs, frontend/src-tauri/src/auth.rs] [REQ: REQ-006, REQ-032, REQ-033]
  - **Depends on:** T006, T007.
  - **Acceptance / verification:** Only Missing/Corrupt conditions qualify; emergency flow cannot create Admin/change role/permission/password or use Recovery Key; restored accounts match the backup and require fresh login; tests pass.
  - **Implementation evidence:** The command requires Windows Local Administrator and rejects Ready/Restoring states; restore copies the verified package without changing its account records, audits the operation in the sidecar and restored database, then clears the in-memory session. Added focused policy tests and sidecar completion-audit assertions; corrupt-database safety snapshot and rollback cases also pass. Rust suite: 28 passed. Windows UI acceptance remains a separate T009 gate.

- [ ] T009 [US5] [Plan:3.4] Run Windows Tauri restore acceptance for DB Missing, DB Corrupt, Invalid Backup, Missing Attachment, Restore Failure, Rollback, and successful restore/restart using a verified Development clone [REQ: REQ-034, REQ-040, REQ-042]
  - **Depends on:** T006, T007, T008; verified Windows runtime and Development clone.
  - **Acceptance / verification:** Capture expected outcome and evidence for every case; confirm the new binary matches current source; do not use Production or Legacy data.

### Phase 4 — User Story 2: Master data and product foundation

- [x] T010 [US2] [Plan:4.1] Add an additive Option C SQLite migration and update migration registration/backup schema manifest in `frontend/src-tauri/migrations/003_business_domain_parity.sql`, `frontend/src-tauri/src/database.rs`, and `frontend/src-tauri/src/backup.rs` [Source: frontend/src-tauri/migrations/001_initial_schema.sql, frontend/src-tauri/migrations/002_security_data_safety.sql] [REQ: REQ-010, REQ-011, REQ-012, REQ-013, REQ-018, REQ-019, REQ-020, REQ-022, REQ-038]
  - **Depends on:** Owner approval of this Draft (recorded 2026-12-18), T001, T006, T007.
  - **Acceptance / verification:** Existing migrations remain immutable; new migration has explicit foreign keys/indexes/fixed-point core quantities; backup manifest recognizes schema v3; migration tests prove rollback and preservation on synthetic copies.
  - **Implementation evidence:** Added version 003 with Option C Orders/Items, status history, optional Repair linkage, source provenance, fixed-hundredths stock/repair quantities, idempotency/reversal keys, approved permission seeds/grants, and optional Vehicle→Customer. Normalized duplicate-report views and write guards implement the owner-confirmed phone/plate rules without auto-merging existing collisions. Precision preflight aborts safely on values not representable in hundredths. The Rust suite passes 32 tests, including migration rollback and preservation; 001/002 remain unchanged.

- [x] T011 [US2] [Plan:4.2] Implement local customer and vehicle list/search/detail/create/update/link commands and align Frontend DTOs/adapters in `frontend/src-tauri/src/domains/customers.rs`, `frontend/src-tauri/src/domains/vehicles.rs`, `frontend/src-tauri/src/domains/mod.rs`, `frontend/src-tauri/src/lib.rs`, `frontend/src/types/index.ts`, and `frontend/src/lib/api.ts` [Source: backend/src/routes/customers.ts, backend/src/routes/vehicles.ts] [REQ: REQ-010, REQ-011, REQ-012, REQ-039]
  - **Depends on:** T005, T010.
  - **Acceptance / verification:** Optional Vehicle→Customer works; normalized duplicate phone/plate is rejected without auto-merge; Rust authorization and DTO contract tests pass.
  - **Implementation evidence:** Added Rust customer/vehicle domain operations and registered local commands with `customers.read/write` and `vehicles.read/write` guards. Frontend DTOs now use camelCase; Tauri adapters cover paginated customer summaries, customer/vehicle detail, create/update, search, and vehicle-customer linking. Added isolated tests for phone-only customers, duplicate normalized phone/plate rejection, optional customer links, camelCase DTOs, paid-order totals/history, and customer/vehicle updates.

- [ ] T012 [US2] [Plan:4.3] Implement local product CRUD and ledger-derived availability in `frontend/src-tauri/src/domains/products/`, product UI adapters, and product tests [Source: backend/src/routes/products.ts] [REQ: REQ-013, REQ-014, REQ-039]
  - **Depends on:** T005, T010.
  - **Acceptance / verification:** Product create/update does not directly alter inventory; history references remain; availability equals posted ledger balance; tests pass.

### Phase 5 — User Story 4: Inventory ledger

- [ ] T013 [US4] [Plan:5.1] Implement immutable stock movement repository, fixed-precision balance calculation, canonical typed source, actor attribution, idempotency key, and reversal linkage in `frontend/src-tauri/src/domains/inventory/` and inventory tests [Source: frontend/src-tauri/migrations/001_initial_schema.sql, backend/src/services/orderService.ts] [REQ: REQ-014, REQ-015, REQ-017, REQ-022, REQ-040]
  - **Depends on:** T005, T010, T012.
  - **Acceptance / verification:** Ledger sum is the only balance source; edits/deletes are rejected; retry cannot duplicate a movement; reversal points to original; fixed-precision and rollback tests pass.

- [ ] T014 [US4] [Plan:5.2] Implement aggregate stock preflight and atomic issue/return/reversal services in `frontend/src-tauri/src/domains/inventory/`, `frontend/src-tauri/src/domains/orders/`, and transaction tests [Source: backend/src/services/orderService.ts, backend/src/routes/orders.ts] [REQ: REQ-016, REQ-017, REQ-024, REQ-025, REQ-040]
  - **Depends on:** T011, T012, T013.
  - **Acceptance / verification:** Duplicate product lines are aggregated; shortage or injected failure writes no partial status/movements/audit; one physical line posts once; tests pass.

### Phase 6 — User Story 3: Order, Repair, POS, and payment state

- [ ] T015 [US3] [Plan:6.1] Implement Order/Repair repositories and DTOs for Option C, enforcing zero-or-one Repair per Order and one parent per new Repair in `frontend/src-tauri/src/domains/orders/`, `frontend/src-tauri/src/domains/repair/`, and contract tests [Source: backend/prisma/schema.prisma, frontend/src-tauri/migrations/001_initial_schema.sql] [REQ: REQ-018, REQ-019, REQ-020, REQ-038]
  - **Depends on:** T005, T010.
  - **Acceptance / verification:** Order owns sale lines/totals; Repair references shared lines without duplicating money; constraints and DTO contract tests pass.

- [ ] T016 [US3] [Plan:6.2] Implement authoritative product pricing, custom-line validation, persistent discount, integer-satang calculation, and approved rounding in the Order service and tests [Source: backend/src/routes/orders.ts, backend/src/services/orderService.ts, backend/prisma/schema.prisma] [REQ: REQ-021, REQ-022]
  - **Depends on:** T012, T015.
  - **Acceptance / verification:** Calculation boundary cases are deterministic; discount survives edits; no VAT/payment data is inferred; comparison against Legacy Decimal behavior is documented; tests pass.

- [ ] T017 [US3] [Plan:6.3] Implement the approved Order transition graph, stock triggers, empty-order rejection, state-only mark-paid/unpay, and InvoicePending behavior in Rust Order commands/services [Source: backend/src/routes/orders.ts, backend/src/services/orderService.ts] [REQ: REQ-023, REQ-024, REQ-025, REQ-026, REQ-027, REQ-039, REQ-040]
  - **Depends on:** T005, T013, T014, T015, T016.
  - **Acceptance / verification:** Invalid transitions reject with no partial write; mark-paid/unpay use the approved authorization and exact stock semantics; no Payment/PaymentAllocation/Invoice is fabricated; transition and regression tests pass.

- [ ] T018 [US3] [Plan:6.4] Wire POS, Order, Repair, and receivables screens to local Tauri commands in `frontend/src/lib/api.ts`, `frontend/src/pages/`, and related modal/component tests [Source: frontend/src/lib/api.ts, frontend/src/components/CheckoutModal.tsx, frontend/src/pages/OrderDetailPage.tsx, backend/src/routes/orders.ts] [REQ: REQ-018, REQ-019, REQ-020, REQ-023, REQ-024, REQ-025, REQ-026, REQ-027, REQ-035, REQ-039]
  - **Depends on:** T017.
  - **Acceptance / verification:** POS/Order flows use local commands; UI exposes only valid actions for the role/status; component tests and Windows interaction pass; no HTTP fallback remains in these flows.

### Phase 7 — User Story 6: Expenses, reports, and dashboard

- [ ] T019 [US6] [Plan:7.1] Implement local expense list/create/delete commands, validation, actor attribution, and UI wiring in `frontend/src-tauri/src/domains/expenses/`, `frontend/src/lib/api.ts`, and tests [Source: backend/src/routes/expenses.ts] [REQ: REQ-028, REQ-039, REQ-040]
  - **Depends on:** T005, T010.
  - **Acceptance / verification:** Invalid amounts/dates and unauthorized actions reject; valid writes persist and read back; tests pass.

- [ ] T020 [US6] [Plan:7.2] Implement local reports, Dashboard, receivables, and P&L calculations in `frontend/src-tauri/src/domains/reports/`, `frontend/src-tauri/src/domains/dashboard/`, and fixture-based tests [Source: backend/src/routes/reports.ts, backend/src/routes/dashboard.ts, backend/src/routes/expenses.ts] [REQ: REQ-029, REQ-035, REQ-039]
  - **Depends on:** T015, T016, T019.
  - **Acceptance / verification:** Controlled fixtures produce expected totals/date boundaries; Orders are the single sales source; Repair does not double-count; tests pass.

### Phase 8 — User Story 7: Offline operation and local printing

- [ ] T021 [Plan:8.1] Replace or exclude remaining desktop HTTP call sites and add an offline dependency guard in `frontend/src/lib/api.ts` and module adapters [Source: frontend/src/lib/api.ts, backend/src/routes/index.ts] [REQ: REQ-035, REQ-041, REQ-043]
  - **Depends on:** T003, T011, T012, T018–T020.
  - **Acceptance / verification:** Every in-scope call site maps to Tauri or is explicitly Legacy-only; network-disabled Windows scenarios pass; no remote fallback occurs.

- [ ] T022 [US7] [Plan:8.2] Implement local Windows receipt printing, receipt formatting, and explicit printer error mapping in `frontend/src-tauri/src/domains/printing/`, the print UI adapter, and printing tests [Source: backend/src/routes/hardware.ts, frontend/src/pages/OrderDetailPage.tsx] [REQ: REQ-036]
  - **Depends on:** T018, T021.
  - **Acceptance / verification:** Receipt prints through a local Windows path or returns an actionable device/driver/paper/connection error; no HTTP print server is required.

### Phase 9 — User Story 8: Development data migration and reconciliation

- [ ] T023 [US8] [Plan:9.1] Produce and rehearse the approved source-to-target mapping, duplicate/unresolved report, reconciliation totals, and rollback on the verified Development clone; preserve source identifiers and all unmatched records [Source: backend/prisma/schema.prisma, backend/src/routes/orders.ts, frontend/src-tauri/src/database.rs] [REQ: REQ-037, REQ-038, REQ-042, REQ-043]
  - **Depends on:** T006, T010–T012, T014, T017, T019, T020; verified Development clone path.
  - **Acceptance / verification:** Every target row traces to a source; counts and applicable money/quantity totals reconcile; ambiguous rows are not guessed or merged; rollback evidence exists; Legacy/Production remain unchanged.

### Phase 10 — Final Windows acceptance and release gates

- [ ] T024 [Plan:10.1] Run Windows Tauri acceptance, command/role matrix, offline checks, restore suite, migration reconciliation, and rollback review; publish evidence and remaining blockers [REQ: REQ-034, REQ-039, REQ-040, REQ-041, REQ-042, REQ-043]
  - **Depends on:** T001–T023 and an approved Windows test environment.
  - **Acceptance / verification:** Every P1 journey passes with the tested binary/source version and verified Development data path; Production readiness is reported as blocked if any gate or evidence is incomplete.

## Plan Item → Task Mapping

| Plan item | Task | Dependencies |
|---|---|---|
| 1.1 | T001 | Owner reviews this Draft |
| 1.2 | T002 | None |
| 1.3 | T003 | T002 |
| 2.1 | T004 | T002 |
| 2.2 | T005 | T001, T004 |
| 3.1 | T006 | T002 |
| 3.2 | T007 | T005, T006 |
| 3.3 | T008 | T006, T007 |
| 3.4 | T009 | T006–T008 |
| 4.1 | T010 | T001, T006, T007 |
| 4.2 | T011 | T005, T010 |
| 4.3 | T012 | T005, T010 |
| 5.1 | T013 | T005, T010, T012 |
| 5.2 | T014 | T011–T013 |
| 6.1 | T015 | T005, T010 |
| 6.2 | T016 | T012, T015 |
| 6.3 | T017 | T005, T013–T016 |
| 6.4 | T018 | T017 |
| 7.1 | T019 | T005, T010 |
| 7.2 | T020 | T015, T016, T019 |
| 8.1 | T021 | T003, T011, T012, T018–T020 |
| 8.2 | T022 | T018, T021 |
| 9.1 | T023 | T006, T010–T012, T014, T017, T019, T020 |
| 10.1 | T024 | T001–T023 |

## Definition of Done

- Every task is complete with passing task-level tests and recorded exit codes/counts.
- Requirement-to-plan and plan-to-task coverage is complete; no orphan task remains.
- D14 command-level permission grants are approved and enforced in Rust.
- Windows Tauri acceptance, backup/restore, offline, and Development-clone reconciliation evidence is retained.
- No Production or Legacy change is claimed complete without its separately stated scope and the D15 gates.
