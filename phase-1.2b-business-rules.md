# Phase 1.2B — Order, Inventory, and Legacy Payment Rules

**Status:** Source behavior inventoried; target decisions later approved in part (see current-decision note)  
**Evidence basis:** Existing Phase 1.1/1.2A reviews and the inspected Legacy route/service, Prisma schema, and SQLite schema. This document distinguishes executable source behavior from comments, tests, and proposed target safeguards.  
**Scope:** Business-rule analysis only. No Source, SQLite schema, Legacy, Production, or configuration was changed; no database was accessed, no Launcher/UI was started, and no tests were run.

**Current-decision note:** This document records source analysis and the open decisions as they stood when drafted. The owner later approved D1–D13 and D15 on 2026-12-18; D14 least-privilege principle is approved but command-level grants remain pending. The [Phase 1.2C Owner Decision Record](./phase-1.2c-owner-decision-record.md) is authoritative for current target rules.

## 1. Decisions already approved at architecture level

| Area | Approved direction | Still not approved |
|---|---|---|
| Inventory source | `stock_movements` is the authoritative balance ledger | Movement schema/type names, quantity precision, source references, idempotency implementation, opening balances, and trigger matrix |
| Legacy Payment | Preserve Legacy Paid/unpay state behavior; do not fabricate unsupported payment transactions | Exact behavior for ambiguous/invalid state paths and reversals after edits/cancellation |
| Order schema | Option C approved on 2026-12-18 | Detailed migration mapping and D14 command-level RBAC grants remain gates |
| RBAC | Least-privilege principle approved | Exact command-level grants; candidate state-operation names are `orders.mark_paid` and `orders.unpay`, not payment-transaction permissions |

At the time this analysis was written, these were architectural decisions only and did not authorize code or data operations. The owner later separately authorized source/schema changes, Development-clone access, and Windows UI testing, and requested Phase 1.3 drafts for review before implementation. Legacy/Production scope remains unspecified.

## 2. Source-backed Order rules

### 2.1 Bill submission and pricing

From `orders.ts` and `orderService.ts`:

- Bill submission requires a vehicle and at least one item. Each item must have a product ID or a custom label, and quantity must be positive.
- Product-backed item prices are re-read from the database; a client-supplied price is not authoritative. Custom-label items require a nonnegative manually supplied unit price.
- A line subtotal is `quantity × unitPrice`; order subtotal is the sum of line subtotals.
- Discount is nonnegative, order-level, defaults to zero, and final total is `max(0, subtotal − discount)`.
- Legacy order submission calculates no VAT, even though the current SQLite schema has VAT columns.
- A non-credit submission creates the order in `Quoted`; `credit=true` creates it in `InvoicePending` with a due date 30 days from the submission time. That route does not create an Invoice or Payment record.
- Product warranty defaults are copied to the order item and `warrantyEndDate` is calculated during bill submission. `technicianId` is accepted in the DTO but is not written by the inspected submit service; `technicianName` and metadata are written.
- Draft order creation is a separate endpoint and creates an empty order shell. It assigns a `KAS-YYYYMMDD-XXXX` number using a query performed before the insert transaction.

**Target invariant to review:** preserve product-price re-fetch, custom-line pricing, discount floor, credit status/due date, and no-VAT behavior. Define exact satang/quantity rounding before implementation. Do not populate fiscal/payment tables with inferred values.

### 2.2 Item edits and total calculation

- Adding an item rejects Paid/Cancelled orders, re-fetches product price for a real product, trusts the supplied price for a custom line, and transactionally creates the line and recomputes `totalAmount`.
- Removing an item rejects Paid/Cancelled orders and transactionally deletes the line and recomputes `totalAmount`.
- The add/remove recomputation is the sum of line subtotals; it does not reapply the original order discount. Legacy Order has no dedicated discount field to preserve the discount amount.
- The add-item schema accepts `technicianName`, but not metadata or `technicianId`; the submit DTO and add-item DTO are therefore not equivalent.
- Neither add nor remove updates stock when the order may already have had stock deducted.

**Parity gap:** after adding/removing a line from a discounted bill, or editing after stock issue, the amount/inventory can diverge from the prior state. Whether to reproduce this behavior, preserve the discount separately, or block/compensate such edits is an approval decision—not an assumed porting fix.

## 3. Status behavior: documented workflow vs executable route

`orders.ts` comments document a restricted workflow, but the inspected PATCH handler does not enforce that full transition graph.

### 3.1 Effective PATCH behavior

The endpoint accepts targets `Draft`, `Quoted`, `InProgress`, `WaitingForParts`, `Ready`, `InvoicePending`, or `Cancelled`. It rejects any change when the current state is Paid or Cancelled.

| Current state | Requested target | Executable behavior |
|---|---|---|
| Any nonterminal state | `InProgress`, current is `Quoted` | Calls `markInProgress`; verifies current is Quoted; preflights and deducts stock; updates status transactionally |
| Any nonterminal state | Any allowed target other than the preceding case | Directly updates status; no full transition validation and no stock movement |
| `Paid` or `Cancelled` | Any PATCH target | Rejected |
| Any state | `Paid` via PATCH | Not accepted by the route schema; use `/pay` |

Consequences of the executable route include direct transitions such as Draft→InProgress, WaitingForParts→InProgress, or InvoicePending→InProgress without the `markInProgress` stock path. If subsequently paid while InProgress, `processPayment` skips stock deduction. This conflicts with the documented workflow intent and can leave stock unissued.

### 3.2 Documented transition intent

The route comments state:

- Draft → Quoted or Cancelled
- Quoted → InProgress, WaitingForParts, or Cancelled
- InProgress → WaitingForParts, Ready, or Cancelled
- WaitingForParts → InProgress, Ready, or Cancelled
- Ready → Paid through `/pay`, or Cancelled
- Paid and Cancelled are terminal

Treat this as documented intent, not proven runtime behavior. The owner must decide whether the target follows this graph, preserves the broader executable behavior, or adopts another explicit graph. Any stricter target graph is a behavioral change and must be approved.

## 4. Source-backed Inventory and stock behavior

### 4.1 Legacy stock effects

| Operation | Legacy stock behavior |
|---|---|
| Submit bill / create Draft | No stock change |
| Quoted→InProgress | `markInProgress` calls `deductStock` inside a transaction |
| Pay an order not currently InProgress | `processPayment` calls `deductStock`, then marks Paid |
| Pay an order currently InProgress | Skips stock deduction and marks Paid |
| Unpay | Requires Paid; increments stock for every product-backed, non-service item, then sets status Ready |
| Cancel | No visible stock restoration |
| Add/remove item | No stock update, including when a prior stock issue may have occurred |

`deductStock` skips custom/non-product lines and service products. It performs a per-line stock preflight and then decrements stock transactionally. It does **not** aggregate quantities by product before checking. Two lines for the same product can each pass against the same starting balance and together overdraw it. The current schema has a movement ledger, but Legacy mutates the product stock balance directly.

### 4.2 Ledger rules proposed for approval

The approved ledger direction needs these operational invariants before implementation:

1. A posted stock movement is the evidence for a balance change; balance is derived from signed movements.
2. One physical stock effect has one canonical source line. A Repair line that merely represents a billed Order line must not post a second movement.
3. Use a stable operation/idempotency key so retrying the same command cannot post duplicate issue/return movements. The existing table has generic `reference_type`/`reference_id`, but no evident idempotency key or FK to the source row.
4. Preflight total required quantity **aggregated by product** before inserting any issue movements. On insufficient stock, insert none.
5. Post status, movement, and audit event within one SQLite transaction.
6. A reversal should identify the exact original movement(s); do not recompute the return from an Order that may have been edited.
7. Service and custom lines do not move tracked product stock. Whether `track_stock` or `isService` is the target authority must be aligned with the approved product mapping.
8. Use fixed-precision quantity storage. Legacy uses Decimal(10,2); SQLite movement/repair quantity currently uses `REAL`.

These are target safeguards consistent with Ledger-as-source-of-truth, not evidence that the present schema already enforces them. Movement enum values, source IDs, uniqueness constraints, fixed scale, and reversal policy remain pending.

### 4.3 Candidate source reference by Order schema

| Schema option | Candidate source reference | Duplicate-post protection |
|---|---|---|
| A — Repair aggregate | `repair_item_id` | Only the Repair item posts an issue/return; payment/status transitions are idempotent |
| B — Separate Orders | `order_item_id` for billed product lines; `repair_item_id` only for separately consumed, non-billed repair materials | If both records represent the same stock quantity, designate one canonical line and prohibit the other from posting |
| C — Order core + Repair extension | `order_item_id` for shared/billed lines; `repair_item_id` for additional non-billed material | A Repair reference to a billed OrderItem is descriptive only; it creates no second stock movement |

No option or physical relationship has been approved. The schema must not be changed until the owner selects the source-reference policy with the canonical Order model.

## 5. Legacy Payment behavior and target naming

### 5.1 Mark Paid

- `/orders/:id/pay` rejects missing, already Paid, Cancelled, and Draft orders.
- For non-InProgress orders it attempts stock deduction; for InProgress it skips deduction.
- It changes Order status to Paid in the same Prisma transaction as any stock balance update.
- The request contains no payment method, tendered amount, change, receipt number, or allocation. It does not create a `Payment` or `PaymentAllocation`.
- Paid therefore means a Legacy Order workflow state; it is not a recorded or reconciled cash transaction.

### 5.2 Unpay

- `/orders/:id/unpay` accepts only Paid orders.
- It returns stock for product-backed, non-service lines and sets status to Ready in one transaction.
- It carries no reason, tender reversal, or payment transaction reference.

### 5.3 Permission naming proposal

Use `orders.mark_paid` and `orders.unpay` as **candidate permission codes** rather than `payments.receive`/`payments.reverse`. These names communicate the approved scope: Order state transitions only, not payment capture or reversal. Rust authorization and grants remain pending approval; the ADMIN/MANAGER/EMPLOYEE assignment must not be inferred from this naming decision. `OWNER` receives no new permissions automatically.

### 5.4 Empty-order discrepancy

The inspected `processPayment` implementation has no explicit empty-item guard. The existing `backend/src/__tests__/orderService.test.ts` expects a 400 for an empty order. Do not report the expected behavior as implemented or tested. Resolve whether the target should reject empty orders, and reconcile source/test intent in a later approved implementation/test phase.

## 6. High-impact behavior conflicts requiring decisions

| Issue | Source evidence | Recommended target safeguard | Approval needed |
|---|---|---|---|
| Direct transitions bypass stock issue | Only Quoted→InProgress calls `markInProgress`; other allowed transitions update directly | Enforce one approved state machine and make entry into a stock-issue state post exactly one issue | Yes; differs from broad executable PATCH behavior |
| Duplicate same-product lines can overdraw | Preflight checks each line against the same balance, not aggregated demand | Aggregate required quantity per product before any write | Yes; prevents negative/incorrect balances |
| Edit after issue does not adjust stock | Add/remove item operates on order lines and total only | Either lock item changes after issue, or make an atomic compensating movement/reissue | Yes |
| Cancel after issue does not return stock | Cancel status update has no stock reversal | Require an explicit reversal flow when stock was issued, or retain legacy behavior with a documented inventory discrepancy | Yes |
| Unpay restores every current eligible line | Legacy increments all product-backed lines, not a referenced issue movement | Reverse only original posted issue movement(s), preventing duplicate return; test against legacy normal paths | Yes as ledger implementation detail |
| Discount is not separately stored | Submit applies discount to total; later line edits recompute total from line subtotals | Persist discount as a first-class Order field and recompute total, or prohibit/edit with explicit policy | Yes; field/schema and behavior change |
| Order number allocation races | Number is allocated before the create transaction | Allocate sequence atomically while preserving `KAS-YYYYMMDD-XXXX` | Approval of concurrency-safe implementation; user-facing format unchanged |
| Payment has no cash evidence | Paid status has no tender/payment details | Keep it explicitly as state-only; no Payment row or financial reconciliation claim | Already approved at architecture level |
| Empty-order pay test differs from source | Test expects failure; source has no guard | Choose explicit target behavior; later reconcile test and implementation | Yes |

## 7. Proposed decision matrix for approval

The following matrix separates source facts from proposed rules. **No row is approved by this document unless noted.**

| Action | Observed Legacy effect | Proposed target effect for review | Status |
|---|---|---|---|
| Submit bill | Persist order/items; no movement; status Quoted or InvoicePending | Same; DB price authoritative for product lines; no VAT; one transaction | Proposed parity |
| Start work | Quoted→InProgress issues eligible stock; other paths can bypass this helper | Only an approved transition posts one idempotent issue movement per canonical stock line | Needs state graph approval |
| Mark paid | Mark Paid; issue stock unless current status InProgress; no tender record | Permission `orders.mark_paid`; same state semantics and a single ledger issue if not previously posted | Architecture direction approved; exact state cases pending |
| Unpay | Paid→Ready and increments current eligible items | Permission `orders.unpay`; reverse exact original issue movements once; no payment record | Legacy state approved; reversal detail pending |
| Cancel after issue | Changes status; no visible stock return | Do not permit a silent stock discrepancy; require owner-selected reversal/cancel policy | Pending |
| Add/remove after issue | Allows edits for nonterminal orders; does not adjust stock | Lock, or compensate atomically; do not leave ledger inconsistent | Pending |
| Repeated command/retry | No movement ledger/idempotency behavior exists in Legacy | Idempotent operation key; retry cannot double-post | Proposed ledger safeguard |
| Duplicate product on multiple lines | Per-line preflight can miss aggregate shortage | Aggregate by product and reject before any movement if total is insufficient | Proposed ledger safeguard |
| Empty order payment | Source does not explicitly reject; existing test expects 400 | Select and codify one behavior | Pending |

## 8. Required owner decisions before order implementation

1. Select the target status graph: documented transition intent or another explicitly approved graph. Do not treat the current broad PATCH behavior as a complete state machine.
2. Confirm whether empty orders can be marked Paid.
3. Select behavior for item changes and cancellation after stock has been issued.
4. Confirm stock issue points: Quoted→InProgress, direct payment of a non-InProgress order, and any allowed transition from WaitingForParts.
5. Confirm that unpay reverses the original ledger issue rather than adding stock based only on the current line list.
6. Confirm canonical movement source per Order/Repair option and ensure a shared physical item can post only once.
7. Approve the `orders.mark_paid` / `orders.unpay` naming direction and separately approve role grants; these do not create Payment records.
8. Decide if preserving discounts across item edits requires a first-class discount field in the eventual schema.
9. Reconcile the empty-order test expectation with source in a later approved test phase; no test was run here.

## 9. Current status

**Complete:** source-backed bill, item, status, stock, and Legacy Paid/unpay behavior documented; executable vs commented transitions separated; duplicate-line, bypass, edit/cancel, discount, sequence, and test/source discrepancies identified; permission naming clarified as Order-state operations.  
**Pending:** owner decisions in Section 8, RBAC grants, quantity/money contracts, and canonical Order schema.  
**Not performed:** source/schema changes, database access, data migration, tests, Launcher/UI, Production/Legacy changes, or physical printer/runtime validation.
