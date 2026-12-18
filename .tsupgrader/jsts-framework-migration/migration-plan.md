# Korat Air & Sound Migration Plan

## Foundation

- [complete] Install Node/Rust and capture frontend baseline.
- [complete] Add Tauri 2 project structure and Rust command bridge.
- [complete] Add SQLite migrations for the ERP blueprint foundation.
- [in_progress] Replace Axios HTTP calls with typed Tauri commands.
- [pending] Remove Express/Prisma/MySQL runtime dependencies.

Current implementation:

- Customer search/create and vehicle search/create Tauri commands.
- SHA-256 backup creation and SQLite integrity verification.
- SQLite WAL mode and foreign-key enforcement.
- ERP migration foundation with core, repair, sales, purchasing, inventory, finance, tax, audit, backup, and accounting extension tables.

## Feature families

1. Core: business, branch, users, roles, permissions, RBAC.
2. Customers and vehicles.
3. Repair orders and repair workflow.
4. Quotations and sales documents.
5. Suppliers and purchasing.
6. Products and hybrid stock movements/counting.
7. Invoices, payments, allocations and receivables.
8. Expenses and P&L.
9. VAT, tax adjustment, supplier VAT and tax sequences.
10. Attachments, audit trail, backups and restore.
11. Printing, barcode/QR and external hardware.

## Cutover

- Preserve the existing React feature set during the migration.
- Keep source web configuration available until target Tauri runtime validation passes.
- Replace stable scripts to launch and build the Tauri app.
- Remove Docker/Cloud Run dependencies only after desktop cutover validation.
