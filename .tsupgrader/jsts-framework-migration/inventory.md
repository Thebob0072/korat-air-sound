# Korat Air & Sound Migration Inventory

## Source

- Repository: local-first desktop ERP migration from Express/Prisma/MySQL web app to Tauri 2/Rust/SQLite.
- Frontend package: `frontend/` — React 18, TypeScript, Vite 5, Tailwind CSS, TanStack Query, Zustand, React Router.
- Backend package: `backend/` — Express, TypeScript, Prisma 5, MySQL.
- Source routes: auth, customers, vehicles, products, orders, hardware, reports, dashboard, expenses.
- Source UI routes: landing, signup, terms, privacy, select, pin, POS, dashboard, orders, order detail, products, customers, customer detail, receivables, reports, expenses.
- Tests: 5 frontend test files and 1 backend test file.
- Database: Cloud SQL MySQL and Prisma schema with Customer, Vehicle, Technician, Product, Order, OrderItem, Expense and enums.

## Contract changes

| contract | source value | target value | why required | alternatives considered | validation evidence | approval status |
|---|---|---|---|---|---|---|
| Application runtime | Web app with Express/Cloud Run | Tauri 2 Windows desktop | User requested local-first desktop ERP | Electron, .NET desktop | Pending target build/start | approved by full-cutover request |
| Database | MySQL/Cloud SQL via Prisma | SQLite controlled by Rust/Tauri commands | Local-first/offline ERP requirement | Tauri HTTP proxy to MySQL | Pending migration tests | approved by blueprint |
| Deployment | Docker/Cloud Run | Windows desktop installer | User requested Windows desktop | PWA | Pending Tauri bundle | approved by full-cutover request |
| Money storage | Decimal/number values | Integer satang fields | Accounting accuracy in blueprint | BigDecimal strings | Pending VAT tests | approved by blueprint |

## Baseline

Runtime validation baseline was captured through `frontend/.tsupgrader/runtime-validation/eval-plan.json`.

- Frontend build: passed.
- Landing-page HTTP probe: passed.
- Frontend tests: blocked by pre-existing test failures. The full run reported 5 failed suites; store tests pass individually, and POS UI tests require missing `BusinessProvider` setup.
- Runtime floor: Node 20.20.2 for source baseline and target validation.
