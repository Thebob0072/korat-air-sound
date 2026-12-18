# Phase 1.1 — Tauri Migration Implementation Plan

**Status:** Proposed for review; implementation not started  
**Evidence basis:** Static source review, including [`express-to-tauri-migration-audit.md`](./express-to-tauri-migration-audit.md)  
**Scope of this document:** Static source review, target architecture proposal, API inventory, and future implementation/test plan only. Route handlers, frontend call sites, schemas, and existing test source were read. No source, Legacy, Production configuration, or database was changed; no database was queried, no Launcher/Tauri UI was started, and no tests were run.

## 1. Objective and constraints

Move the Windows product's business-data path from Express/HTTP to Tauri 2 commands, Rust, and local SQLite. Keep React/TypeScript as the Tauri UI, enforce authorization in Rust, and make normal business operation local/offline.

This plan does **not** authorize implementation, SQLite migration execution, data import/reconciliation, cutover, production configuration changes, Legacy changes/removal, or Windows UI/hardware testing. Express/Prisma/MySQL remain read-only behavioral references until separate parity and data-migration approval.

Project constraints retained:

- One fixed business context; no business selection or multi-tenant UX. Existing `businesses`/`branches` rows may remain as a single seeded context until a separately approved schema decision.
- Multiple local users with `ADMIN`, `MANAGER`, and `EMPLOYEE` roles.
- Preserve `OWNER` assignments as legacy state; do not grant it new permissions automatically or silently convert it.
- SQLite stores money in integer satang; Legacy and current React API DTOs expose decimal THB values.
- Do not infer new VAT behavior from SQLite columns. The reviewed Legacy order path calculates no VAT.

## 2. Source-review findings that block safe implementation

1. SQLite schema versions 1–2 contain `repair_orders`/`repair_items`, `products`, and a `stock_movements` ledger, but no `orders`/`order_items` tables. Legacy Prisma uses `orders`/`order_items`. Their relationship and status mapping must be approved before any domain migration.
2. SQLite product fields (`product_name`, `cost_sat`, `selling_price_sat`, no stored `stock_quantity`) differ from Legacy (`name`, Decimal prices, `stockQuantity`). Inventory must be mapped to the ledger without losing fractional quantities.
3. SQLite `vehicles.customer_id` is `NOT NULL` and `license_plate` is not unique; Legacy allows an unlinked vehicle and uniquely constrains the plate. SQLite `customers.name` is `NOT NULL`, while Legacy permits phone-only customers and uniquely constrains phone. Existing data must be checked before adding constraints; no such check was run.
4. The current vehicle Tauri structs serialize/deserialize snake_case, but the frontend DTO is camelCase. In addition, Rust requires `customer_id` and `province`, while the UI DTO makes `customerId` optional and does not send `province` separately.
5. Legacy order behavior has edge cases that need explicit parity decisions: adding/removing items after stock was deducted, cancelling an in-progress order without restocking, and `unpay` always restoring stock. Do not silently “fix” these during the port.
6. Google OAuth routes and HTTP-backed operations are not covered by the Tauri command RBAC. They must not be used by the desktop product as a fallback. The Express API router has no visible auth/permission middleware in the inspected entrypoint/handlers.
7. The API client still has many Axios-only methods; `VITE_API_URL` points to Cloud Run in production configuration. The config was read only and must not be changed before local command parity and explicit cutover approval.
8. The existing `orderService.test.ts` expects payment of an empty order to fail, but the reviewed `processPayment` source has no explicit empty-item guard. The test expectation is not evidence that the implementation currently enforces it; reconcile this discrepancy before using the test as a parity baseline. No tests were run.

### Required design gates before schema or command implementation

| Gate | Decision needed | Recommendation for review |
|---|---|---|
| Canonical order storage | Choose among the three models compared in Phase 1.2A: A) `repair_orders`/`repair_items` as the aggregate, B) separate `orders`/`order_items`, or C) Order as the sales aggregate with an optional Repair extension | No option is selected or preferred by this plan. Record the owner's choice, Order–Repair cardinality, field ownership, and status mapping in the Phase 1.2C Owner Decision Record before implementation. |
| Inventory balance | **Approved at architecture level:** `stock_movements` is the source of truth | Keep the ledger authoritative. Movement types, fixed-precision quantity representation, reversal policy, opening balance, and idempotency remain implementation details to finalize before schema changes. |
| Customer/vehicle constraints | Preserve Legacy optionality/uniqueness in SQLite | Make customer name/phone and vehicle/customer semantics match the accepted Legacy behavior. Validate existing clone data before rebuilding tables or creating unique indices. |
| Money and rounding | THB decimal input to integer satang | Store unit/line/order/discount values in satang and quantity at the approved precision. Specify rounding at the same persistence boundary as Legacy Decimal(12,2); do not introduce VAT. |
| Role grants | Approve the proposed matrix below | Keep ADMIN full; restrict destructive/reversal and profit visibility; grant only daily-work permissions to EMPLOYEE. No grants to OWNER by default. |
| Payment representation | **Approved at architecture level:** preserve Legacy payment state behavior | Keep mark-paid/unpay state transitions and stock behavior; do not fabricate `payments`/`payment_allocations` records. Exact inventory reversal behavior and any future tender contract remain separate gates. |

## 3. API migration inventory — all 32 Express routes

Priorities: **P0** = required for local customer/product/POS operation; **P1** = operational parity/analytics/printing; **Legacy-only** = not part of local desktop sign-in and remains untouched. SQLite names below are candidate targets from migrations 001–002, not an approved source-to-target mapping.

| # | Existing API | Frontend call site | Existing business logic | Proposed Tauri command / Rust permission | Candidate SQLite tables | Dependencies / priority |
|---:|---|---|---|---|---|---|
| 1 | `GET /api/auth/google` | `SignupPage.tsx` redirects to OAuth; page is not mounted in `App.tsx` | Starts Google OAuth; depends on client credentials and remote identity service | **No desktop command**; existing local `get_auth_status`/`login`/`bootstrap_admin` are the desktop auth path | `users`, `user_roles`, `roles` | Google/Express; **Legacy-only** |
| 2 | `GET /api/auth/google/callback` | OAuth redirect target; no direct UI/API wrapper call | Exchanges OAuth code and redirects to Signup page | **No desktop command**; do not add OAuth to offline local auth | No new table; local auth uses `users`/`user_roles` | Google token/userinfo services; **Legacy-only** |
| 3 | `GET /api/customers` | `getCustomerList` → `CustomersPage.tsx`; desktop adapter currently calls search and synthesizes stats | Search, pagination (max 100), paid-order revenue/count, vehicle count, last visit | `list_customers(CustomerListQuery)`; `customers.read` | `customers`, `vehicles`, candidate order/items tables | Prisma/MySQL; **P0** |
| 4 | `GET /api/customers/search` | `getCustomerList` delegates to `searchCustomers`; web uses this route, Tauri invokes existing `search_customers` | Empty query returns `[]`; name/phone contains search; includes vehicles; limit 10 | Keep/extend `search_customers(CustomerSearchInput)`; `customers.read` | `customers`, `vehicles` | Existing Tauri command is narrower (limit 100 and empty query matches all); align contract; **P0** |
| 5 | `GET /api/customers/:id` | `getCustomerDetail` → `CustomerDetailPage.tsx`; HTTP-only today | Full customer, vehicles, orders/items/products history; 404 if missing | `get_customer(CustomerId)`; `customers.read` | `customers`, `vehicles`, candidate orders/items/products | Prisma include graph; **P0** |
| 6 | `POST /api/customers` | `createCustomer` → `CustomersPage.tsx`, `VehicleRegistrationModal.tsx` | Requires name or phone; phone duplicate returns 409; create customer | Keep/extend `create_customer(CreateCustomerInput)`; `customers.write` | `customers`, `audit_logs` | Tauri command exists but name is required and phone uniqueness is not enforced by current SQLite command/schema; **P0** |
| 7 | `GET /api/vehicles/search` | `searchVehicles` → `SearchBar.tsx`, `POSDashboard.tsx` | Flexible Thai plate variants plus customer phone/name; includes customer; limit 10 | Keep/extend `search_vehicles(VehicleSearchInput)`; `vehicles.read` | `vehicles`, `customers` | Current Tauri search only plate/province, limit 100; **P0** |
| 8 | `GET /api/vehicles/:id` | `getVehicle` wrapper exists; no active UI caller found | Vehicle with customer and full order history; 404 if missing | `get_vehicle(VehicleId)`; `vehicles.read` | `vehicles`, `customers`, candidate orders/items/products | Prisma include graph; **P0** |
| 9 | `POST /api/vehicles` | `createVehicle` → `VehicleRegistrationModal.tsx`; wrapper still HTTP | Validates plate; optional customer; unique plate; returns customer | Keep/extend `create_vehicle(CreateVehicleInput)`; `vehicles.write` | `vehicles`, `customers`, `audit_logs` | Existing Rust DTO is incompatible with UI (required customer/province; snake_case); **P0** |
| 10 | `PATCH /api/vehicles/:id/link` | No API wrapper or active UI caller found | Links an unowned vehicle to a UUID customer; returns vehicle/customer | `link_vehicle_customer(LinkVehicleCustomerInput)`; `vehicles.write` | `vehicles`, `customers`, `audit_logs` | Requires ownership/FK validation; **P0** |
| 11 | `GET /api/products` | `getProducts` → `ProductsPage.tsx`, `AirConModal.tsx`, `SoundModal.tsx`, `OrderDetailPage.tsx`, `POSDashboard.tsx` | Optional category and name/SKU search; sorted category/name | `list_products(ProductQuery)`; `products.read` | `products`, optionally `stock_movements` | Prisma/ProductCategory; map satang and ledger balance; **P0** |
| 12 | `GET /api/products/:id` | No `getProduct` wrapper/caller found | Fetch by id; 404 if missing | `get_product(ProductId)`; `products.read` | `products`, `stock_movements` | API contract exists but frontend does not consume it; **P1** |
| 13 | `POST /api/products` | `createProduct` → `ProductsPage.tsx`, `AirConModal.tsx`, `SoundModal.tsx` | SKU/name required; category enum; nonnegative prices; stock quantity currently validated as integer; unique SKU | `create_product(CreateProductInput)`; `products.write` | `products`, `stock_movements`, `audit_logs` | Legacy Zod schema omits some Prisma/frontend fields (`isService`, warranty); decide accepted fields before port; **P0** |
| 14 | `PUT /api/products/:id` | `updateProduct` → `ProductsPage.tsx` | Partial update; product date converted to Date; Prisma update | `update_product(UpdateProductInput)`; `products.write` | `products`, optionally `stock_movements`, `audit_logs` | Avoid treating direct stock edits as untracked balance changes; **P0** |
| 15 | `DELETE /api/products/:id` | `deleteProduct` → `ProductsPage.tsx` | Deletes by id; FK-referenced product may fail | `delete_product(ProductId)`; `products.delete` | `products`, `order_items`/`repair_items`, `stock_movements`, `audit_logs` | Do not cascade-delete sales history; return explicit conflict or use approved archival behavior; **P0** |
| 16 | `GET /api/orders` | `getOrders` → `OrdersPage.tsx`, `ReceivablesPage.tsx` | Optional status filter; newest first; includes vehicle/customer and items/product | `list_orders(OrderQuery)`; `orders.read` | Candidate `repair_orders`, `repair_items`, `vehicles`, `customers`, `products` | SQLite has no `orders`/`order_items`; mapping gate blocks implementation; **P0** |
| 17 | `GET /api/orders/:id` | `getOrder` → `OrderDetailPage.tsx` | Full order DTO with vehicle/customer and items/product; 404 if missing | `get_order(OrderId)`; `orders.read` | Same as route 16 | Candidate repair aggregate/status translation required; **P0** |
| 18 | `POST /api/orders/submit` | `submitBill` → `CheckoutModal.tsx`, `POSDashboard.tsx` | Atomic bill; re-fetches product prices; custom item may use supplied price; line subtotal is quantity × unit price; discount subtracts from subtotal, floor at zero; `credit` sets `InvoicePending` and due date +30 days; creates `Quoted` otherwise | `submit_bill(SubmitBillInput)`; `orders.create` | Candidate `repair_orders`, `repair_items`, `vehicles`, `customers`, `products`, `document_sequences`, `audit_logs` | `orderService.submitOrder`; one DB transaction; no VAT computation; **P0** |
| 19 | `POST /api/orders` | `createOrder` wrapper exists; no active UI caller found (test mock only) | Creates empty Draft shell after vehicle existence check; allocates KAS daily number | `create_draft_order(CreateDraftOrderInput)`; `orders.create` | Candidate order/repair tables, `vehicles`, `document_sequences`, `audit_logs` | Current sequence query is not atomic; preserve `KAS-YYYYMMDD-XXXX` while making allocation transactional; **P1** |
| 20 | `PATCH /api/orders/:id/status` | `updateOrderStatus` → `POSDashboard.tsx`, `OrdersPage.tsx`, `OrderDetailPage.tsx` | Blocks changes from Paid/Cancelled; Quoted→InProgress calls stock deduction; other allowed status values update directly | `set_order_status(SetOrderStatusInput)`; `orders.status.write`; require `orders.cancel` for Cancelled | Candidate order/repair tables, `repair_status_history`, `products`/`stock_movements`, `audit_logs` | Existing route does not enforce every documented transition; record actual behavior and get approval for stricter transitions; **P0** |
| 21 | `POST /api/orders/:id/items` | `addOrderItem` → `OrderDetailPage.tsx` | Rejects terminal orders; re-fetches real product price; custom item uses input price; creates item and recomputes total transactionally | `add_order_item(AddOrderItemInput)`; `orders.items.write` | Candidate order/items, `products`, `audit_logs` | Legacy handler does not persist `technicianId` or `metadata` accepted by the POS submit DTO; **P0** |
| 22 | `DELETE /api/orders/:id/items/:itemId` | `removeOrderItem` → `OrderDetailPage.tsx` | Rejects terminal orders; deletes item and recomputes total in one transaction | `remove_order_item(RemoveOrderItemInput)`; `orders.items.write` | Candidate order/items, `audit_logs` | Define behavior if inventory was already issued before item removal; **P0** |
| 23 | `DELETE /api/orders/:id` | No frontend wrapper/caller found | Deletes only Draft orders | `delete_draft_order(OrderId)`; `orders.delete_draft` | Candidate order/items, `audit_logs` | Preserve Draft-only guard; no cascade beyond line items; **P1** |
| 24 | `POST /api/orders/:id/pay` | `processPayment` → `CheckoutModal.tsx`, `OrderDetailPage.tsx` | Rejects missing/already Paid/Cancelled/Draft; deducts tracked product stock unless already deducted at InProgress; marks Paid in transaction; no payment method/tender is submitted | `mark_order_paid(OrderId)`; candidate permission `orders.mark_paid` | Candidate order/repair tables, `products`/`stock_movements`, `audit_logs`; do not fabricate `payments` row | `orderService.processPayment`; test regression cases exist in `backend/src/__tests__/orderService.test.ts`; **P0** |
| 25 | `POST /api/orders/:id/unpay` | `unpayOrder` → `OrderDetailPage.tsx` | Paid→Ready and returns product stock in a transaction | `unpay_order(UnpayOrderInput)`; candidate permission `orders.unpay` | Candidate order/repair tables, `products`/`stock_movements`, `audit_logs` | Legacy has no reason/tender reversal; inventory restoration rules need explicit parity review; **P0** |
| 26 | `POST /api/hardware/print` | No caller of HTTP `usePrinter`/route found; `OrderDetailPage.tsx` uses Web Bluetooth hook instead | Validates snake_case receipt payload; sends to USB ESC/POS printer; maps no-device/driver/paper errors | `print_receipt(PrintReceiptInput)`; `printing.execute` plus order-read authorization | Read-only order/items/products/customer/vehicle | Express `PrinterController`, `escpos-usb`, WinUSB driver; **P1** |
| 27 | `GET /api/reports/summary` | `getReportSummary` → `ReportsPage.tsx` | Paid revenue totals; daily/monthly series; category revenue/order counts; days bounded 7–90, months 3–36 | `get_report_summary(ReportQuery)`; `reports.read` | Candidate order/items, `products` | `reports.ts`; timezone/date-boundary parity required; **P1** |
| 28 | `GET /api/dashboard` | `getDashboard` → `Dashboard.tsx`, `Sidebar.tsx` | Revenue periods; latest 15 active orders; credit totals/overdue count; latest 10 paid orders; new customers this month | `get_dashboard()`; `dashboard.read` | Candidate order/repair tables, `vehicles`, `customers`, `products` | Depends on approved order/status mapping; **P1** |
| 29 | `GET /api/expenses` | `getExpenses` → `ExpensesPage.tsx` | Date filter; defaults from Jan 1 to current day; descending date | `list_expenses(ExpenseQuery)`; `expenses.read` | `expenses`, `suppliers` | Legacy decimal THB→satang; **P1** |
| 30 | `POST /api/expenses` | `createExpense` → `ExpensesPage.tsx` | Validates category, description, positive amount at 0.01 precision, YYYY-MM-DD date, note; creates expense | `create_expense(CreateExpenseInput)`; `expenses.write` | `expenses`, `audit_logs` | Require actor/default branch; preserve date semantics; **P1** |
| 31 | `DELETE /api/expenses/:id` | `deleteExpense` → `ExpensesPage.tsx` | Deletes expense by id | `delete_expense(ExpenseId)`; `expenses.delete` | `expenses`, `audit_logs` | Use transaction and audit; decide whether deleting posted expenses is allowed; **P1** |
| 32 | `GET /api/expenses/summary` | `getPnlSummary` → `ExpensesPage.tsx` | Revenue from Paid orders; COGS from linked product cost × quantity; expenses totals/by-category; gross/net profit and margins | `get_pnl_summary(PnlQuery)`; `reports.pnl.read` | Candidate order/items, `products`, `expenses` | Legacy business definition; excludes custom-item COGS; **P1** |

`GET /health`, `/api-docs`, and `/api-docs.json` are service/diagnostic endpoints in addition to the 32 business/auth routes. They are not desktop product commands; leave them in the read-only Legacy service and do not bundle a dependency on them.

## 4. Proposed Rust domain architecture

Keep the existing single `AppDatabase`/SQLite connection and `auth::require_permission` pattern. Add domains incrementally; Tauri command handlers should be thin adapters and must not contain SQL or business calculations.

```text
frontend/src-tauri/src/
  lib.rs                         # registers commands; shared app state only
  database.rs                    # connection, WAL, versioned migrations
  auth.rs                        # local session and permission checks
  money.rs                       # satang conversion and rounding policy
  domains/
    customers/{commands,dto,service,repository}.rs
    vehicles/{commands,dto,service,repository}.rs
    products/{commands,dto,service,repository}.rs
    inventory/{commands,dto,service,repository}.rs
    orders/{commands,dto,service,repository}.rs
    payments/{commands,dto,service,repository}.rs
    expenses/{commands,dto,service,repository}.rs
    reports/{commands,dto,service,repository}.rs
    dashboard/{commands,dto,service,repository}.rs
    printing/{commands,dto,service,windows_spooler}.rs
  migrations/
    003_business_domain_parity.sql # only after the order/schema gate
```

`lib.rs` currently contains `AppDatabase` and customer/vehicle handlers. Extract shared state only as needed; do not combine this migration with unrelated refactoring. New Rust request/response structs should use `#[serde(rename_all = "camelCase")]` at the frontend boundary. Repositories use parameterized SQL; services own validation, transaction boundaries, money and workflow rules; command handlers obtain the DB lock, check RBAC, call services, then return DTOs. Every write that changes business state also writes its audit record in the same SQLite transaction.

| Domain | Commands and DTO shape | Service responsibility | Repository/table boundary |
|---|---|---|---|
| Vehicles | `search_vehicles(VehicleSearchInput { query })`, `get_vehicle(VehicleId)`, `create_vehicle(CreateVehicleInput { licensePlate, province, customerId?, brand?, model?, modelYear? })`, `link_vehicle_customer(LinkVehicleCustomerInput { vehicleId, customerId })`; output `VehicleDto` with camelCase `customerId`, `licensePlate`, `modelYear` and optional nested customer | Search parity (plate variants + customer name/phone); validate FK/uniqueness; preserve optional-customer decision | `vehicles`, `customers`, candidate order tables; use `audit_logs` on writes |
| Products | `list_products(ProductQuery { category?, query? })`, `get_product(ProductId)`, `create_product`, `update_product`, `delete_product`; output `ProductDto` with monetary values represented as satang internally and converted for UI | Validate category/sku/price/quantity; keep service product semantics; prevent destructive loss of referenced history | `products`, `stock_movements`, `audit_logs` |
| Inventory | New desktop-only `get_inventory_levels`, `list_stock_movements`, `adjust_inventory(StockAdjustmentInput { productId, quantity, reason })`; output `InventoryBalanceDto` and `StockMovementDto` | Compute available quantity using the approved ledger invariant; reject insufficient stock; make adjustment idempotent and auditable | `stock_movements`, `products`, `users`, `audit_logs`; no Legacy inventory adjustment route exists |
| POS / Orders | `list_orders(OrderQuery)`, `get_order(OrderId)`, `submit_bill(SubmitBillInput { vehicleId, items, discount?, credit? })`, `create_draft_order`, `set_order_status`, `add_order_item`, `remove_order_item`, `delete_draft_order`; output `OrderDto`/`OrderItemDto` | Re-fetch product prices; compute subtotal/discount/total; allocate document number; enforce allowed state and transaction rules; map old order contract to approved SQLite aggregate | Candidate `repair_orders`, `repair_items`, `repair_status_history`, `document_sequences`, `vehicles`, `customers`, `products`, `stock_movements`, `audit_logs` |
| Payments | `mark_order_paid(OrderId)`, `unpay_order(UnpayOrderInput { orderId })`; output `OrderDto` | Match current status guards and inventory behavior; do not invent tender, receipt, or allocation information absent from Legacy | Candidate order aggregate + `stock_movements`; `payments`/`payment_allocations` only after a separately specified payment contract |
| Expenses | `list_expenses(ExpenseQuery { from?, to? })`, `create_expense(CreateExpenseInput { category, description, amountSat, date, note? })`, `delete_expense(ExpenseId)`, `get_pnl_summary(PnlQuery)`; outputs `ExpenseDto`/`PnlSummaryDto` | Validate date/category/positive satang; preserve gross/net calculations and edge cases | `expenses`, `suppliers`, candidate order/items/products, `audit_logs` |
| Reports | `get_report_summary(ReportQuery { days?, months? })`; output `ReportSummaryDto` matching `today`, `thisMonth`, `thisYear`, `allTime`, `daily`, `monthly`, `byCategory` | Keep bounds, paid-only revenue, category fallback, and date boundaries | Candidate order/items/products; use indexed date/status fields |
| Dashboard | `get_dashboard()`; output `DashboardDto` matching current UI contract | Preserve active/credit/recent-paid/new-customer definitions and ordering/limits | Candidate order aggregate, vehicles/customers; query only local SQLite |
| Printing | `print_receipt(PrintReceiptInput { orderId, printerName? })`; output `PrintResultDto` with explicit status/error | Load the persisted order, build ESC/POS from trusted DB values, report unavailable printer/paper/write errors | Read-only order/items/product/customer/vehicle repositories; Windows printing adapter; no Express route or print-server dependency |

**Table compatibility requirement:** do not assume the candidate `repair_orders` mapping is final. Current SQLite v1–2 has no direct Legacy `orders`/`order_items`, uses branch/user required columns and satang fields, and includes separate invoice/payment tables. The migration must be additive/versioned and tested on a disposable development clone only after the canonical model, statuses, branch context, and money mapping are approved. Never edit already-applied migrations 001/002.

## 5. Proposed RBAC matrix

Every command that writes data checks its permission in Rust before invoking the service. Permission denial must leave SQLite unchanged. Frontend visibility is UX only, not authorization.

| Permission code | ADMIN | MANAGER | EMPLOYEE | Applies to |
|---|:---:|:---:|:---:|---|
| Existing `customers.read`, `customers.write` | Yes | Yes | Yes | Customer list/search/detail/create |
| Existing `vehicles.read`, `vehicles.write` | Yes | Yes | Yes | Vehicle search/detail/create/link |
| Existing `dashboard.read` | Yes | Yes | Yes | Dashboard |
| Existing `users.read`, `users.manage` | Yes | No | No | Local user administration |
| Existing `backup.create`, Admin-only restore | Yes | Create only | No | Existing backup policy |
| `products.read` | Yes | Yes | Yes | Product read |
| `products.write`, `products.delete` | Yes | Yes | No | Product create/update/delete |
| `inventory.read` | Yes | Yes | Yes | Stock levels/movement history |
| `inventory.adjust` | Yes | Yes | No | Manual stock adjustment |
| `orders.read`, `orders.create`, `orders.items.write`, `orders.status.write` | Yes | Yes | Yes | Daily POS/order operations |
| `orders.cancel`, `orders.delete_draft` | Yes | Yes | No | Destructive order operations |
| `orders.mark_paid` | Yes | Yes | Yes | Legacy Order status transition to `Paid`; does not record tender/payment data |
| `orders.unpay` | Yes | No | No | Legacy reversal from `Paid` to `Ready`; does not represent a payment transaction reversal |
| `expenses.read`, `expenses.write` | Yes | Yes | No | Expense operations |
| `expenses.delete` | Yes | Yes | No | Expense deletion |
| `reports.read`, `reports.pnl.read` | Yes | Yes | No | Reports and P&L |
| `printing.execute` | Yes | Yes | Yes | Local receipt printing |
| `audit.read` | Yes | Yes | No | Audit history |

This is a proposal, not an existing grant set. Add permission codes/grants in a new migration and add them to Rust checks. The current `OWNER` role must receive **none** of these new grants automatically. Existing OWNER users require a reviewed, explicit role-mapping workflow; do not weaken `validate_role_code` or introduce a bypass to make them work.

## 6. Business logic parity and regression rules

| Concern | Observed Legacy behavior | Porting rule / regression check |
|---|---|---|
| Product price | Order submission/add-item re-fetches DB selling price for product-backed items; client price applies only to custom labels | Never trust UI price for a real product; test stale/forged price cannot change charged price |
| Calculation/discount | `subtotal = Σ(quantity × unitPrice)`; `total = max(0, subtotal − discount)`; no VAT calculation in reviewed order path | Keep current formula and no-VAT behavior. Convert to satang with one approved rounding rule; test decimal quantities, discount > subtotal, zero values and total rounding |
| Credit | `credit=true` sets `InvoicePending`, due date now + 30 days; does not create an invoice/payment record in this route | Preserve status/due-date behavior; do not create fiscal documents without a separate approved requirement |
| Payment | Paid/Cancelled/Draft guards; stock deducted unless already deducted on InProgress; then status Paid; no payment tender details | Keep atomic state+stock behavior; do not invent payment metadata |
| Empty order payment | Existing unit test expects a 400 for an empty order, but the reviewed `processPayment` function has no explicit empty-item check | Resolve source/test discrepancy and approve whether empty orders may be paid before setting the new command contract |
| Unpay | Paid→Ready; increments stock for all product-backed, non-service items | Preserve only if approved after reviewing interactions with earlier stock issue; make inverse movements auditable and idempotent |
| Stock issue | Quoted→InProgress preflights every product then deducts all tracked non-service stock in one transaction | All-or-nothing preflight and movement posting; never partially deduct. Keep service/custom lines out of stock |
| Order edits/cancellation | Item add/remove is allowed for non-terminal statuses; cancellation does not visibly reverse previously deducted stock | Mark as a parity risk. Do not silently change behavior; owner must choose whether target reproduces or deliberately corrects it, documenting impact |
| Status transitions | Paid/Cancelled are blocked from further changes; route schema permits other states more broadly than comments suggest | Capture existing observed transitions in tests first. Any stricter state machine is a business-rule change requiring approval |
| Order number | `KAS-YYYYMMDD-XXXX`, based on last order number for local calendar date | Preserve format; use `document_sequences` transactionally to avoid duplicate concurrent numbers; test boundary/timezone and sequence reset |
| Expenses/P&L | Positive amount with cent precision; period revenue is Paid orders; COGS includes product-backed lines only; net = revenue − COGS − expenses | Preserve categories, defaults, date bounds, custom-line exclusion, and margin zero-denominator behavior |
| Reports/dashboard | Revenue is Paid-only; report category falls back to `ServiceFee`; dashboard limits/orderings are explicit | Use source-compatible date/time boundaries and stable sort/limit behavior; specify Asia/Bangkok vs server-local timezone before porting |
| Delete semantics | Product/customer relations may restrict deletion; only Draft order delete is permitted | Preserve history and avoid cascading deletion. Return a clear conflict rather than silently deleting dependent records |
| Transaction rollback | Submit, order item total updates, stock issue/payment/unpay use database transactions | Keep related rows, stock movements, status, and audit event within one transaction; force failure in tests and assert full rollback |

Known Legacy validation gaps (e.g. product update accepts a partial body, order status route allows broader transitions than its comment) are not to be silently tightened as part of a mechanical port. Record them as proposed behavior changes and seek approval separately.

## 7. Vehicle DTO contract

| Frontend field | Rust JSON field | SQLite column | Current mismatch / target contract |
|---|---|---|---|
| `id` | `id` | `vehicles.id` | Same |
| `customerId` | `customerId` via `#[serde(rename_all = "camelCase")]` | `vehicles.customer_id` | Rust currently emits/expects `customer_id`; output/input contract test required |
| `licensePlate` | `licensePlate` | `vehicles.license_plate` | Rust currently emits/expects `license_plate`; use camelCase DTO |
| `province` | `province` | `vehicles.province` | Required by Rust today but missing from `CreateVehicleDto`; UI currently embeds it into `licensePlate`; make explicit UI/API field rather than guessing by splitting |
| `brand`, `model` | `brand`, `model` | matching columns | Optional/null handling must align |
| `modelYear` | `modelYear` | `vehicles.model_year` | Rust currently emits/expects `model_year`; camelCase DTO required |
| `customer`, `orders` | nested camelCase DTOs | joins to related tables | Current Rust vehicle result has no nested customer/history; add only for endpoints whose response contract needs it |

Target `VehicleDto` and `CreateVehicleInput` should derive Serde camelCase explicitly and define optional/null policy. Add (not run in this review) Rust serialization/deserialization tests and frontend command-contract tests for camelCase, missing optional customer, separate province, Unicode Thai plate strings, and returned nested customer fields. Before adding unique indexes or making `customer_id` nullable, validate a **development clone** for duplicate plates/orphan references and use a versioned SQLite table-rebuild migration with rollback evidence.

## 8. Offline and local printing architecture

- Replace HTTP-backed desktop methods in `frontend/src/lib/api.ts` with Tauri `invoke` wrappers, module by module. The Tauri path must fail explicitly if a command is unavailable; it must not fall through to Axios. Any browser-only preview behavior, if retained for development, stays in a distinct adapter and is never the packaged desktop product path.
- No command in the Windows product may require `VITE_API_URL`, `/api`, an Express server, Cloud Run, Google OAuth, or a remote print service for core business operations.
- Do not modify `.env.production`, Vite proxy, backend configuration, Docker/Cloud Run, or Legacy services during this plan/review. Only consider retiring those after parity, clone reconciliation, and explicit cutover approval.
- Preferred local printer boundary: a Rust `printing` command reads the authoritative order from SQLite and sends a rendered ESC/POS receipt to a Windows-installed printer through a Windows spooler adapter. Keep OS-specific calls isolated behind `printing/windows_spooler.rs`; no HTTP service and no client-supplied receipt totals.
- The current Web Bluetooth implementation can remain a development/optional path only until packaged WebView2 support and permissions are verified. The current USB `escpos-usb` implementation depends on an external WinUSB-compatible driver; do not require replacing the user's printer driver as a product prerequisite.
- Printer choice, unavailable device, paper/connection errors, Thai text/codepage support, and 58/80mm formatting must have explicit UI error results. Hardware validation is a later separately approved Windows interactive test, not part of this source-only plan.

## 9. Implementation sequence (future work; approval required)

### Sprint 0 — Contract/schema decisions (blocking)

- **Files:** this plan, `express-to-tauri-migration-audit.md`; no source/schema files.
- **Functions:** review Legacy handlers and SQLite schema only.
- **Dependencies:** owner approval of canonical order tables/status mapping, money/rounding, customer/vehicle optionality and uniqueness, role grants, and treatment of Legacy edge cases.
- **Acceptance:** every route has a command/no-command disposition, caller list, table mapping, permission, and explicit parity contract; no unresolved table/status/money assumptions.
- **Tests:** none in this sprint; source review only.
- **Risk:** proceeding before decisions can cause duplicate order models or lossy sales history.

### Sprint 1 — Rust domain foundation and permissions

- **Files:** `frontend/src-tauri/src/lib.rs`, `database.rs`, `auth.rs`; new `money.rs`, `domains/*/dto.rs`, and a new versioned migration only after Sprint 0 approval.
- **Functions:** add satang conversion helpers; permission seeding/checks; shared DTO conventions; register thin command handlers; add repository transaction helpers without rewriting migrations 001/002.
- **Dependencies:** approved permission matrix, approved SQLite mapping, backup-compatible schema versioning.
- **Acceptance:** all new permission codes resolve in Rust; unauthorized mutating commands fail before writes; `OWNER` receives no automatic grant; schema migration is additive and versioned.
- **Unit tests required:** permission allow/deny per role; no-write-on-denial; satang conversion/rounding; migration on a temporary database; OWNER assignment preservation.
- **Regression risks:** breaking auth bootstrap, existing schema versioning, or backups that validate the current table/schema manifest.

### Sprint 2 — Customers, Vehicles, Products, Inventory

- **Files:** new `domains/customers/*`, `vehicles/*`, `products/*`, `inventory/*`; `lib.rs`; `frontend/src/lib/api.ts`, `frontend/src/types/index.ts`, `CustomersPage.tsx`, `CustomerDetailPage.tsx`, `SearchBar.tsx`, `VehicleRegistrationModal.tsx`, `ProductsPage.tsx`, `AirConModal.tsx`, `SoundModal.tsx`, `POSDashboard.tsx`, `OrderDetailPage.tsx`.
- **Functions:** implement list/detail/search/create/update/delete wrappers; wire all callers to Tauri; normalize Vehicle DTO; write opening/adjustment movements; avoid HTTP fallback in Tauri runtime.
- **Dependencies:** Sprint 1; vehicle/customer constraint decision; approved product stock semantics.
- **Acceptance:** customer list/detail data and stats come from local tables; duplicate and optional-field behavior matches approved contract; vehicle search includes agreed plate/customer search behavior; products and balances match approved ledger invariants; every write has Rust permission and audit event.
- **Unit/contract tests required:** customer uniqueness and phone-only input; vehicle serialize/deserialize plus uniqueness/optional customer; product SKU and partial updates; stock adjustment idempotency; Tauri DTO contract; permission denial leaves data unchanged.
- **Regression risks:** existing frontend optional fields vs required SQLite columns, duplicate legacy records, fractional stock quantities, delete with historical references.

### Sprint 3 — POS, Orders, Payments

- **Files:** new `domains/orders/*`, `domains/payments/*`; `lib.rs`; `frontend/src/lib/api.ts`, `frontend/src/types/index.ts`, `POSDashboard.tsx`, `CheckoutModal.tsx`, `OrdersPage.tsx`, `OrderDetailPage.tsx`, `ReceivablesPage.tsx`.
- **Functions:** submit bill, draft, list/detail, add/remove item, status changes, draft deletion, mark paid, unpay; use existing `orderService.ts` as read-only behavioral reference.
- **Dependencies:** approved mapping from Legacy `orders`/`order_items` to SQLite canonical order tables; Products/Inventory sprint complete; chosen payment model.
- **Acceptance:** preserve price re-fetch, custom-line pricing, discount floor, credit due date, KAS number format, terminal guards, stock preflight, and rollback; order views include customer/vehicle/product data; no order request uses HTTP.
- **Unit/contract tests required:** amounts and rounding; stale product price; custom items; each status transition; stock issue at InProgress vs direct pay; unpay; insufficient stock all-or-nothing; add/remove recomputation; cancellation/edit edge cases; document sequence concurrency; database rollback after injected failure; role denial.
- **Regression risks:** status drift, duplicate sequence, double restock/deduction, current status/edit edge cases, no actual payment tender fields, mismatch between current React `Order` and SQLite repair document.

### Sprint 4 — Expenses, Reports, Dashboard

- **Files:** new `domains/expenses/*`, `reports/*`, `dashboard/*`; `lib.rs`; `frontend/src/lib/api.ts`, `ExpensesPage.tsx`, `ReportsPage.tsx`, `Dashboard.tsx`, `Sidebar.tsx`.
- **Functions:** local expense CRUD, P&L summary, report summary, dashboard aggregation.
- **Dependencies:** approved order status and date/time mapping; prior order/product work.
- **Acceptance:** all values derive from local SQLite; preserve Paid-only revenue, COGS definition, date ranges/limits, summary shapes, ordering, categories, and zero-revenue margins; reports and profit require their Rust permissions.
- **Unit/contract tests required:** date boundaries/timezone, Paid-only aggregation, custom item COGS exclusion, expense category totals, empty data, overdue credit, dashboard limits/order, permission denial.
- **Regression risks:** satang rounding, local-vs-server timezone differences, missing `InvoicePending`/invoice mapping, P&L semantic drift.

### Sprint 5 — Windows local printing and HTTP isolation

- **Files:** new `domains/printing/*`; `lib.rs`; `frontend/src/lib/api.ts`, `OrderDetailPage.tsx`, printer settings/UI as approved; only later and separately approved config changes.
- **Functions:** `print_receipt` loads persisted order and calls Windows spooler adapter; report device errors to UI; remove desktop reliance on HTTP printer API.
- **Dependencies:** printer hardware/transport choice and Windows interactive-test approval.
- **Acceptance:** no HTTP print server required; totals/items come from persisted records; printer failures are explicit; core app remains usable offline with no printer.
- **Unit/contract tests required:** receipt rendering for Thai/English text, line-width and amounts; no client-supplied price/total; printer adapter failure mapping; permission rejection.
- **Regression risks:** WebView2 Bluetooth permissions, spooler driver behavior, Thai codepage and thermal widths. Physical-printer testing is not replaced by unit tests.

### Sprint 6 — Desktop-only acceptance gate (not authorized in this task)

- **Files/config:** any final `.env.production`, Vite, bundling, or release configuration change is separately reviewed and approved; never change Legacy/Production here.
- **Acceptance:** Tauri runtime with an approved disposable Development DB clone; no remote API dependency; restart persistence; backup/restore and RBAC evidence; packaged bundle contains no unintended preview/demo mode.
- **Tests:** only after renewed approval for Launcher/UI and database-clone work. No test or runtime claim is made by this plan.
- **Risk:** binary/database path mismatch and accidentally validating the stale binary.

## 10. Test plan (planned only; nothing run)

| Layer | Planned checks | Isolation / evidence |
|---|---|---|
| Rust unit | Business calculations, validation, status rules, money conversion, search normalization, permission checks, audit behavior | In-memory/temp SQLite or mocks; no Production/Legacy DB |
| Rust repository integration | Create/update/delete/read, FKs, uniqueness, transactions, stock movement consistency, rollback | A new disposable temp DB created by tests; never the user's database |
| Rust migration | Version progression from v2; preserve data/foreign keys; reject unsafe duplicate/invalid data before constraint changes | Temporary Development clone only after approval; migration itself not run in this review |
| Tauri contract | Command names, camelCase DTOs, optional/null fields, structured errors, no silent HTTP fallback | Invoke boundary tests; later runtime validation requires renewed approval |
| Frontend unit/component | Verify each mapped call site uses the Tauri wrapper, displays errors, invalidates the correct query keys, and contains no sample/demo fallback | Vitest; tests not executed now |
| Parity regression | Replay cases in `backend/src/__tests__/orderService.test.ts` plus route edge cases and approved goldens for reports/P&L | Legacy code/data read-only; synthetic fixtures or sanitized development clone |
| End-to-end | create customer/vehicle/product/order, charge, issue/restock, close/reopen, report and restore checks | Only with renewed explicit approval, exact clone path, and confirmation no Production DB is opened |
| Printing | Windows spooler discovery, connected printer, missing printer, paper/error, Thai rendering | Physical hardware test only after explicit UI/hardware approval |

No commands in the table above were run for this plan. A green build or unit suite alone will not count as proof of offline Tauri runtime, persistence after restart, or physical printing.

## 11. Requirement mapping and implementation tasks

Requirement IDs below are derived from this request for traceability.

| REQ ID | Requirement | Plan items | Evidence expected |
|---|---|---|---|
| REQ-001 | Inventory every Express route and frontend call site, with business behavior, command, permission, tables, dependencies, priority | 3, 9.0 | API inventory; later wrapper/call-site tests |
| REQ-002 | Define Rust domain modules with command/DTO/service/repository boundaries | 4, 9.1–9.5 | Domain modules, typed DTOs, repositories/services |
| REQ-003 | Define ADMIN/MANAGER/EMPLOYEE grants; enforce mutations in Rust; preserve OWNER without new grants | 5, 9.1 | Migration seed, command permission tests, OWNER preservation test |
| REQ-004 | Preserve calculation, tax, payment, stock, status, expense and rollback semantics | 6, 9.2–9.4 | Source-anchored unit/transaction/parity tests |
| REQ-005 | Resolve Rust/Frontend Vehicle DTO mismatch and define contract tests | 7, 9.2 | Serde DTOs, frontend types, serialization/invoke tests |
| REQ-006 | Remove HTTP dependency from desktop runtime and define local Windows printing | 8, 9.5–9.6 | No-HTTP Tauri-path test; local print adapter; later hardware evidence |
| REQ-007 | Sequence implementation with file scope, dependencies, acceptance, tests, and regression risks | 9–10 | Approved sprint gates and later validation reports |

### Executable work-item breakdown (for a later approved implementation batch)

- [ ] T001 [Plan:3.1] Approve canonical SQLite order tables, status mapping, money rounding, customer/vehicle constraints, payment contract, and role grants before code or schema changes.
- [ ] T002 [Plan:3.2] Add versioned permission/schema migration in `frontend/src-tauri/migrations/` without editing migrations 001/002.
- [ ] T003 [Plan:3.2] Add shared satang conversion and DTO conventions in `frontend/src-tauri/src/money.rs` and domain DTO files.
- [ ] T004 [Plan:3.2] Add Rust permission tests for all proposed codes and assert denied writes leave the database unchanged.
- [ ] T005 [Plan:3.3] Implement customer list/search/detail/create commands and repository/service layers under `frontend/src-tauri/src/domains/customers/`.
- [ ] T006 [Plan:3.3] Implement vehicle search/detail/create/link commands and camelCase DTO contract under `frontend/src-tauri/src/domains/vehicles/`.
- [ ] T007 [Plan:3.3] Implement product CRUD and prevent deletion of referenced product history under `frontend/src-tauri/src/domains/products/`.
- [ ] T008 [Plan:3.3] Implement stock level, movement, adjustment, issue, and return operations under `frontend/src-tauri/src/domains/inventory/`.
- [ ] T009 [Plan:3.3] Replace desktop customer/vehicle/product HTTP paths with Tauri wrappers in `frontend/src/lib/api.ts` and all listed UI call sites.
- [ ] T010 [Plan:3.4] Implement order repository/services and all ten order commands using the approved SQLite aggregate in `frontend/src-tauri/src/domains/orders/`.
- [ ] T011 [Plan:3.4] Implement mark-paid/unpay commands and atomic inventory/audit behavior in `frontend/src-tauri/src/domains/payments/`.
- [ ] T012 [Plan:3.4] Wire POS, checkout, order list/detail, receivables and status UI to Tauri-only wrappers.
- [ ] T013 [Plan:3.5] Implement expense CRUD, P&L, summary reports and dashboard query services in their Rust domains.
- [ ] T014 [Plan:3.5] Replace HTTP analytics/expense calls in frontend pages with typed Tauri wrappers and preserve result shapes.
- [ ] T015 [Plan:3.6] Implement local Windows printing adapter with persisted-order input and explicit printer failure results.
- [ ] T016 [Plan:3.6] Add tests proving desktop business calls never fall back to Axios/Cloud Run/Express.
- [ ] T017 [Plan:3.7] Request separate approval, then validate the new binary against the exact disposable Development clone and report runtime evidence without touching Production/Legacy.

## 12. Current disposition

**Complete:** static inventory of the 32 business/auth routes; current frontend API call-site review; candidate Rust domain layout; proposed RBAC; identified SQLite/DTO/business-rule mismatches; proposed sequence and test requirements.  
**Pending approval:** canonical order/repair schema mapping, data constraints, rounding, role grants, stock movement details, and known Legacy edge-case treatment. Inventory Ledger authority and Legacy Payment preservation are approved at architecture level only.  
**Not started:** all code, schema migrations, tests, UI/Launcher, database clone, printing hardware, configuration changes, data migration, and cutover.
