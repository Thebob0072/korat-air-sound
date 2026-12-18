# Phase 1.3 — Tauri Command Permission Matrix

**Status:** D14 capability matrix approved by the owner on 2026-12-18; command mapping recorded below  
**Decision source:** [Phase 1.2C Owner Decision Proposals](./phase-1.2c-owner-decision-proposals.md), D14, and the owner's confirmation that the complete matrix is approved with no additional corrections.  
**Authorization boundary:** Permissions are enforced in Rust before protected reads or writes. Frontend visibility is supplemental. A denial returns an error and must not mutate business data.  
**OWNER:** Existing OWNER role assignments are preserved exactly; this matrix adds no OWNER grants.

## 1. Role-grant rules

`Yes` means the role may invoke the permission-guarded operation. `No` means Rust denies it. These grants implement the owner-approved D14 capability matrix:

- ADMIN: all listed business permissions, including destructive, financial, user-management, and restore operations.
- MANAGER: daily business workflows, operational reversals/adjustments, operational reports, expense reads/creation, and backup creation/verification; no user administration, restore, expense deletion, or P&L.
- EMPLOYEE: customer/vehicle/product/order/dashboard reads and daily customer/vehicle/order work, including mark-paid; no product writes, reversals, manual stock adjustments, expenses, reporting, or user administration.
- OWNER: do not seed, inherit, or otherwise add any grant. Existing role assignments and permission state are not rewritten.

`orders.mark_paid` and `orders.unpay` are Order-state operations only. They do not represent tender receipt, payment allocation, or a payment transaction.

## 2. Current registered commands

| Rust command | Permission code | ADMIN | MANAGER | EMPLOYEE | Additional Rust guard / disposition |
|---|---|---:|---:|---:|---|
| `ping` | None | — | — | — | Runtime probe; no business data |
| `app_health` | None | — | — | — | Local database/runtime health only |
| `get_auth_status` | None | — | — | — | Authentication/bootstrap status only |
| `bootstrap_admin` | None | — | — | — | First-run-only; rejects existing accounts or completed bootstrap |
| `login` | None | — | — | — | Argon2id verification and rate limits |
| `logout` | None | — | — | — | Clears only the in-memory session |
| `recover_admin_password` | None | — | — | — | Must be logged out; healthy DB; active Admin username; valid one-time Recovery Key; rate-limited |
| `list_users` | `users.read` | Yes | No | No | Rust `require_permission` |
| `create_user` | `users.manage` | Yes | No | No | Rust `require_permission`; ADMIN-only grant |
| `set_user_role` | `users.manage` | Yes | No | No | Rust `require_permission`; last-active-Admin guard |
| `set_user_active` | `users.manage` | Yes | No | No | Rust `require_permission`; last-active-Admin guard |
| `search_customers` | `customers.read` | Yes | Yes | Yes | Rust `require_permission` |
| `create_customer` | `customers.write` | Yes | Yes | Yes | Rust `require_permission`; audited transaction |
| `reset_dev_preview_customers` | `customers.write` | Yes | Yes | Yes | Rust `require_permission`; debug-build-only test-data command |
| `search_vehicles` | `vehicles.read` | Yes | Yes | Yes | Rust `require_permission` |
| `create_vehicle` | `vehicles.write` | Yes | Yes | Yes | Rust `require_permission`; audited transaction |
| `create_backup` | `backup.create` | Yes | Yes | No | Rust `require_permission`; audit record required |
| `verify_backup` | `backup.create` | Yes | Yes | No | Rust `require_permission`; verification is audited |
| `restore_backup` | `backup.restore` | Yes | No | No | Rust permission check **and** ADMIN-role check; restore clears the session |
| `emergency_restore` | None | — | — | — | Controlled offline path: Windows Local Administrator plus Missing/Corrupt DB state; no app login or Recovery Key |

Pre-authentication commands use their stated independent safeguards rather than a role permission. `restore_backup` remains ADMIN-only even if a legacy account has an unrelated permission assignment.

## 3. Planned business commands

These are approved command/permission mappings for implementation. They are not claims that the commands or permissions already exist. Each future mutating command must call the listed Rust permission guard before opening its mutation transaction.

| Planned command | Permission code | ADMIN | MANAGER | EMPLOYEE | Notes |
|---|---|---:|---:|---:|---|
| `get_customer` | `customers.read` | Yes | Yes | Yes | Customer detail |
| `update_customer` | `customers.write` | Yes | Yes | Yes | Audited write |
| `get_vehicle` | `vehicles.read` | Yes | Yes | Yes | Vehicle detail |
| `update_vehicle` | `vehicles.write` | Yes | Yes | Yes | Audited write |
| `link_vehicle` | `vehicles.write` | Yes | Yes | Yes | Optional Customer link |
| `list_products` | `products.read` | Yes | Yes | Yes | Includes availability derived from ledger |
| `get_product` | `products.read` | Yes | Yes | Yes | Product detail |
| `create_product` | `products.write` | Yes | Yes | No | Does not directly alter stock |
| `update_product` | `products.write` | Yes | Yes | No | Does not directly alter stock |
| `delete_product` | `products.delete` | Yes | No | No | ADMIN-only destructive action; history constraints still apply |
| `adjust_stock` | `inventory.adjust` | Yes | Yes | No | Audited, reason required, ledger-only |
| `reverse_stock_movement` | `inventory.reverse` | Yes | Yes | No | Reverses the exact original movement; immutable ledger |
| `list_orders` | `orders.read` | Yes | Yes | Yes | Includes receivables views |
| `get_order` | `orders.read` | Yes | Yes | Yes | Order detail |
| `create_order` | `orders.write` | Yes | Yes | Yes | Sales aggregate |
| `submit_order` | `orders.write` | Yes | Yes | Yes | Atomic POS submission |
| `add_order_item` | `orders.write` | Yes | Yes | Yes | Validations and stock effects remain in Rust |
| `remove_order_item` | `orders.write` | Yes | Yes | Yes | Denied after the approved stock-lock boundary |
| `transition_order` | `orders.write` | Yes | Yes | Yes | Rust enforces the approved state graph |
| `create_repair` | `orders.write` | Yes | Yes | Yes | Repair extension of an Order |
| `update_repair` | `orders.write` | Yes | Yes | Yes | Must not duplicate billed Order lines |
| `mark_order_paid` | `orders.mark_paid` | Yes | Yes | Yes | State-only; not payment evidence |
| `unpay_order` | `orders.unpay` | Yes | Yes | No | State change plus exact approved stock reversal |
| `cancel_order` | `orders.cancel` | Yes | Yes | No | Exact stock reversal where already issued |
| `delete_draft_order` | `orders.delete_draft` | Yes | Yes | No | Draft-only deletion |
| `list_expenses` | `expenses.read` | Yes | Yes | No | Expense visibility |
| `create_expense` | `expenses.write` | Yes | Yes | No | Actor-attributed write |
| `delete_expense` | `expenses.delete` | Yes | No | No | ADMIN-only destructive action |
| `get_expense_summary` | `reports.pnl.read` | Yes | No | No | Contains P&L; ADMIN-only |
| `get_report_summary` | `reports.read` | Yes | Yes | No | Operational reports |
| `get_dashboard` | `dashboard.read` | Yes | Yes | Yes | Business overview |
| `print_receipt` | `orders.read` | Yes | Yes | Yes | Local-only output of an authorized Order; no HTTP print server |

## 4. Permission code ownership and enforcement

| Permission code | Purpose | ADMIN | MANAGER | EMPLOYEE |
|---|---|---:|---:|---:|
| `dashboard.read` | Dashboard overview | Yes | Yes | Yes |
| `customers.read` / `customers.write` | Customer lookup and maintenance | Yes | Yes | Yes |
| `vehicles.read` / `vehicles.write` | Vehicle lookup and maintenance | Yes | Yes | Yes |
| `products.read` | Product lookup and stock availability | Yes | Yes | Yes |
| `products.write` | Product create/update | Yes | Yes | No |
| `products.delete` | Product deletion | Yes | No | No |
| `inventory.adjust` / `inventory.reverse` | Manual adjustment and exact reversal | Yes | Yes | No |
| `orders.read` / `orders.write` | Order/Repair read and daily operations | Yes | Yes | Yes |
| `orders.mark_paid` | Legacy-compatible Paid state transition | Yes | Yes | Yes |
| `orders.unpay` / `orders.cancel` / `orders.delete_draft` | Reversal, cancellation, and Draft deletion | Yes | Yes | No |
| `expenses.read` / `expenses.write` | Expense reads and creation | Yes | Yes | No |
| `expenses.delete` | Expense deletion | Yes | No | No |
| `reports.read` | Operational reporting | Yes | Yes | No |
| `reports.pnl.read` | Profit-and-loss visibility | Yes | No | No |
| `users.read` / `users.manage` | User and role administration | Yes | No | No |
| `backup.create` | Backup creation and verification | Yes | Yes | No |
| `backup.restore` | Normal in-app restore | Yes | No | No |
| `audit.read` | Security audit history | Yes | No | No |

The existing migrations seed the `dashboard`, customer, vehicle, user, backup, and audit permission codes. Migration 003 adds the approved product, inventory, order, expense, and reporting permission codes and grants them only to ADMIN, MANAGER, and EMPLOYEE as listed above; no permission rows are granted to `OWNER`. Tests verify allowed and denied roles, prove denied writes leave data unchanged, and prove that existing OWNER assignments are not modified.

## 5. Approval record

- D14 capability matrix in the decision proposal: **approved by the owner on 2026-12-18** for ADMIN, MANAGER, and EMPLOYEE, with no additional corrections.
- `OWNER`: preserve existing permissions; no new implicit or explicit D14 grant.
- New permission-code names and command mapping above implement the approved capabilities. Commands remain unavailable until their Rust guard, permission seed, tests, and UI call site are implemented.
- `backup.restore`: explicitly ADMIN-only; Emergency Restore remains the separate Controlled Offline Windows Local Administrator flow.
