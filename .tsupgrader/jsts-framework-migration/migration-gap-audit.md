# Migration Gap Audit

## Scope and evidence

Compared the requested Tauri 2 + React + TypeScript + Rust + SQLite blueprint with the current repository source and the captured validation results. This is a static repository audit plus the recorded build/test evidence; it is not proof of desktop runtime behavior or production readiness.

Counts were computed from the current source:

- 16 concrete frontend routes in `frontend/src/App.tsx`.
- 31 Express route registrations across `backend/src/routes`.
- 27 exported API functions in `frontend/src/lib/api.ts`; 3 currently call Tauri `invoke`.
- 43 SQLite tables declared in `frontend/src-tauri/migrations/001_initial_schema.sql`.
- 9 Rust Tauri commands, including health/ping, customer/vehicle, and backup commands.

## Domain coverage

| Domain | Source evidence | Target evidence | Status | Gap |
|---|---|---|---|---|
| Application shell | React Router pages and guards in `frontend/src/App.tsx` | Tauri 2 config exists; React build passes | Implemented, Not Verified | No running Tauri desktop app or installer evidence; `npm run dev` and `npm run build` remain Vite commands. |
| Business/branch | Business selector and settings use `frontend/src/context/BusinessContext.tsx` and `frontend/src/lib/business.ts` localStorage | SQLite `businesses` and `branches`; seed inserts placeholder legal/tax data | In Progress | Frontend business state is not backed by SQLite; seeded business is not reconciled with localStorage; no branch commands or setup workflow. |
| Authentication/RBAC | Google OAuth endpoints in `backend/src/routes/auth.ts`; frontend signup/PIN/account flows | `users`, `roles`, `permissions`, `user_roles`, `role_permissions` tables; role rows seeded | In Progress | No Rust login/user/permission commands; no users or permissions are seeded; no password hashing/auth/session enforcement. |
| Customers | List/search/detail/create routes in `backend/src/routes/customers.ts` | Customer table and search/create Tauri commands | In Progress | Only search/create are bridged; list, detail, history, pagination and statistics are not. Source permits a phone-only customer while target requires `name NOT NULL`. |
| Vehicles | Search/detail/create/link routes in `backend/src/routes/vehicles.ts` | Vehicle table and search/create Rust commands | In Progress | `create_vehicle` is not wired from `api.ts`; source search also matches customer name/phone, normalizes Thai plate spacing, returns customer data, and supports full history; target search only matches plate/province. |
| Products/inventory | Product CRUD and stock quantity in `backend/src/routes/products.ts`; POS uses product API | Products, stock movements, counts, receipts and categories are represented in SQLite | In Progress | No product/stock Tauri commands; POS still calls Express. Source stores stock quantity on Product; target schema derives stock from movements, but no migration/reconciliation or stock transaction logic exists. |
| Orders/POS/repair | POS and order flows in `frontend/src/pages/POSDashboard.tsx`, `frontend/src/pages/OrdersPage.tsx`, `backend/src/routes/orders.ts`, `backend/src/services/orderService.ts` | Repair order/item/status tables exist | In Progress | No order/repair Rust commands; no Tauri POS path. Source atomic bill submission, DB-repriced product items, order status transitions, stock deduction/restoration, credit due date and item metadata are not migrated. The target model also replaces legacy orders with repair documents and needs an explicit mapping. |
| Quotations | Existing POS can submit a quoted order; no separate quotation API/page found in the route inventory | `quotations` and `quotation_items` tables | Pending | No quotation commands, issuance flow, or conversion workflow. |
| Purchasing/suppliers | No purchasing API or UI route found in current source | Supplier, purchase order, receipt, and supplier invoice tables | Pending | No purchasing commands, partial receiving workflow, or stock receipt transaction. |
| Invoices/payments/receivables | Existing order payment and credit status routes; receivables page uses current order APIs | Invoice, invoice item, payment, allocation, and cancellation tables | In Progress | No invoice/payment commands, transactional allocation, invoice issuance/cancellation workflow, or legacy receivables bridge. |
| VAT/accounting | Existing source order amounts are Prisma Decimal/JSON API values | Tax rates, invoice snapshots, adjustment-note, supplier-invoice, and accounting tables | In Progress | No VAT calculation or tax-document issuance behavior. Effective rates and business tax details are unconfirmed. SQL table presence alone is not VAT compliance evidence. |
| Expenses/P&L/reports/dashboard | Express routes and frontend pages/API exist | SQLite expense table only | In Progress | No Tauri queries or write commands for expenses, dashboard, reports, or P&L. |
| Audit/attachments/settings | Present in blueprint | SQLite audit, attachment, and settings tables | Pending | No command/service behavior, authorization, file lifecycle, or audit trail writes. |
| Backup/restore | Not present as a desktop workflow in source | Create/verify/restore Rust commands exist | Implemented, Not Verified — safety concern | Current backup uses a direct file copy while SQLite is configured for WAL. Restore deletes WAL/SHM files and copies over the database file while the app connection remains open. This is not safe snapshot/restore evidence; use SQLite's online backup API and test restore with the database closed or a controlled connection swap before calling this complete. |
| Printing/hardware | Browser Bluetooth and print flows plus backend hardware route | No Tauri print bridge found | Pending | Existing printer behavior has no tested target implementation. |
| Data migration | Source MySQL/Prisma schema and migrations remain in `backend/prisma` | No MySQL-to-SQLite importer or reconciliation tool found | Pending | No source-to-target record counts, transformation rules, decimal-to-satang conversion evidence, or rollback plan. |

## Schema and implementation findings

1. **Blueprint table count discrepancy:** the blueprint says 31 core tables, but its Domain table list names 30. The current SQLite migration contains 43 tables: those 30 listed core tables, 7 VAT/accounting extension tables, and 6 recommended extension tables. Confirm whether the missing core table is intentional before treating the schema as the approved baseline.
2. **Branch-scoped role assignment constraint:** `user_roles` has nullable `branch_id`, but its primary key is `(user_id, role_id)`. A user therefore cannot hold the same role in more than one branch. The blueprint explicitly calls for fixing this relationship for multi-branch support.
3. **Incomplete DB migration lifecycle:** `open_and_migrate` runs one `001_initial_schema.sql` batch using `CREATE TABLE IF NOT EXISTS`; no schema-version tracking or ordered upgrade mechanism exists. Edits to an already-created table will not be applied to existing user databases by this mechanism.
4. **Business-rule constraints are partial:** several enum/status columns and document/payment/stock consistency rules do not yet have the constraints or transactional service operations called for in the blueprint.
5. **Command contract mismatch:** source `CreateCustomerDto` uses camelCase/simple optional name and phone fields; the target command accepts a different shape with required name and snake_case `customer_type`. The target vehicle input requires province and customer ID, unlike the current source DTO. These need explicit DTO mapping and parity tests before routing frontend writes through Tauri.
6. **No full target runtime proof:** Rust `cargo check` and one SQLite initialization test pass; frontend build and HTTP probe pass. The full Vitest validation fails during test setup (5 suites reported failed); this is not desktop feature validation. No Tauri window launch, installer build, backup/restore test, or offline workflow test is recorded.

## Recommended sequence

1. Resolve the 30-versus-31 core table discrepancy and repair the `user_roles` key design; add versioned migrations and migration/constraint tests.
2. Establish Rust service/command DTO contracts and map existing Customer/Vehicle behavior, including the mismatches above.
3. Migrate Products/Inventory and Order/POS with transactional price, stock, status, and decimal-to-satang tests.
4. Implement Authentication/RBAC, invoices/payments/VAT, then purchasing, expenses, reports, and audit/attachments.
5. Replace the backup/restore file-copy approach with a tested SQLite backup strategy; add recovery tests.
6. Port printer behavior, validate offline operation, run Tauri on Windows, build the installer, then consider removing Express/Prisma/MySQL and cloud deployment.

## Overall

**Foundation present; feature migration in progress; cutover pending; production release not ready.** No domain above is considered complete merely because its database table or UI exists.
