# Feature Specification: Korat Air & Sound Local-first ERP

> Governed by the approved owner decisions recorded in [Phase 1.2C](./phase-1.2c-owner-decision-record.md).

**Feature Branch**: `phase-1.3-local-first-erp`  
**Created**: 2026-12-18  
**Status**: Approved for scoped implementation on 2026-12-18; D14 capability matrix approved and mapped in the Phase 1.3 command permission matrix
**Input**: Approved D1–D15 capability decisions; Phase 1.1 migration inventory and Phase 1.2A/1.2B source findings.

## Scope Baseline

- **Discovery method**: Static review artifacts in the repository, including the 32-route Express inventory, existing Tauri command inventory, migration plan, and approved decision records. This specification is not a new source/runtime audit.
- **Total items discovered**: 32 Express business/auth routes and 20 registered Tauri commands in the prior audit.
- **Items in scope**: 30 desktop-equivalent route workflows, local authentication/RBAC, single-business data operations, backup/restore, offline use, and local printing. The two Google OAuth routes remain Legacy-only and are not part of desktop sign-in.
- **Excluded**: Changing or removing Legacy services; changing Production configuration/data or deploying; Production migration/cutover; multi-business or multi-branch support; fabricated payment transactions; introducing an invoice/tax-document workflow not supported by approved requirements.
- **Approval state**: The owner authorized implementation and approved the D14 capability matrix on 2026-12-18. See the [Phase 1.3 command permission matrix](./phase-1.3-command-permission-matrix.md); no new `OWNER` grant is authorized. Exact Legacy/Production scope remains unspecified.

## User Scenarios & Testing

### User Story 1 — Sign in securely to the business system (Priority: P1)

An authorized Admin, Manager, or Employee signs into the Korat Air & Sound desktop ERP using a local account and receives only the capabilities assigned to that account.

**Why this priority**: All protected business workflows depend on reliable identity and authorization.

**Independent Test**: Using a Development clone and the Windows desktop application, create/use test accounts for each role, sign in/out, and attempt permitted and forbidden commands.

**Acceptance Scenarios**:

1. **Given** a valid active account, **When** the user submits valid credentials, **Then** the user enters the single-business workspace with the assigned role.
2. **Given** invalid credentials or an inactive account, **When** the user attempts sign-in, **Then** access is denied without revealing whether a password or account identifier was the cause.
3. **Given** a command the role is not permitted to execute, **When** the user invokes it directly, **Then** the Rust-side authorization boundary rejects it and no data changes.
4. **Given** first-run setup, **When** the initial administrator is established, **Then** setup requires explicit credentials and does not rely on a built-in password or bypass.

### User Story 2 — Maintain customer, vehicle, and product records (Priority: P1)

Staff find and maintain customer, vehicle, and product records locally, with the approved optional customer relationship and uniqueness rules.

**Why this priority**: POS and repair workflows depend on accurate local master data.

**Independent Test**: Create/search/read/update eligible records on a Development clone and verify rejection of duplicates and invalid relationships.

**Acceptance Scenarios**:

1. **Given** a customer or vehicle record, **When** an authorized user searches or opens it, **Then** the matching local details and related records are returned.
2. **Given** a vehicle without a linked customer, **When** it is saved, **Then** the optional relationship is preserved.
3. **Given** a normalized duplicate phone or license plate, **When** a new record is saved, **Then** the duplicate is rejected with a clear message and existing records are not auto-merged.
4. **Given** a product, **When** an authorized user views its availability, **Then** the balance reflects posted stock movements rather than an independently edited quantity.

### User Story 3 — Create and complete POS or repair Orders (Priority: P1)

Staff create a sale Order, optionally attach a Repair workflow, and complete work or direct POS payment without duplicating sale totals or stock effects.

**Why this priority**: Orders/POS are the core operational workflow and the main consumer of inventory.

**Independent Test**: Exercise Order creation, optional Repair attachment, line pricing, discount, status transitions, mark-paid, and unpay using test data and verify totals, statuses, and movements.

**Acceptance Scenarios**:

1. **Given** a valid Order, **When** staff add billable lines, **Then** the Order is the single source of sale amounts and each product price is taken from the authoritative product record.
2. **Given** a Repair attached to an Order, **When** Repair work references a billable line, **Then** it does not create a second billable line or stock posting.
3. **Given** a requested status transition outside the approved graph, **When** staff attempt it, **Then** the transition is rejected without partial writes.
4. **Given** an Order with repeated lines for one tracked product, **When** stock is issued, **Then** total demand is checked before any movement and the operation either succeeds completely or leaves all data unchanged.
5. **Given** an empty Order, **When** a user marks it Paid, **Then** the operation is rejected.
6. **Given** an eligible Order state, **When** the user marks it Paid or unpays it, **Then** the state changes without creating a cash receipt, tender, Payment, or PaymentAllocation record.

### User Story 4 — Keep inventory auditable and consistent (Priority: P1)

Staff issue, receive, adjust, or reverse stock through an auditable movement history; no physical stock effect is silently duplicated or erased.

**Why this priority**: Inventory accuracy is a release-critical data-integrity requirement.

**Independent Test**: Post eligible movements, retry commands, reverse movements, and verify that the displayed balance equals the signed ledger total.

**Acceptance Scenarios**:

1. **Given** a posted movement, **When** a user attempts to edit or delete it, **Then** the system rejects the operation and requires a compensating movement.
2. **Given** a repeated command or retry, **When** it is submitted again, **Then** the same physical effect is not posted twice.
3. **Given** an insufficient balance for any product in a multi-product issue, **When** the issue is attempted, **Then** no product movement or Order status is partially committed.
4. **Given** a shared billed line and its Repair reference, **When** stock is posted, **Then** exactly one canonical source line is used.

### User Story 5 — Back up and restore data safely (Priority: P1)

An Admin creates and verifies backups, restores them safely during normal operation, or uses the separately controlled offline emergency flow when the local database is missing or corrupt.

**Why this priority**: The application is local-first and must recover without bypassing identity or corrupting data.

**Independent Test**: On a Development DB clone and the Windows desktop application, run all six restore scenarios and verify data, authentication state, attachments, audit evidence, and rollback behavior.

**Acceptance Scenarios**:

1. **Given** a healthy database, **When** an Admin requests a normal restore, **Then** the operation is authorized, staged, validated, and rolled back on failure.
2. **Given** a missing or corrupt database, **When** a Windows Local Administrator starts emergency restore, **Then** only a validated backup can proceed and no Admin, role, permission, password, or Recovery Key is created or changed.
3. **Given** a successful restore, **When** the application is reopened, **Then** database accounts and authentication state match the backup and users must sign in again.
4. **Given** a restore failure, **When** recovery completes, **Then** the pre-restore safety snapshot is active when one could be made, and the failure is recorded in the sidecar audit.

### User Story 6 — Manage expenses and review business performance (Priority: P2)

Authorized staff record expenses and review reports/dashboard data that use the approved Order, stock-cost, and expense definitions.

**Why this priority**: These workflows complete daily business oversight after local sales data is reliable.

**Independent Test**: Create eligible expenses and compare dashboard, summary, receivables, and profit/loss totals with a controlled set of Orders and expenses.

**Acceptance Scenarios**:

1. **Given** a valid expense, **When** an authorized user records it, **Then** it is stored with its actor and date and appears in the applicable expense views.
2. **Given** Orders with different statuses, **When** reports are generated, **Then** revenue and receivables include only the statuses defined in the approved business rules.
3. **Given** Orders and expenses over a date range, **When** a report is viewed, **Then** totals and boundaries match the specified date and currency rules.

### User Story 7 — Work offline and print locally (Priority: P2)

Staff complete supported desktop business workflows without Express/HTTP availability and print receipts through a local Windows printing path.

**Why this priority**: Network independence is a core desktop acceptance requirement.

**Independent Test**: With external network access disabled, exercise in-scope workflows and print to an approved local printer or test printer endpoint on Windows.

**Acceptance Scenarios**:

1. **Given** the desktop application is running without access to the Express service or Internet, **When** staff use supported business workflows, **Then** those workflows continue using local data and do not silently fall back to HTTP.
2. **Given** an eligible Order and configured local printer, **When** the user requests printing, **Then** the receipt is sent through the local Windows printing path and printer errors are reported explicitly.

### User Story 8 — Reconcile legacy data before cutover (Priority: P2)

The project team migrates only authorized Development-clone data with unambiguous mapping and reports all mismatches before any production cutover.

**Why this priority**: Safe migration is required before replacing the current operational source.

**Independent Test**: Run a repeatable migration rehearsal against an approved Development clone and reconcile record counts, amounts, quantities, relationships, and unresolved items.

**Acceptance Scenarios**:

1. **Given** a source row with approved, unambiguous mapping, **When** the rehearsal runs, **Then** the target row is traceable to its source and included in reconciliation.
2. **Given** an ambiguous or duplicate row, **When** the rehearsal runs, **Then** it is reported for owner resolution and is not guessed, auto-merged, or discarded.
3. **Given** a failed rehearsal, **When** rollback is requested, **Then** the approved Development target returns to its pre-rehearsal state without touching Legacy or Production.

### Edge Cases

- A user has the correct password but is inactive, locked, or lacks the command permission.
- No active Admin remains; user-management operations must not remove the last active Admin.
- The database is missing, corrupt, has an unsupported schema version, or fails integrity/foreign-key validation.
- A backup has an invalid manifest/hash, missing attachment, incompatible schema, or corrupt database content.
- A restore fails after staging, during replacement, or while writing the post-restore audit event.
- Duplicate lines collectively exceed stock although each line alone appears available.
- A line, Order, or Repair is edited after stock has been issued.
- A movement reversal is retried or references an already reversed movement.
- A sale has a discount greater than its subtotal, or a quantity/amount exceeds the supported precision/range.
- A vehicle has no Customer; normalized identifiers collide with existing records.
- A local printer is unavailable, disconnected, or rejects the receipt.
- External HTTP services are unavailable during a desktop business workflow.

## Requirements

### Functional Requirements

- **REQ-001**: The product MUST operate as one Korat Air & Sound business context and MUST NOT provide business-selection, multi-business, or multi-branch workflows.
- **REQ-002**: The system MUST support multiple local user accounts with the approved Admin, Manager, and Employee role model.
- **REQ-003**: The system MUST verify local passwords using the approved Argon2id password-hashing requirement and MUST NOT store recoverable plaintext passwords.
- **REQ-004**: Initial Admin setup MUST require explicit credentials and MUST NOT include a default master password or authentication bypass.
- **REQ-005**: User administration MUST preserve the last-active-Admin safety rule and record security-relevant changes with an actor and timestamp.
- **REQ-006**: Password Recovery Key use MUST be confined to the healthy-database authentication recovery flow and MUST NOT be accepted by restore or emergency recovery.
- **REQ-007**: Normal in-app restore MUST be restricted to an authorized Admin.
- **REQ-008**: Every protected business command MUST authorize the active user at the Rust/backend boundary; frontend visibility alone MUST NOT grant access.
- **REQ-009**: No command permission or role grant may be implemented until its command-level mapping is approved; the approved least-privilege principle applies, and `OWNER` MUST receive no implicit new grants.
- **REQ-010**: Authorized users MUST be able to search, list, view, create, and maintain customer records with validation that prevents duplicate normalized non-empty phone numbers without auto-merging existing records.
- **REQ-011**: Authorized users MUST be able to search, view, create, maintain, and link vehicles while allowing an unlinked Customer relationship.
- **REQ-012**: The system MUST prevent duplicate normalized license plates and MUST report existing collisions for explicit resolution before enforcing constraints on migrated data.
- **REQ-013**: Authorized users MUST be able to search, list, view, create, and update product records, with product availability derived from posted stock movements.
- **REQ-014**: `stock_movements` MUST be the authoritative source for tracked inventory balances; direct quantity edits MUST NOT bypass the movement history.
- **REQ-015**: Posted stock movements MUST be immutable; corrections MUST use compensating movements linked to the original movement.
- **REQ-016**: Before a stock issue, the system MUST aggregate required quantity by product and either commit all eligible movements/status changes or commit none.
- **REQ-017**: Every physical stock effect MUST have one canonical source line and a retry-safe idempotency/effect key; shared Order/Repair lines MUST NOT post twice.
- **REQ-018**: The canonical sales aggregate MUST be Order with optional Repair extension (Option C); Order owns sale identity, financial amounts, and billable lines.
- **REQ-019**: An Order MAY have zero or one Repair; each new Repair MUST belong to exactly one Order. A Repair MUST NOT span multiple Orders.
- **REQ-020**: Repair details MAY reference billable Order items; additional non-billed work/material details MUST NOT be included in Order sale totals.
- **REQ-021**: Product-backed line prices MUST come from the authoritative product record; custom lines MUST use an explicitly supplied nonnegative price; discounts MUST be persisted and preserved across line edits; legacy parity MUST NOT introduce VAT without a separate approved requirement.
- **REQ-022**: Monetary values MUST use integer satang; quantities MUST support two decimal places without floating-point ledger arithmetic; line totals MUST use the approved half-up rounding rule subject to Legacy parity validation.
- **REQ-023**: Order status changes MUST follow the approved transition graph; marking an Order Paid MUST use the dedicated authorized operation rather than an arbitrary status update.
- **REQ-024**: Stock MUST be issued once at work start for a Repair Order, or at mark-paid for a non-Repair sale; mark-paid MUST NOT issue a second time when an issue is already posted.
- **REQ-025**: Once stock is issued, billable line edits MUST be locked; cancellation and unpay MUST use exact, one-time reversals of original posted movement(s).
- **REQ-026**: The system MUST reject mark-paid for an empty Order and MUST model Paid as an Order workflow state, not evidence of tender received.
- **REQ-027**: `InvoicePending` MUST remain an Order workflow status in this phase; the system MUST NOT create Invoice, Payment, or PaymentAllocation records without a separately approved document/tender contract.
- **REQ-028**: Authorized users MUST be able to list, create, and delete expenses according to the approved command-level permission matrix, with amount/date validation and actor attribution.
- **REQ-029**: Reports and Dashboard MUST calculate sales, receivables, expense, and profit figures from the approved canonical Order and expense definitions, with explicit date boundaries.
- **REQ-030**: Backup creation and verification MUST be safe for SQLite WAL operation and MUST validate the manifest, SHA-256 digest, schema version, database integrity, foreign keys, and attachment inventory.
- **REQ-031**: Restore MUST stage and validate the candidate backup, create a safety snapshot when possible, and roll back to the prior database if replacement fails.
- **REQ-032**: Emergency restore MUST be available only for Missing/Corrupt database conditions and MUST require Windows Local Administrator verification; it MUST NOT create Admin accounts, change roles/permissions/passwords, or bypass authentication with a Recovery Key.
- **REQ-033**: A successful restore MUST restore account/authentication state from the selected backup and MUST require users to authenticate again; a pre-restore audit sidecar and post-success SQLite audit event MUST be recorded.
- **REQ-034**: The Development-clone Windows acceptance plan MUST cover DB Missing, DB Corrupt, Invalid Backup, Missing Attachment, Restore Failure, and Rollback scenarios.
- **REQ-035**: Desktop business workflows MUST NOT require Express/HTTP services or silently fall back to remote APIs when local operations fail.
- **REQ-036**: Receipt printing MUST use a local Windows printing path and MUST report device/driver/paper/connection errors without depending on an HTTP Print Server.
- **REQ-037**: Data migration MUST preserve all source records; only unambiguous mappings may be migrated automatically, while ambiguous/unmatched records are reported for owner reconciliation. Production migration and Legacy removal are excluded until separately scoped and all reconciliation/rollback gates pass.
- **REQ-038**: The system MUST retain an auditable mapping from each migrated target record to its source identifier and include counts and monetary/quantity totals in reconciliation evidence.

### Non-Functional Requirements

- **REQ-039**: No unauthorized command may change business, identity, permission, or restore state; verification MUST exercise each command/role combination after D14 grants are approved.
- **REQ-040**: A failed multi-row business operation MUST leave no partial Order, status, stock movement, or audit write, except the separately required emergency-restore sidecar that records attempted recovery.
- **REQ-041**: Normal local business workflows MUST remain usable when external network access and Legacy HTTP services are unavailable.
- **REQ-042**: Backup/restore and migration evidence MUST be reproducible on a Development clone and MUST identify the tested schema version and attachment set.
- **REQ-043**: No Production or Legacy change may occur without a separately documented target/action scope; no Production migration/cutover may occur before Development reconciliation, Windows acceptance, and rollback gates pass.

### Key Entities

- **User / Role / Permission**: A local account and its explicitly assigned role and command capabilities.
- **Customer / Vehicle**: A customer and a vehicle that may optionally be linked.
- **Product**: A saleable or service item, including its stock-tracking eligibility and authoritative price.
- **Order / Order Item**: Canonical sale document and its billable lines, amounts, status, and due date.
- **Repair / Repair Detail**: Optional work execution associated with exactly one Order; may reference billable lines or hold non-billed operational detail.
- **Stock Movement**: Immutable, actor-attributed inventory event with canonical source, retry identity, and optional reversal link.
- **Expense**: Business expense with category, amount, date, and actor.
- **Backup / Attachment Manifest / Audit Event**: Recovery package metadata, associated files, and evidence of security/restore actions.
- **Migration Reconciliation Record**: Source-to-target identity, counts, totals, and unresolved mapping outcome.

## Success Criteria

### Measurable Outcomes

- **SC-001**: 100% of in-scope protected Tauri commands reject unauthorized role/permission combinations at the Rust boundary after D14 grants are approved.
- **SC-002**: 100% of Order/Repair stock scenarios in the approved acceptance matrix result in exactly one movement per physical stock effect, or no movement when the transaction fails.
- **SC-003**: All approved monetary and quantity parity cases produce deterministic results matching the signed-off rounding specification.
- **SC-004**: All six required restore scenarios complete with the expected success/failure outcome on a Development DB clone, with rollback verified for failed restores.
- **SC-005**: 100% of mapped Development-clone records reconcile by identifier/count and applicable monetary/quantity totals; every unmatched or ambiguous record is explicitly listed.
- **SC-006**: All P1 user stories pass their Windows Desktop acceptance scenarios before release readiness is considered.
- **SC-007**: All in-scope business workflows exercised with external network access disabled complete without a request to Express/HTTP services.
- **SC-008**: No Production migration, cutover, or Legacy removal is reported complete until the approved reconciliation, Windows acceptance, backup/restore, and rollback evidence exists.
