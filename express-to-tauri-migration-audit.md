# Phase 1 — Express to Tauri Migration Audit

**Review date:** 2026-12-18  
**Mode:** Static source review only. No app/Launcher/UI started, no tests run, no database accessed, and no source, Legacy, or Production code modified.

## Summary

- Express exposes **32 API routes** across auth, customers, vehicles, products, orders, hardware, reports, dashboard, and expenses. The server also exposes health and documentation routes.
- Tauri registers **20 commands**. Most cover local auth, account administration, backup/restore, and a small part of customers and vehicles.
- Frontend Tauri integration is partial: customer search/create and vehicle search use Tauri wrappers; `createVehicle`, details, and most operational APIs still use HTTP.
- The production frontend API base is configured to a Cloud Run URL. Without a local server or Internet access, the HTTP-backed modules cannot operate.
- Rust RBAC exists only for commands that exist. Express operational routes have no visible authentication/authorization middleware at their mount point or in the inspected route handlers.

**Authorization note:** the inspected Express entry point mounts the API router without authentication middleware ([`index.ts`](./backend/src/index.ts#L33)); no permission checks were found in the operational route handlers. These routes must not be considered protected by the Tauri local login.

## 1. Legacy API Inventory

Routes are mounted under `/api` by [`routes/index.ts`](./backend/src/routes/index.ts#L14) and [`index.ts`](./backend/src/index.ts#L33).

| Module | Express routes |
|---|---|
| Auth | `GET /api/auth/google`; `GET /api/auth/google/callback` |
| Customers | `GET /api/customers`; `GET /api/customers/search`; `GET /api/customers/:id`; `POST /api/customers` |
| Vehicles | `GET /api/vehicles/search`; `GET /api/vehicles/:id`; `POST /api/vehicles`; `PATCH /api/vehicles/:id/link` |
| Products | `GET /api/products`; `GET /api/products/:id`; `POST /api/products`; `PUT /api/products/:id`; `DELETE /api/products/:id` |
| Orders / POS | `GET /api/orders`; `GET /api/orders/:id`; `POST /api/orders/submit`; `POST /api/orders`; `PATCH /api/orders/:id/status`; `POST /api/orders/:id/items`; `DELETE /api/orders/:id/items/:itemId`; `DELETE /api/orders/:id`; `POST /api/orders/:id/pay`; `POST /api/orders/:id/unpay` |
| Hardware | `POST /api/hardware/print` |
| Reports | `GET /api/reports/summary` |
| Dashboard | `GET /api/dashboard` |
| Expenses | `GET /api/expenses`; `POST /api/expenses`; `DELETE /api/expenses/:id`; `GET /api/expenses/summary` |
| Service endpoints | `GET /health`; `GET /api-docs`; `GET /api-docs.json` |

Evidence: route registrations in [`routes/index.ts`](./backend/src/routes/index.ts#L14), customer routes in [`customers.ts`](./backend/src/routes/customers.ts#L14), vehicle routes in [`vehicles.ts`](./backend/src/routes/vehicles.ts#L30), product routes in [`products.ts`](./backend/src/routes/products.ts#L40), order routes in [`orders.ts`](./backend/src/routes/orders.ts#L65), hardware route in [`hardware.ts`](./backend/src/routes/hardware.ts#L26), reports in [`reports.ts`](./backend/src/routes/reports.ts#L30), dashboard in [`dashboard.ts`](./backend/src/routes/dashboard.ts#L19), and expenses in [`expenses.ts`](./backend/src/routes/expenses.ts#L21).

## 2. Tauri Command Inventory

The commands below are registered in [`lib.rs`](./frontend/src-tauri/src/lib.rs#L778).

| Command | Current behavior / authorization |
|---|---|
| `ping` | Runtime check; no user permission |
| `app_health` | Local database/runtime health; no user permission |
| `get_auth_status` | Auth/bootstrap/database status; no user permission |
| `bootstrap_admin` | First-run-only guard; creates the initial Admin |
| `login` | Local credential verification |
| `logout` | Clears the in-memory session |
| `recover_admin_password` | Requires logged-out state, healthy DB, valid Recovery Key, and rate-limit checks |
| `list_users` | Requires `users.read` |
| `create_user` | Requires `users.manage` |
| `set_user_role` | Requires `users.manage` |
| `set_user_active` | Requires `users.manage`; protects last active Admin |
| `search_customers` | Requires `customers.read` |
| `create_customer` | Requires `customers.write` |
| `reset_dev_preview_customers` | Requires `customers.write`; debug-build only |
| `search_vehicles` | Requires `vehicles.read` |
| `create_vehicle` | Requires `vehicles.write` |
| `create_backup` | Requires `backup.create` |
| `verify_backup` | Requires `backup.create` |
| `restore_backup` | Admin-only via `require_admin` |
| `emergency_restore` | Requires Windows Local Administrator and DB Missing/Corrupt state; deliberately does not require an app login |

The auth permission checks are implemented in [`auth.rs`](./frontend/src-tauri/src/auth.rs#L497), and command-level guards are applied in [`lib.rs`](./frontend/src-tauri/src/lib.rs#L263). There are currently **no Tauri business commands** for products, POS/orders, expenses, reports, dashboard, or hardware printing.

## 3. Feature Migration Matrix

| Module | Legacy API | Tauri command / current frontend path | Rust RBAC | Offline | Status |
|---|---|---|---|---|---|
| Authentication | Google OAuth endpoints; legacy Signup page | Local bootstrap/login/logout/recovery commands in `security.ts`; Signup page is not mounted in `App.tsx` | Auth flow guards; user administration has RBAC | Local auth is offline; Google OAuth is not | **Partial** — local auth exists; old web OAuth is separate |
| Customers | List, search, detail, create | `search_customers`, `create_customer`; Tauri list adapter calls search | `customers.read` / `customers.write` | Search/create can use SQLite; detail remains HTTP | **Partial** — list adapter is capped by command search and synthesizes zeroed order/revenue stats; detail is still remote |
| Vehicles | Search, detail, create, link | `search_vehicles`, `create_vehicle` exist; current `createVehicle()` wrapper still posts HTTP | `vehicles.read` / `vehicles.write` on Rust commands | Only Tauri search is currently wired; other flows use HTTP | **Partial** — detail/link absent; search behavior is narrower than Express; Rust structs currently use snake_case while frontend types use camelCase |
| Products / Inventory | List, detail, create, update, delete; stock-related behavior | No product/inventory Tauri command | None for these operations in Rust | No | **Pending** |
| POS / Orders | List/detail/create/submit, status, item add/remove, pay/unpay | No order/POS Tauri command | None for these operations in Rust | No | **Pending** |
| Expenses | List/create/delete/summary | No expense Tauri command | None for these operations in Rust | No | **Pending** |
| Reports | Summary | No reports Tauri command | None for this operation in Rust | No | **Pending** |
| Dashboard | Business overview | No dashboard Tauri command; Sidebar and dashboard use `getDashboard()` | No command to authorize | No | **Pending** |
| Hardware printing | Print receipt | No Rust command; `OrderDetailPage` uses `useBluetoothPrinter` (Web Bluetooth); a separate `usePrinter` hook posts to `/api/hardware/print` but has no call site found | No Rust permission check; Bluetooth printing is UI-side | Web Bluetooth may be local/offline, but WebView2 permissions/support are unverified; HTTP print path requires its service | **Partial / runtime pending** |

Evidence for HTTP/Tauri selection is in [`api.ts`](./frontend/src/lib/api.ts#L24). Important call sites include POS and bill submission in [`POSDashboard.tsx`](./frontend/src/pages/POSDashboard.tsx#L139) and [`CheckoutModal.tsx`](./frontend/src/components/CheckoutModal.tsx#L94), product reads in [`ProductsPage.tsx`](./frontend/src/pages/ProductsPage.tsx#L58), vehicle creation in [`VehicleRegistrationModal.tsx`](./frontend/src/components/VehicleRegistrationModal.tsx#L102), and customer details in [`CustomerDetailPage.tsx`](./frontend/src/pages/CustomerDetailPage.tsx#L32).

## 4. RBAC Coverage Matrix

### Tauri role grants currently seeded

| Role | Seeded permissions |
|---|---|
| ADMIN | All currently seeded permissions |
| MANAGER | `dashboard.read`, customer/vehicle read+write, `backup.create` |
| EMPLOYEE | `dashboard.read`, customer/vehicle read+write |
| OWNER (legacy) | Retained as a role; no new permissions are granted automatically |

The seed is in [`002_security_data_safety.sql`](./frontend/src-tauri/migrations/002_security_data_safety.sql#L30). The current permission set contains account, customer, vehicle, backup, dashboard, and audit permissions; it has no product/order/payment/expense permission codes.

| Command or route family | Rust authorization | Coverage finding |
|---|---|---|
| Local auth status, bootstrap, login, logout, recovery | Authentication-flow guards rather than role permissions | Appropriate for these auth flows; Recovery does not grant a role |
| User listing | `users.read` | ADMIN only under seeded grants |
| User create/role/active changes | `users.manage` | ADMIN only under seeded grants |
| Customer search/create | `customers.read` / `customers.write` | Enforced for Tauri commands |
| Vehicle search/create | `vehicles.read` / `vehicles.write` | Enforced for Tauri commands; current UI create path still bypasses these commands and calls HTTP |
| Backup create/verify | `backup.create` | ADMIN and MANAGER under seeded grants |
| Normal restore | `require_admin` | Admin-only |
| Emergency restore | Windows Local Administrator + unavailable DB state | OS-gated recovery flow; not an app-role operation |
| Remaining Express business routes | No visible Express auth/permission middleware | Not covered by Rust RBAC; must not be treated as authorized by local login |

## 5. Offline Dependency Matrix

| Dependency | Current configuration/use | Offline assessment |
|---|---|---|
| Business API | Axios base URL is `VITE_API_URL ?? '/api'` in [`api.ts`](./frontend/src/lib/api.ts#L15). Production config sets `VITE_API_URL` to a Cloud Run API in [`.env.production`](./frontend/.env.production#L1). Vite development proxies `/api` to `localhost:3001` in [`vite.config.ts`](./frontend/vite.config.ts#L13). | HTTP-backed modules require a running API; production configuration targets a remote service. Not offline-capable. |
| Local SQLite/Tauri | Auth, user, backup, customer, and vehicle commands call Rust and SQLite | Local for commands that the UI actually invokes |
| Vehicle create/details and customer details | Current wrappers still use Axios | Requires API despite related Rust commands existing |
| Printing | [`useBluetoothPrinter.ts`](./frontend/src/hooks/useBluetoothPrinter.ts#L225) uses Web Bluetooth and is used by [`OrderDetailPage.tsx`](./frontend/src/pages/OrderDetailPage.tsx#L31); a separate [`usePrinter.ts`](./frontend/src/hooks/usePrinter.ts#L8) sends HTTP to `VITE_PRINT_SERVER_URL` or relative `/api/hardware/print`, but no call site for that HTTP hook was found | Web Bluetooth may work locally/offline, but support/permissions in the packaged Tauri WebView are unverified; HTTP print path requires its service |
| Signup / Google OAuth | [`SignupPage.tsx`](./frontend/src/pages/SignupPage.tsx#L50) redirects to the OAuth API; it is not mounted by current `App.tsx` routes | Internet-dependent legacy web flow; not part of local Tauri auth |

## 6. Prioritized Change Targets

These are recommended future implementation targets, **not edits made in this audit**.

### P0 — Establish a Tauri-only data path for the Windows product

1. **Frontend API boundary:** replace the HTTP-only exports and incomplete Tauri branches in [`api.ts`](./frontend/src/lib/api.ts) with Tauri command wrappers for all required desktop modules. Keep any web-preview behavior explicitly separated; do not silently fall back to HTTP in a Tauri runtime.
2. **Rust command/domain layer:** extend the Tauri backend currently centered in [`lib.rs`](./frontend/src-tauri/src/lib.rs) with domain command modules for Products/Inventory, POS/Orders/Payments, Expenses, Reports, and Dashboard. Port transaction-sensitive behavior from legacy [`orderService.ts`](./backend/src/services/orderService.ts) and route handlers as behavioral references; do not alter Legacy during this audit.
3. **RBAC and migrations:** add explicit permission codes and role grants for migrated operations in a new versioned SQLite migration (rather than rewriting already-applied migrations). Enforce each permission inside Rust commands.
4. **UI call sites:** wire the relevant pages/components to those wrappers: [`POSDashboard.tsx`](./frontend/src/pages/POSDashboard.tsx), [`CheckoutModal.tsx`](./frontend/src/components/CheckoutModal.tsx), [`OrdersPage.tsx`](./frontend/src/pages/OrdersPage.tsx), [`OrderDetailPage.tsx`](./frontend/src/pages/OrderDetailPage.tsx), [`ProductsPage.tsx`](./frontend/src/pages/ProductsPage.tsx), [`ExpensesPage.tsx`](./frontend/src/pages/ExpensesPage.tsx), [`ReportsPage.tsx`](./frontend/src/pages/ReportsPage.tsx), [`Dashboard.tsx`](./frontend/src/pages/Dashboard.tsx), and [`VehicleRegistrationModal.tsx`](./frontend/src/components/VehicleRegistrationModal.tsx).
5. **Command tests:** add focused Rust tests for command authorization, transactional behavior, and error cases; keep feature parity separate from UI/E2E acceptance.

### P1 — Fix the vehicle Tauri JSON contract before wiring its create path

The Rust `Vehicle` response struct and `CreateVehicleInput` do not declare camelCase serde renaming ([`lib.rs`](./frontend/src-tauri/src/lib.rs#L409), [`lib.rs`](./frontend/src-tauri/src/lib.rs#L453)), while the frontend `Vehicle` and `CreateVehicleDto` types use camelCase ([`types/index.ts`](./frontend/src/types/index.ts#L82), [`types/index.ts`](./frontend/src/types/index.ts#L160)). The existing Tauri vehicle-search wrapper is typed as camelCase. Before routing UI creation through the current Rust command, align serialization/deserialization or add an explicit DTO mapping and contract tests.

### P1 — Remove runtime dependency on HTTP for desktop-only paths

1. Replace or retire the desktop use of remote `VITE_API_URL` in [`.env.production`](./frontend/.env.production) only after all required commands and behavior are available locally.
2. Decide whether receipt printing is in-scope; if yes, provide a native/local Tauri printing interface rather than the HTTP print-server route.
3. Treat Express/Prisma files as the legacy behavior/data reference until migration and reconciliation are separately approved and accepted.

## Conclusion

**Phase 1 audit result:** Tauri has a security foundation and partial Customer/Vehicle coverage, but most business operations remain HTTP-backed. Rust RBAC does not cover those HTTP paths, and the inspected Express routes have no visible authorization checks. Packaged configuration points the API client to a remote service. Migration work should begin with the API boundary and a prioritized Tauri command set; no Launcher/UI or database test is authorized or required for this static inventory.
