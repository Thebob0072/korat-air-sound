# Phase 1.2A — Canonical Order Schema Comparison

**Status:** Decision was deferred at comparison time; Option C was subsequently approved on 2026-12-18  
**Evidence basis:** Existing static review artifacts and source paths listed below; this is not runtime or database evidence.  
**Scope:** Compare three SQLite order models and their field/workflow impacts. No Source, SQLite schema, Legacy, Production, or configuration was changed; no database was accessed, no Launcher/UI was started, and no tests were run.

**Current-decision note:** This is a historical comparison snapshot, not the current decision record. The owner later approved Option C, D2–D15, the D14 role capability matrix, and the D13 normalization rules. See the [Phase 1.2C Owner Decision Record](./phase-1.2c-owner-decision-record.md) and [Phase 1.3 Command Permission Matrix](./phase-1.3-command-permission-matrix.md) for current status.

## 1. Executive outcome

| Decision | Status | Outcome |
|---|---|---|
| Canonical Order schema | **Deferred at comparison time; approved later** | Owner approved C (Order core with optional Repair extension) on 2026-12-18; see the current decision record |
| Inventory | **Approved at architecture level** | `stock_movements` is the balance source of truth; schema and implementation remain pending |
| Payment | **Approved at architecture level** | Preserve Legacy Paid/unpay behavior; do not create unsupported payment records |
| RBAC | Pending | Permission matrix still needs approval |
| Money/quantity precision | Pending | Define satang and fixed-precision quantity representation |
| Customer/vehicle constraints | Pending | Confirm optionality and uniqueness; validate clone data before schema changes |

The original Inventory and Payment architecture approvals did **not** authorize implementation or data operations. The owner later issued separate source/schema, Development-clone, and Windows UI authorizations; these do not authorize unspecified Legacy/Production changes or bypass the D15 gates.

## 2. Source facts relevant to the decision

The comparison is based on:

- Legacy models: [`backend/prisma/schema.prisma`](./backend/prisma/schema.prisma) defines `Order` and `OrderItem`; `Order` stores `orderNumber`, `vehicleId`, status, `totalAmount`, optional `dueDate`, and timestamps. `OrderItem` stores product/custom label, technician values, decimal quantity/prices, metadata, and warranty fields.
- Legacy behavior: [`backend/src/routes/orders.ts`](./backend/src/routes/orders.ts) and [`backend/src/services/orderService.ts`](./backend/src/services/orderService.ts) define list/detail, submission, draft creation, status changes, item edits, payment/unpay, stock deduction, and KAS daily numbering.
- Current SQLite schema: [`frontend/src-tauri/migrations/001_initial_schema.sql`](./frontend/src-tauri/migrations/001_initial_schema.sql) has `repair_orders`, `repair_items`, `repair_status_history`, `products`, `stock_movements`, `invoices`, `payments`, `payment_allocations`, and `document_sequences`; it does **not** have `orders` or `order_items`.
- Current schema versioning/backups: [`frontend/src-tauri/src/database.rs`](./frontend/src-tauri/src/database.rs) applies migrations through version 2. [`frontend/src-tauri/src/backup.rs`](./frontend/src-tauri/src/backup.rs) pins a schema version and required-table manifest, so any future schema addition must update and validate the backup contract in the same approved work.
- Frontend contract: [`frontend/src/types/index.ts`](./frontend/src/types/index.ts) and [`frontend/src/lib/api.ts`](./frontend/src/lib/api.ts) expect `Order`, `OrderItem`, `SubmitBillDto`, and related nested vehicle/product/customer DTOs.
- Derived views: [`backend/src/routes/reports.ts`](./backend/src/routes/reports.ts), [`dashboard.ts`](./backend/src/routes/dashboard.ts), and [`expenses.ts`](./backend/src/routes/expenses.ts) aggregate sales by order status and order items.

## 3. Shared field-by-field mapping

The following table compares what each option must do with every Legacy Order/OrderItem field. “Direct” means the concept fits, not that any migration is approved.

| Legacy field / behavior | Option A — `repair_orders` / `repair_items` | Option B — separate `orders` / `order_items` | Option C — Order core + optional Repair extension |
|---|---|---|---|
| `Order.id` | Direct to `repair_orders.id` | Direct to `orders.id` | Direct to `orders.id`; repair has its own ID |
| `Order.orderNumber` | `repair_orders.document_no`; preserve `KAS-YYYYMMDD-XXXX` and uniqueness | `orders.order_number`; direct mapping | `orders.order_number`; Repair references Order rather than duplicating number |
| `Order.vehicleId` | Direct to `repair_orders.vehicle_id` | Direct to `orders.vehicle_id` | Direct to `orders.vehicle_id`; optional Repair references the same Order/vehicle |
| Customer relationship | Legacy Order does not store `customerId`; it is reachable through Vehicle and may be absent. SQLite `repair_orders.customer_id` is required. Must derive, snapshot, or change nullability | Keep customer indirect through vehicle, matching Legacy; no extra required customer field | Keep customer indirect or add an explicit nullable snapshot only if a requirement needs it; do not make repair-only customer data mandatory for a sale |
| `Order.status` | Could store Legacy tokens in `repair_orders.status`, but mixes sales and repair lifecycle; define explicit state mapping and allowed transitions | Store Legacy tokens in `orders.status`; strongest direct parity | Store sales lifecycle in `orders.status`; Repair has a separate work status. Define which transitions affect each aggregate |
| `Order.totalAmount` | Map to `repair_orders.grand_total_sat`; convert Decimal THB to satang. Must define whether VAT fields remain zero | Map to `orders.total_sat` or `total_amount_sat`; direct financial field | Keep only on Order as canonical sale total; Repair must not duplicate authoritative totals |
| `Order.dueDate` | No direct column in `repair_orders`; add one or link an approved invoice record. Creating an Invoice is not implied by Legacy credit status | Direct nullable `orders.due_date` | Direct nullable `orders.due_date`; Invoice may reference Order only after an invoice contract is approved |
| `Order.createdAt` / `updatedAt` | Map to `created_at` / `updated_at` | Direct timestamp fields | Direct timestamp fields on Order; Repair has its own lifecycle timestamps |
| `OrderItem.id` | Direct to `repair_items.id` | Direct to `order_items.id` | Direct to `order_items.id`; Repair work records reference an OrderItem only where a real relationship exists |
| `OrderItem.orderId` | Map to `repair_order_id` | Map to `order_id` | Map to `order_id`; Repair links to its parent Order separately |
| `OrderItem.productId` | `repair_items.product_id` exists and is nullable | `order_items.product_id` nullable | `order_items.product_id` nullable; stock movements reference the originating item/order |
| `OrderItem.customLabel` | Map to `repair_items.description`; distinguish custom/service/product line with `item_type` | Map to `order_items.custom_label` | Map to `order_items.custom_label`; Repair metadata does not replace the sales line |
| `OrderItem.technicianId` / `technicianName` | Not represented in `repair_items`; add fields or use a defined technician relation. `assigned_user_id` is order-level, not item-level | Add matching optional item fields to `order_items` | Keep technician assignment on Repair/work records if operational; preserve Legacy free-text name on sales item only if required |
| `OrderItem.quantity` | Existing column is SQLite `REAL`, not acceptable for a fixed-precision ledger; migrate to a documented scaled integer/decimal representation | Add a fixed-precision quantity column, matching Legacy `Decimal(10,2)` | Same as B for sale quantity; Repair labor/parts quantity needs an explicit shared unit/precision contract |
| `OrderItem.unitPrice` | Map to `unit_price_sat` | Map to `unit_price_sat` | Map to `unit_price_sat` on the single sales item |
| `OrderItem.subtotalPrice` | Map to `line_total_sat`; define line rounding and whether item discounts/tax are zero | Map to `subtotal_sat`/`line_total_sat` | Map to the canonical sales line total; do not duplicate it in Repair |
| `OrderItem.metadata` | No direct JSON field in `repair_items`; add a JSON/text field or normalize by approved item type | Add nullable metadata JSON/text field to `order_items` | Keep technical metadata on sales item or Repair detail by approved ownership; must not be silently dropped |
| `warrantyMonths` / `warrantyEndDate` | Not represented in `repair_items`; add columns or define a product/order-item extension | Add matching nullable columns to `order_items` | Keep warranty on the sales item; Repair may display it but should not become a second source |
| Discount | Legacy has order-level discount and floors total at zero; `repair_orders.discount_sat` exists | Add `discount_sat` to `orders`; preserve source formula | Keep discount on Order; Repair does not recalculate it |
| VAT/tax | SQLite Repair tables have VAT fields; Legacy order submission currently computes no VAT | Keep VAT absent/zero for parity unless separately specified | Keep VAT absent/zero on Order for parity; fiscal invoice/tax behavior requires a separate approved contract |
| Status history | `repair_status_history` exists, but its actor/semantics are repair-oriented | Add `order_status_history` or use generic audit log with a clearly defined event contract | Add sales `order_status_history`; retain repair work history separately |
| Delete behavior | `repair_items` currently does not declare the Legacy order-item cascade; must explicitly preserve safe Draft-only deletion | Match Legacy Draft-only delete and cascade only its line items | Same as B; deleting an Order with a Repair/Invoice relation must be prohibited or follow an approved reversal path |
| Stock issue/return | Reference `stock_movements` to Repair/RepairItem; status must not double-post movements | Reference `stock_movements` to Order/OrderItem | Reference movements to the canonical OrderItem; Repair status can request an issue but must not post a second movement |
| Invoice/payment relation | Current `invoices.repair_order_id` exists, but Legacy Paid does not include tender data and credit does not create an Invoice | Current `invoices` has no `order_id`; add only with an approved fiscal document feature | Prefer an Invoice→Order relation when that feature is approved; do not equate Order Paid with a payment record |
| Audit | Generic `audit_logs` can record writes; Repair status history can record work-state changes | Generic `audit_logs` plus an order status history table | Generic audit for both; separate sales/work histories prevent mixed semantics |

### Common precision and ledger constraints

- Legacy prices/amounts use decimal THB with two fractional digits; SQLite monetary fields are integer satang. Preserve values using an explicit conversion and approved rounding point.
- Legacy quantities are Decimal(10,2), but the current SQLite repair/stock quantity columns use `REAL`. A ledger-first implementation must not introduce floating-point drift. Choose a scaled integer or exact decimal-text representation before schema work.
- Ledger balance is the sum of posted movements. For each issue/return/adjustment, define movement sign, movement type, source reference, actor, branch context, and an idempotency key. Existing `stock_movements` has no evident unique idempotency key and uses `REAL` quantity.
- In the same SQLite transaction, update the business status, write required stock movements, and write the audit event. A retry must not duplicate the stock effect.
- For parity, keep `Paid` as an Order status and do not manufacture `payments` or `payment_allocations`. The existing payments tables remain available for a future, explicitly defined tender/receipt contract.

### Inventory movement source reference (required decision)

The current SQLite `stock_movements` schema has generic `reference_type`/`reference_id` fields, but no visible foreign key or idempotency key. The source reference must be chosen with the canonical Order model:

| Model | Candidate movement reference | No-double-post rule |
|---|---|---|
| A — Repair aggregate | `reference_type = repair_item`, `reference_id = repair_items.id` | Repair item owns the inventory effect; status/payment transitions must not create another movement for the same issue |
| B — Separate Orders | `order_item` for sale items; `repair_item` only for separately consumed, non-sale repair materials | If a Repair item represents the same physical product quantity as a sale item, only one of those sources may post the movement |
| C — Order + optional Repair | `order_item` for billable/shared items; `repair_item` only for additional non-billed repair materials | A Repair item that merely points to a sale item never posts a second movement; the canonical source item and issue phase determine idempotency |

Across all options, one physical stock effect must have one canonical source line. A reversal should link to the original posted movement and must not re-derive quantities from a later-edited Order. This is a proposed invariant; source key shape, unique constraints, and quantity representation remain pending schema approval.

## 4. Option analysis

### Option A — Use `repair_orders` / `repair_items` as the canonical Order

**Fit:** strongest if the business confirms every POS sale is fundamentally a vehicle repair/service ticket and Repair Order is the single customer-facing workflow.

**Advantages**

- Reuses much of the current SQLite table family and its `repair_status_history`.
- One aggregate simplifies the source for sales reports and dashboard totals.
- Avoids having two independent sale totals for the same work.

**Costs and risks**

- Requires mapping sale lifecycle to a repair lifecycle even when no diagnosis, complaint, or repair work exists.
- `repair_orders.customer_id` is mandatory while Legacy links customer indirectly through a vehicle and permits an unlinked vehicle.
- `repair_orders` has required branch/creator fields absent from Legacy Order; commands must provide safe local context.
- `due_date`, technician item fields, metadata, and warranty fields are missing; status semantics and item cascade behavior need schema changes.
- The existing Repair VAT fields could accidentally imply tax behavior that Legacy does not calculate.
- Existing `repair_items.quantity REAL` conflicts with the approved precise-ledger direction.

**Impact:** fewer aggregate tables, but more semantic changes to the established Repair model. High risk unless all sales are confirmed to be repair jobs.

### Option B — Add separate `orders` / `order_items`

**Fit:** strongest for immediate Legacy parity and lowest ambiguity in reproducing the current POS APIs.

**Advantages**

- Mirrors Legacy fields, state names, API response contracts, and existing UI types most directly.
- Keeps the Repair Order workflow independent and avoids forcing every POS transaction into repair-specific fields.
- Sales reports use a single, clear `orders` source.
- Allows parity tests for status, discount, due date, item metadata, and order numbering without first rewriting Repair semantics.

**Costs and risks**

- Adds a second business aggregate beside `repair_orders`; policies are needed to prevent two separate totals/stock effects for one job.
- Reporting and Dashboard must deliberately select either sales Orders or Repairs as revenue source; counting both would double-count.
- `invoices` currently references `repair_orders`/`quotations`, not `orders`; invoice linkage remains a separate schema decision.
- Needs new order status history, indices, DTO/repository code, and backup manifest/schema-version updates.
- It may become a temporary duplicate if the business later confirms that every order should be a repair ticket.

**Impact:** best short-term parity; higher long-term duplication risk unless the relationship with Repair Orders is explicit.

### Option C — Order as the sales aggregate; optional Repair Order extension

**Fit:** strongest if POS is the canonical sale and only some sales need additional repair workflow data.

**Shape**

- `orders` / `order_items` own the sale identity, number, vehicle, customer context, prices, discount, due date, sales status, and stock reference.
- A Repair Order is optional and refers back to one Order (or the approved cardinality); it owns complaint, diagnosis, odometer, work assignment, repair notes, and work-state history.
- Sales line amounts and stock effects have one source of truth. Repair views may reference sales lines rather than copy their money/quantity.
- The current `repair_items` financial fields would need a deliberate transition: either reference an `order_item_id` and keep only repair-specific detail, or remain a separate repair-only line type with an explicit rule preventing duplicated revenue/stock.

**Advantages**

- Separates the sales/payment-state lifecycle from repair execution.
- Supports POS sales that do not need a full repair workflow while allowing the Repair UI to extend the same sale.
- Gives Reports/Dashboard a canonical sales source and avoids mixing repair-state counts with sale-state counts.
- Preserves Legacy Order API semantics while retaining the existing Repair concept.

**Costs and risks**

- Adds a relation and lifecycle coordination between Order and Repair Order.
- Cardinality must be decided: zero/one repair per Order, or potentially multiple; no source evidence establishes this.
- Existing `repair_orders` monetary totals and `repair_items` prices can duplicate Order data unless removed, derived, or constrained.
- Requires `invoices` relation design if invoices are later generated from sales Orders.
- More upfront modeling than B and more complex than A.

**Impact:** cleaner separation of sales and work execution, but requires the most explicit relationship design. This option is not yet approved.

## 5. Comparative assessment

| Criterion | A — Repair aggregate | B — Separate Orders | C — Order + optional Repair |
|---|---|---|---|
| Legacy field mapping | Medium/low; several fields need new columns or reinterpretation | High; most fields map directly | High for sale fields; explicit Repair relation required |
| Matches current SQLite tables | Highest table reuse | Lowest; adds an Order family | Adds Order family and evolves Repair relationship |
| Sales without Repair workflow | Awkward unless Repair semantics are relaxed | Direct | Direct |
| Duplicate monetary totals | Low if Repair is the only aggregate | High if Orders and Repairs both represent a sale | Low if Order owns all sale amounts; depends on removing duplicate Repair totals |
| Dashboard/report source | One Repair aggregate | Must define whether Repairs count as sales | One canonical Order aggregate |
| Legacy status parity | Requires adapting repair lifecycle | Most direct | Direct for sale; separate repair lifecycle |
| Implementation scope | Medium, but semantic/schema changes are significant | Medium/high due new tables and commands | Highest upfront, with clear long-term ownership if relation is approved |
| Primary unresolved question | Are all sales repair jobs? | How do Orders and Repairs relate? | What is the cardinality and ownership of repair lines/status? |

No numeric score is assigned because no measured cost/benefit data exists and the business decision is not reducible to an objective score.

## 6. Workflow impact by option

| Workflow | A — Repair aggregate | B — Separate Orders | C — Order + optional Repair |
|---|---|---|---|
| POS `submit_bill` | Creates a Repair Order even for a sale without repair notes | Creates an Order | Creates an Order; optionally attaches Repair |
| Draft/edit/quote | Uses repair status field; must map Draft/Quoted precisely | Uses Legacy order states | Sales states stay on Order; repair state is separate |
| Start work / issue stock | Repair transition could issue stock, but must be idempotent with Paid | Order status triggers stock movement | Repair work action requests issue against canonical OrderItems |
| Mark paid / unpay | Repair status + ledger movement | Order status + ledger movement | Order status + ledger movement; Repair state should not be overwritten |
| Credit / due date | Add due date or create invoice relation | Direct due date on Order | Direct due date on Order; invoice optional later |
| Dashboard active work | Reads Repair statuses; sales and work views may be coupled | Requires a separate repair query if there is a Repair module | Reads Orders for sales/receivables and Repairs for active work |
| P&L / reports | Derive sales from repair lines; confirm repair-only work treatment | Derive sales from Orders; exclude Repairs as duplicate | Derive sales from Orders only; Repair contributes operational details, not a second sale |
| Delete Draft | Must safely remove Repair item/status/audit relations | Match Legacy Draft-only deletion | Match Legacy Draft-only deletion and reject if a Repair/Invoice prevents it |

## 7. Recommended decision path

**At the time this comparison was completed, the decision was deferred.** The conditional guidance below records the analysis basis only. On 2026-12-18 the owner approved Option C; do not treat the following alternatives as currently open.

- Choose **A** only if the business confirms that every sale/order is a repair/service ticket and accepts adding required Legacy fields to the Repair schema.
- Choose **B** if the immediate goal is the closest possible Legacy parity and the business is willing to manage two aggregates with an explicit no-double-counting policy.
- Consider **C** if POS sales are the canonical financial record and Repair is optional operational detail. This is the preferred direction for review because it makes sales and work execution separate while preserving one source for totals and stock; however, it requires a confirmed relationship cardinality and a plan for existing `repair_items` financial fields.

These questions were open at comparison time. Approved answers are now recorded in Phase 1.2C; remaining D14 command-grant and D15 detailed-mapping gates are listed there.

1. Can an Order have zero, one, or multiple Repair Orders? Can a Repair Order exist without an Order, and can one Repair Order reference multiple Orders?
2. Is every bill still required to have a vehicle, and can that vehicle have no Customer?
3. If an Order has Repair details, are work parts the same rows as sales `order_items`, or can repair work add non-billed/material-only rows? Which item ID is the canonical movement source in each case?
4. Which actor/status transition posts stock: quoted→in-progress, paid, or both depending on current state? What happens on cancellation or item removal after issue?
5. Does `InvoicePending` remain only an Order status, or does the business require an invoice document now? Legacy currently does not create one in `submitOrder`.
6. Should Repair status history and Order status history be separate? (Recommendation: yes.)
7. Is `Paid` only a workflow state for now, with no tender detail? (Already approved for the first parity phase.)
8. What exact fixed quantity scale is needed for film/material quantities, given Legacy Decimal(10,2)?
9. How should old `repair_orders`/`repair_items` records be treated when the new Order aggregate is introduced? This requires a separate data mapping/reconciliation approval; do not migrate them in this phase.

## 8. Follow-up recorded at comparison time

1. The owner subsequently selected Option C and approved its relationship, movement-source, status, stock, discount, money, and customer/vehicle rules in Phase 1.2C.
2. D14 command-level permission codes/grants remain pending owner approval.
3. D15 detailed source-to-target mapping and reconciliation remain required before any migration/cutover.
4. Prepare a versioned SQLite migration and backup-manifest impact design from the approved rules; this comparison does not authorize applying a migration.

## 9. Status at comparison completion and later decision update

**Complete at comparison time:** static three-option comparison; Order/OrderItem field mapping; identified required columns, relationships, and workflow impacts.  
**Later owner decision (2026-12-18):** Option C and D1–D15 approved, including the D14 role capability matrix and D13 normalization rules.  
**Not performed:** source edits, schema edits, database access, migration/cutover, tests, Launcher/UI, Production/Legacy changes, or printer/runtime verification.
