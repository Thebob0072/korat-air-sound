# Phase 1.2C — Owner Decision Record

**Status:** D1–D15 capability decisions approved by owner on 2026-12-18; D14 command mapping recorded in the Phase 1.3 permission matrix  
**Inputs:** [Phase 1.2A — Canonical Order Schema Comparison](./phase-1.2a-order-schema-comparison.md), [Phase 1.2B — Order, Inventory, and Legacy Payment Rules](./phase-1.2b-business-rules.md), [Phase 1.1 — Tauri Migration Implementation Plan](./tauri-migration-implementation-plan.md), and the separate [Phase 1.2C Decision Proposals](./phase-1.2c-owner-decision-proposals.md).  
**Purpose:** Record owner decisions, rationale, and impacts on schema and source before Order/Inventory implementation.  
**Decision status:** The companion proposal is the approved baseline for D1–D15. D14 capability grants for ADMIN, MANAGER, and EMPLOYEE were approved with no additional corrections; `OWNER` receives no new grant. The concrete command mapping is recorded in [Phase 1.3 Command Permission Matrix](./phase-1.3-command-permission-matrix.md).  
**Record boundary:** Implementation changes and validation evidence are maintained in the Phase 1.3 batch report. This decision record does not authorize Production/Legacy changes or Tauri UI testing.

## 1. Directions already approved at architecture level

These are not reopened by this record. The approvals do not authorize implementation:

| Area | Confirmed direction | Still requires a decision before implementation |
|---|---|---|
| Business context | Single-business Korat Air & Sound ERP | No multi-business or multi-branch expansion |
| Inventory | `stock_movements` is the authoritative balance ledger | Movement schema, precision, source, idempotency, posting/reversal rules |
| Legacy Paid/unpay | Preserve the state-transition concept; do not fabricate payment transaction records | Exact state cases, stock reversal behavior, permission grants |
| `OWNER` role | Preserve existing assignments; do not grant new permissions automatically | Any explicit future mapping requires separate approval |

## 2. Owner decisions and gates

The owner approved D1–D13 and D15 on 2026-12-18. The owner subsequently approved the complete D14 capability matrix for ADMIN, MANAGER, and EMPLOYEE with no additional corrections; the concrete Rust command mapping is recorded in the Phase 1.3 permission matrix.

### Owner approval and authorization log — 2026-12-18

- D1–D13 and D15: approved as documented in [Phase 1.2C — Consolidated Owner Decision Proposals](./phase-1.2c-owner-decision-proposals.md).
- D14: the capability matrix in the companion proposal is approved for ADMIN, MANAGER, and EMPLOYEE; no additional corrections; no new `OWNER` grants. The Phase 1.3 matrix records its current/planned command mapping.
- Source code changes, SQLite schema/migration source changes, Development DB clone access, and Windows Tauri UI testing: explicitly authorized.
- The generic implementation-plan review gate was previously waived; the owner later requested Phase 1.3 Feature Specification and Task Breakdown as Draft for Owner Review. The follow-up implementation authorization below satisfies that review gate for scoped work.
- Follow-up authorization on 2026-12-18: implementation may proceed against the reviewed Phase 1.3 artifacts and the approved D14 capability matrix. Do not launch Tauri UI or test against a real database without separate approval; do not grant `OWNER` any new permission.
- Legacy and Production actions: owner selected “request specific scope” but did not provide a scope. Do not change Legacy or Production until the exact target and action are separately specified.
- D15 remains binding: no Production migration or Legacy removal before Development reconciliation and rollback gates pass. This approval is not an unconditional production deployment instruction.

| Ref | Decision | Options / question | Main schema or source impact | Status |
|---|---|---|---|---|
| D1 | Canonical Order model | **Approved:** C — Order as sales aggregate with optional Repair extension | Table ownership, required fields, status semantics, report source, migration mapping | Approved |
| D2 | Order–Repair cardinality | **Approved:** Order has zero or one Repair; each new Repair belongs to exactly one Order | Foreign keys, nullability, uniqueness, lifecycle coordination | Approved |
| D3 | Sales and repair line ownership | **Approved:** Order items own billable lines; Repair references shared lines and may hold separate non-billed work/material details | Item relations, duplicated totals, reports, movement references | Approved |
| D4 | Canonical stock-movement source | **Approved:** Order item for shared/billed stock; Repair item only for additional non-billed tracked consumption; one physical effect has one source | `reference_type`/`reference_id`, foreign keys or constraints, idempotency key | Approved |
| D5 | Order status state machine | **Approved:** constrained graph and separate `mark_paid` operation as specified in the proposal | Status values, command validation, status history, UI actions | Approved |
| D6 | Stock issue triggers | **Approved:** issue at work start for Repair Orders; at mark-paid for non-Repair sales; never issue twice | Atomic command/service flow, movement type and transaction boundary | Approved |
| D7 | Edit/cancel/unpay after issue | **Approved:** lock line edits after issue; exact reversal movements for cancellation/unpay | Movement reversal links, allowed edits, audit events, command guards | Approved |
| D8 | Stock preflight and eligibility | **Approved:** aggregate demand by product, all-or-none; `track_stock` is canonical eligibility flag | Validation logic, fixed-precision quantity aggregation, transaction behavior | Approved |
| D9 | Empty Order mark-paid behavior | **Approved:** reject marking an empty Order as Paid | Command guard and parity tests; no payment-record implication | Approved |
| D10 | Discount after line edits | **Approved:** persist order-level discount and preserve it across line edits | Discount field ownership, total recalculation, DTO and schema | Approved |
| D11 | InvoicePending and invoice documents | **Approved:** status only; no generated Invoice/Payment records in this phase | Invoice relation, tax/document rules, reports | Approved |
| D12 | Money and quantity precision | **Approved:** integer satang, two-decimal fixed quantity, line-level half-up rounding subject to Legacy parity validation | Integer satang conversion, quantity columns, validation and reconciliation | Approved |
| D13 | Customer/vehicle constraints | **Approved:** optional Vehicle→Customer; unique normalized non-empty phone/plate; report duplicates, never auto-merge. Normalization: phones trim and remove ASCII spaces, hyphens, and parentheses while retaining country prefixes; plates trim, remove ASCII spaces/hyphens, uppercase Latin letters, and compare plate only (province excluded). | Nullability, normalization, duplicate reports, write guards, and later unique-index/reconciliation gate | Approved |
| D14 | RBAC permission codes and grants | **Approved:** the capability matrix in the companion proposal for ADMIN, MANAGER, and EMPLOYEE; no additional corrections; preserve existing `OWNER` permissions without new grants | Rust `require_permission` checks, permission seed/migration, frontend visibility; see Phase 1.3 command matrix | Approved; implementation in progress |
| D15 | Existing Repair data treatment | **Approved:** preserve records; map only unambiguous records; report unresolved records; no inferred sales or payment data | Source-to-target mapping, duplicate detection, reconciliation and rollback | Policy approved; migration mapping/gates pending |

## 3. Decision entry template

The Phase 1.3 domain migration retains existing duplicate customer/vehicle records and exposes collision-report views; it does not auto-merge them. New writes are guarded against normalized duplicates while legacy collisions remain available for explicit reconciliation.

Copy this entry for each decision when the owner responds. A decision is not implementation approval.

```text
Reference:
Decision:
Selected option / exact rule:
Rationale:
Schema impact:
Source / command impact:
Migration or reconciliation impact:
Accepted risks / rejected alternatives:
Owner approval date:
Implementation authorization: Not granted by this record
```

## 4. Consistency check: Phase 1.1 against Phase 1.2A/1.2B

- Phase 1.2A recorded the comparison-time deferral; the owner later approved Option C and D2–D13 as shown above.
- Phase 1.2B's source observations remain evidence; approved target rules are those recorded in this decision record, not every observed Legacy behavior.
- Phase 1.1 now lists A/B/C neutrally; the current approved model is C.
- D14's capability matrix is approved and mapped to Rust permission codes in the Phase 1.3 command matrix. `orders.mark_paid` / `orders.unpay` remain state-only operations, not payment transaction evidence.

## 5. Exit criteria before implementation and migration

Before Order/Inventory implementation is considered for separate authorization:

1. D1–D13 and the D15 preservation policy remain the approved business/architecture baseline.
2. The Phase 1.3 Feature Specification and Implementation Task Breakdown were approved for scoped implementation on 2026-12-18.
3. D14 command-level permissions and grants follow the approved matrix in the Phase 1.3 command permission matrix; no automatic `OWNER` grants.
4. D15's detailed source-to-target mapping and reconciliation procedure are approved before any migration or cutover.
5. Approved decisions are reflected consistently in Phase 1.1, Phase 1.2A/1.2B, the Phase 1.3 specification/plan, and the final architecture blueprint.
6. No Legacy or Production change occurs without exact target/action scope; Production migration/cutover and Legacy removal remain blocked until Development reconciliation, Windows acceptance, and rollback gates pass.

## 6. Current status

**Scoped implementation authorized and started.** Option C, D1–D15 capability decisions, and the D14 role matrix are approved. D15's detailed migration mapping and reconciliation remain pending. Tauri UI testing, real database access, Legacy changes, and Production changes remain unauthorized.
