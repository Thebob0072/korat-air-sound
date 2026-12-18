# Phase 1.2C — Consolidated Owner Decision Proposals

**Status:** Owner approved D1–D15 capability decisions on 2026-12-18; D14 command mapping is recorded in the Phase 1.3 permission matrix  
**Basis:** Static findings recorded in [Phase 1.2A](./phase-1.2a-order-schema-comparison.md), [Phase 1.2B](./phase-1.2b-business-rules.md), and [Phase 1.1](./tauri-migration-implementation-plan.md). Recommendations are intended to reduce rework while preserving data safety and Legacy behavior where evidence is clear.  
**Purpose:** Record the proposed D1–D15 package and its current owner-approval state.  
**Scope:** This document records the decision proposal and approval state. Implementation evidence is tracked in the Phase 1.3 batch report; approval does not authorize Production migration/cutover or Legacy changes.

## Proposed package at a glance

| Ref | Recommended decision | Why / primary impact |
|---|---|---|
| D1 | **C — Order owns the sale; Repair is an optional extension** | Keeps one canonical sales total and supports POS without repair-specific data; requires explicit linking and legacy Repair mapping |
| D2 | One Order has **zero or one** Repair; each new Repair belongs to exactly one Order | Avoids duplicated financial aggregates and ambiguous reporting |
| D3 | Order items own billable lines; Repair references shared Order items and may hold separate non-billed work/material details | Keeps sales and work details distinct; prevents duplicate revenue/stock posting |
| D4 | Shared/billed stock source is `order_item`; additional non-billed tracked consumption is `repair_item`; one physical effect has one source | Provides a canonical source while permitting separately consumed repair materials |
| D5 | Enforce an explicit transition graph; use a separate `mark_paid` command, not arbitrary status PATCH | Prevents state changes from bypassing the required stock/audit path |
| D6 | Issue stock at work start for repair orders, or at mark-paid for non-repair sales; never issue twice | Aligns stock effect with workflow and POS without Repair |
| D7 | Lock line edits after issue; use exact ledger reversals for cancellation/unpay; edit only through explicit compensating operation | Preserves immutable movement history |
| D8 | Aggregate all required quantity per product; all-or-none transaction; `track_stock` is the canonical eligibility flag | Avoids duplicate-line overdraw and ambiguous service/category checks |
| D9 | Reject mark-paid for empty Orders | Consistent with the existing test expectation and avoids a paid document with no sale lines; must be reconciled with Legacy source |
| D10 | Persist order-level discount in satang and preserve it across line edits | Avoids silently losing the discount on recalculation |
| D11 | Keep `InvoicePending` as Order state only in this phase; no generated Invoice or payment record | Preserves observed Legacy behavior; fiscal document work stays separate |
| D12 | Integer satang; quantity stored as scaled integer with two decimal places; round each line half-up to the nearest satang | Avoids floating-point money/quantity drift; requires parity validation against Legacy rounding |
| D13 | Customer on Vehicle remains optional; unique non-empty normalized phone and normalized plate; report duplicates before any migration | Preserves optional linkage and strengthens duplicate prevention without automatic merges |
| D14 | **Approved:** least-privilege grants by role; Admin manages users and destructive/reversal actions; Employee gets daily workflow only; no implicit `OWNER` grants | Makes Rust authorization explicit and avoids privilege expansion |
| D15 | Preserve all existing Repair data; migrate only records with unambiguous mapping; report unresolved records for reconciliation | Avoids data loss and fabricated sales; requires a separate approved migration/reconciliation gate |

## D1–D5: Canonical model, relationships, and state

### D1 — Canonical Order model

**Proposal:** Choose **Option C**: `orders`/`order_items` own the sale; an optional Repair extension owns vehicle-work details.

**Rationale:** It supports POS sales without Repair-specific fields, keeps one financial/reporting source, and avoids making Repair's lifecycle represent a sales state. It is the Phase 1.2A conditional recommendation, not an approved schema.

**Impact:** Add an Order aggregate; define and constrain the Repair relation; make reports and stock movements read from the canonical sale source. Existing `repair_orders` data needs a separately approved mapping. Do not implement until D2–D4 and D15 are approved.

### D2 — Order–Repair cardinality

**Proposal:** A new Order may have zero or one Repair; a new Repair must belong to exactly one Order. A Repair cannot span multiple Orders.

**Rationale:** This is the smallest relation that supports optional repair workflow without duplicating sale identity or totals.

**Impact:** A nullable unique `repair_order.order_id` (or equivalent) would enforce at most one Repair per Order. Any genuinely standalone Repair workflow would need a separate explicit decision before implementation.

### D3 — Sales and repair line ownership

**Proposal:** Order items are the only billable lines and own price, discount allocation (if added later), and sale quantity. Repair work details reference an Order item when they concern a billed line. Additional non-billed work/material details may exist on Repair, but must be explicitly typed and must not contribute to sale totals.

**Rationale:** Keeps the POS sale canonical while allowing Repair-specific diagnosis/work information.

**Impact:** Define nullable Repair-to-OrderItem references and a distinct representation for non-billed details. Reports sum Order lines only; additional repair materials are not revenue.

### D4 — Canonical stock-movement source

**Proposal:** A billed/shared line posts stock against its `order_item_id`. Only additional, non-billed tracked consumption posts against its `repair_item_id`. A Repair reference to a billed Order item is descriptive and cannot post another movement.

**Rationale:** One physical stock effect must have one canonical source line.

**Impact:** Store a typed source reference and an idempotency/effect key. Reversal rows must reference the exact original movement. A posted movement is never edited or deleted.

### D5 — Order state machine

**Proposal:** Enforce a constrained graph instead of reproducing the Legacy route's broad direct PATCH behavior:

- `Draft → Quoted | Cancelled`
- `Quoted → InProgress | WaitingForParts | Ready | Cancelled`
- `InProgress → WaitingForParts | Ready | Cancelled`
- `WaitingForParts → InProgress | Ready | Cancelled`
- `InvoicePending → InProgress | WaitingForParts | Ready | Cancelled`
- `Ready → Cancelled`
- `Paid` and `Cancelled` are terminal through ordinary status changes.
- `mark_paid` is a separate authorized operation from `Quoted`, `InvoicePending`, or `Ready`; it is not an arbitrary status update.

**Rationale:** Keeps service work transitions explicit, permits direct POS payment and credit settlement, and prevents generic status changes from bypassing stock posting. This is stricter than the executable Legacy PATCH route and is therefore a behavior change requiring owner approval.

**Impact:** Rust owns transition validation; status history records actor and transition; UI must expose only valid actions. If the owner needs additional transitions, add them explicitly with their stock effect.

## D6–D10: Inventory and Order behavior

### D6 — Stock issue triggers

**Proposal:** For an Order with Repair, issue eligible stock exactly once when work enters `InProgress`. For an Order without Repair, issue eligible stock when `mark_paid` succeeds. If an Order with Repair is paid before work starts, `mark_paid` must issue only if no issue is already posted.

**Rationale:** A repair's work start is its consumption point; a POS-only sale has no work-start event.

**Impact:** Each command must determine whether an issue already exists and post status, movements, and audit atomically. Insufficient stock rejects the entire operation.

### D7 — Edits, cancellation, and unpay after issue

**Proposal:** Lock Order line add/remove/quantity changes once any issue is posted. Cancellation after issue must create exact reversal movements before setting Cancelled. Unpay keeps the Legacy `Paid → Ready` state transition and creates one reversal for the original issue; a second unpay or reversal is rejected. Reopening/reissuing requires a new explicit operation.

**Rationale:** The ledger must record actual compensating events and must not infer returns from an edited line list.

**Impact:** Reversal movements link to original movements; transaction includes state, movement, and audit updates. The assumption that unpay corresponds to stock return must be explicitly confirmed; if it does not reflect shop operations, owner should reject this recommendation and define a separate return workflow.

### D8 — Preflight and stock eligibility

**Proposal:** Aggregate all eligible quantities by product before writing; reject the whole operation if any product is short. Use one canonical `track_stock` flag for ledger eligibility, and disallow `is_service` products from also being tracked stock unless the owner explicitly approves that combination.

**Rationale:** Per-line checks can miss shortages when the same product appears more than once. One flag avoids category-based ambiguity.

**Impact:** Fixed-precision aggregation and all-or-none transaction; product validation and existing data mapping must make `track_stock` semantics explicit.

### D9 — Empty Order mark-paid behavior

**Proposal:** Reject marking an empty Order as Paid.

**Rationale:** The reviewed test expects rejection, and an empty paid Order has no sale lines. The source implementation lacks an explicit guard, so this is a target rule, not a claim about current Legacy behavior.

**Impact:** Add a command invariant and later test it. Reconcile the Legacy test/source discrepancy during approved implementation; no test was run for this proposal.

### D10 — Discount persistence

**Proposal:** Store the order-level discount as integer satang. Recalculate total as `max(0, sum(line_totals) - discount)` after line edits. Discount changes require an explicit authorized action; line changes do not silently reset it.

**Rationale:** The current Legacy recomputation loses discount after item edits because it does not persist the discount field.

**Impact:** Add a discount column/DTO field and validate nonnegative values. This intentionally improves data preservation but differs from the current edit behavior.

## D11–D15: Documents, precision, data, and access

### D11 — InvoicePending

**Proposal:** Treat `InvoicePending` as an Order workflow status only for this phase. Do not create an Invoice, Payment, or PaymentAllocation record unless a separately approved fiscal/tender contract defines its source data.

**Rationale:** The inspected Legacy credit submission sets the status and due date but does not create an Invoice or payment transaction.

**Impact:** Keep due date on the Order; reports must not present the status as proof of a legally issued invoice or cash receipt.

### D12 — Money and quantity precision

**Proposal:** Store monetary values as integer satang. Accept quantity to two decimal places and store it as an integer count of hundredths. Calculate each line using exact integer/rational arithmetic and round half-up to satang once per persisted line; sum persisted line satang and subtract the persisted order discount.

**Rationale:** Avoids `REAL` drift and matches the stated two-decimal Legacy quantity and money scale.

**Impact:** Define maximums and overflow guards. Validate the rounding boundary against Legacy source behavior before parity acceptance; if evidence shows a different Legacy rule, present the difference for owner approval rather than silently changing the proposal.

### D13 — Customer and Vehicle constraints

**Proposal:** Keep Vehicle→Customer optional. Require unique normalized license plate. Require unique normalized phone only when phone is non-empty; allow multiple absent phones. Before any schema migration, produce a duplicate report and require explicit resolution—never auto-merge customers or vehicles.

**Rationale:** Preserves Legacy optional Customer linkage while preventing formatting variants from bypassing uniqueness.

**Impact:** Specify normalization (trim and approved separator/case rules), null handling, and duplicate review in the migration specification. Do not add constraints until Development-clone duplicate analysis is authorized and completed.

### D14 — RBAC grants

**Approved capability matrix:** Use least privilege, enforced by Rust on every protected command. The owner approved this matrix for ADMIN, MANAGER, and EMPLOYEE on 2026-12-18 with no additional corrections. The concrete command and permission-code mapping is recorded in [Phase 1.3 Command Permission Matrix](./phase-1.3-command-permission-matrix.md).

| Capability | ADMIN | MANAGER | EMPLOYEE |
|---|---:|---:|---:|
| Read customers, vehicles, products, orders, dashboard | Yes | Yes | Yes |
| Create/update customers, vehicles, products | Yes | Yes | Yes for customer/vehicle; product writes restricted to Admin/Manager |
| Create/edit Order and mark Paid | Yes | Yes | Yes |
| Cancel Order / delete Draft | Yes | Yes | No |
| Unpay / reverse movements / manual stock adjustment | Yes | Yes for approved operational reversals/adjustments | No |
| Read expenses and operational reports | Yes | Yes | No |
| Create expenses | Yes | Yes | No |
| Delete expenses / view profit and loss | Yes | No by default | No |
| Manage users, roles, permissions, recovery settings | Yes | No | No |

Candidate permission names for state operations remain `orders.mark_paid` and `orders.unpay`; they do not represent receipt of tender or a payment transaction. `OWNER` receives no automatic grants. Exact per-command grants and any narrower financial visibility must be approved before permissions are seeded or enforced.

**Rationale:** Allows employees to perform daily customer/POS work while limiting destructive, financial, and identity administration.

**Impact:** Requires the approved command-to-permission mapping and Rust-side checks. Frontend hiding is supplemental, not authorization. Do not grant `OWNER` any new permission.

### D15 — Existing Repair data and reconciliation

**Proposal:** Preserve all existing Repair records. Map only records with unambiguous relationships and financial meaning; do not synthesize Orders, sale amounts, payment records, or customer links from incomplete Repair data. Report unmatched/ambiguous records for owner resolution. No Production migration or Legacy removal until Development reconciliation and rollback gates pass.

**Rationale:** Avoids data loss and fabricated business meaning while enabling staged migration.

**Impact:** The migration specification must define source-to-target mapping, unresolved-record handling, reconciliation totals, backups, and rollback. This proposal authorizes none of those operations.

## Approved behavior changes requiring parity evidence

These approved decisions intentionally alter or constrain observed Legacy behavior. They must be implemented deliberately and verified against the signed-off target rules:

1. **D5:** the target state graph is stricter than Legacy's executable PATCH behavior.
2. **D7:** item edits lock after issue, and unpay/cancel reverse exact original movements.
3. **D9:** empty Orders cannot be marked Paid, despite the missing source guard.
4. **D10:** discount persists across item edits, unlike current Legacy recomputation.
5. **D12:** line-level half-up rounding must be compared with the effective Legacy Decimal persistence behavior.
6. **D14:** the capability matrix above is approved; the concrete command/permission-code mapping is maintained in the Phase 1.3 matrix.
7. **D15:** unresolved legacy records remain preserved and require reconciliation rather than inferred conversion.

## Approval and remaining gates

The owner approved D1–D13 and D15 on 2026-12-18 and subsequently approved the complete D14 capability matrix above for ADMIN, MANAGER, and EMPLOYEE with no additional corrections. The implementation-specific command/permission mapping is recorded in the Phase 1.3 matrix. `OWNER` receives no new permission. Scoped implementation authorization does not authorize Tauri UI testing, non-test database access, Production changes, or Legacy changes.

Legacy/Production scope remains unspecified and must not be changed until the exact action and target are stated. D15 reconciliation/rollback gates remain binding; approval does not mean Production is ready or authorize bypassing those gates.
