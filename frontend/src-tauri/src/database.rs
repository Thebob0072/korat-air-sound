use rusqlite::{Connection, OptionalExtension, Result, Transaction};
use std::path::Path;

pub fn open_and_migrate(db_path: &Path) -> Result<Connection> {
    let mut conn = Connection::open(db_path)?;
    conn.pragma_update(None, "foreign_keys", "ON")?;
    conn.pragma_update(None, "journal_mode", "WAL")?;
    conn.execute_batch(include_str!("../migrations/001_initial_schema.sql"))?;
    seed_defaults(&conn)?;
    apply_migrations(&mut conn)?;
    Ok(conn)
}

fn apply_migrations(conn: &mut Connection) -> Result<()> {
    conn.execute_batch(
        "CREATE TABLE IF NOT EXISTS schema_migrations (
            version INTEGER PRIMARY KEY,
            name TEXT NOT NULL,
            applied_at TEXT NOT NULL
         );",
    )?;
    let now = chrono::Utc::now().to_rfc3339();
    conn.execute(
        "INSERT OR IGNORE INTO schema_migrations (version, name, applied_at)
         VALUES (1, '001_initial_schema', ?1)",
        [&now],
    )?;

    let current_version: i64 = conn.query_row(
        "SELECT COALESCE(MAX(version), 0) FROM schema_migrations",
        [],
        |row| row.get(0),
    )?;
    if current_version < 2 {
        let transaction = conn.transaction()?;
        transaction.execute_batch(include_str!("../migrations/002_security_data_safety.sql"))?;
        transaction.execute(
            "INSERT INTO schema_migrations (version, name, applied_at)
             VALUES (2, '002_security_data_safety', ?1)",
            [&now],
        )?;
        transaction.commit()?;
    }

    let current_version: i64 = conn.query_row(
        "SELECT COALESCE(MAX(version), 0) FROM schema_migrations",
        [],
        |row| row.get(0),
    )?;
    if current_version < 3 {
        conn.pragma_update(None, "foreign_keys", "OFF")?;
        let migration_result = (|| {
            let transaction = conn.transaction()?;
            for (table, column) in [
                ("products", "minimum_stock"),
                ("purchase_order_items", "quantity"),
                ("purchase_order_items", "received_quantity"),
                ("quotation_items", "quantity"),
                ("repair_items", "quantity"),
                ("stock_movements", "quantity"),
                ("invoice_items", "quantity"),
                ("tax_adjustment_items", "quantity"),
                ("supplier_invoice_items", "quantity"),
                ("inventory_count_items", "system_quantity"),
                ("inventory_count_items", "counted_quantity"),
                ("inventory_count_items", "difference_quantity"),
            ] {
                ensure_hundredth_precision(&transaction, table, column)?;
            }

            transaction
                .execute_batch(include_str!("../migrations/003_business_domain_parity.sql"))?;
            transaction.execute(
                "INSERT INTO schema_migrations (version, name, applied_at)
                 VALUES (3, '003_business_domain_parity', ?1)",
                [&now],
            )?;

            let mut statement = transaction.prepare("PRAGMA foreign_key_check")?;
            let mut rows = statement.query([])?;
            if rows.next()?.is_some() {
                return Err(migration_error(
                    "business-domain migration would leave a foreign-key violation",
                ));
            }
            drop(rows);
            drop(statement);
            transaction.commit()?;
            Ok(())
        })();
        let foreign_keys_result = conn.pragma_update(None, "foreign_keys", "ON");
        match (migration_result, foreign_keys_result) {
            (Ok(()), Ok(())) => {}
            (Err(error), _) => return Err(error),
            (Ok(()), Err(error)) => return Err(error),
        }
    }

    Ok(())
}

fn ensure_hundredth_precision(
    transaction: &Transaction<'_>,
    table: &str,
    column: &str,
) -> Result<()> {
    let query = format!(
        "SELECT rowid, {column} FROM {table}
         WHERE {column} IS NOT NULL
           AND (
               ABS(CAST({column} AS REAL) * 100.0 - ROUND(CAST({column} AS REAL) * 100.0)) > 0.000001
               OR ABS(CAST({column} AS REAL)) > 92233720368547758.0
           )
         LIMIT 1"
    );
    let invalid: Option<(i64, f64)> = transaction
        .query_row(&query, [], |row| Ok((row.get(0)?, row.get(1)?)))
        .optional()?;
    if let Some((row_id, value)) = invalid {
        return Err(migration_error(format!(
            "{table}.{column} rowid {row_id} has value {value} that cannot be represented in hundredths"
        )));
    }
    Ok(())
}

fn migration_error(message: impl Into<String>) -> rusqlite::Error {
    rusqlite::Error::ToSqlConversionFailure(Box::new(std::io::Error::new(
        std::io::ErrorKind::InvalidData,
        message.into(),
    )))
}

fn seed_defaults(conn: &Connection) -> Result<()> {
    let now = chrono::Utc::now().to_rfc3339();

    conn.execute(
        "INSERT OR IGNORE INTO businesses
         (id, legal_name, trade_name, tax_id, vat_registered, address, created_at, updated_at)
         VALUES (?1, ?2, ?3, ?4, 1, ?5, ?6, ?6)",
        (
            "00000000-0000-4000-8000-000000000001",
            "Korat Air & Sound",
            "Korat Air & Sound",
            "PENDING_TAX_ID_CONFIRMATION",
            "PENDING_ADDRESS_CONFIRMATION",
            &now,
        ),
    )?;

    conn.execute(
        "INSERT OR IGNORE INTO branches
         (id, business_id, branch_code, branch_name, tax_branch_code, is_head_office)
         VALUES (?1, ?2, '00000', 'สำนักงานใหญ่', '00000', 1)",
        (
            "00000000-0000-4000-8000-000000000002",
            "00000000-0000-4000-8000-000000000001",
        ),
    )?;

    conn.execute(
        "INSERT OR IGNORE INTO roles (id, role_code, role_name, description)
         VALUES (?1, 'OWNER', 'เจ้าของกิจการ', 'สิทธิ์เต็มรูปแบบ')",
        ["00000000-0000-4000-8000-000000000010"],
    )?;
    conn.execute(
        "INSERT OR IGNORE INTO roles (id, role_code, role_name, description)
         VALUES (?1, 'MANAGER', 'ผู้จัดการ', 'จัดการงานและรายงาน')",
        ["00000000-0000-4000-8000-000000000011"],
    )?;
    conn.execute(
        "INSERT OR IGNORE INTO roles (id, role_code, role_name, description)
         VALUES (?1, 'CASHIER', 'พนักงานขาย', 'POS และรับชำระเงิน')",
        ["00000000-0000-4000-8000-000000000012"],
    )?;
    conn.execute(
        "INSERT OR IGNORE INTO roles (id, role_code, role_name, description)
         VALUES (?1, 'TECHNICIAN', 'ช่าง', 'งานซ่อมและใบงาน')",
        ["00000000-0000-4000-8000-000000000013"],
    )?;
    conn.execute(
        "INSERT OR IGNORE INTO roles (id, role_code, role_name, description)
         VALUES (?1, 'VIEWER', 'ผู้ดูอย่างเดียว', 'อ่านข้อมูลเท่านั้น')",
        ["00000000-0000-4000-8000-000000000014"],
    )?;

    conn.execute(
        "INSERT OR IGNORE INTO app_settings (setting_key, setting_value, updated_at)
         VALUES ('vat_rate_requires_confirmation', 'true', ?1),
                ('currency', 'THB', ?1)",
        (&now,),
    )?;

    Ok(())
}

#[cfg(test)]
pub(crate) mod test_support {
    use std::path::{Path, PathBuf};

    pub(crate) struct IsolatedTestDatabase {
        directory: PathBuf,
        path: PathBuf,
    }

    fn ensure_isolated_test_mode(dev_database_configured: bool) -> std::io::Result<()> {
        if dev_database_configured {
            return Err(std::io::Error::new(
                std::io::ErrorKind::PermissionDenied,
                "database tests refuse to run while KAS_TAURI_DEV_DB is configured",
            ));
        }
        Ok(())
    }

    impl IsolatedTestDatabase {
        pub(crate) fn new(label: &str) -> std::io::Result<Self> {
            ensure_isolated_test_mode(std::env::var_os("KAS_TAURI_DEV_DB").is_some())?;

            let root = std::env::temp_dir().join("korat-air-sound-tests");
            std::fs::create_dir_all(&root)?;
            let label: String = label
                .chars()
                .filter(|character| character.is_ascii_alphanumeric() || *character == '-')
                .take(32)
                .collect();
            let directory = root.join(format!("{label}-{}", uuid::Uuid::new_v4()));
            std::fs::create_dir(&directory)?;

            let canonical_root = match std::fs::canonicalize(root) {
                Ok(path) => path,
                Err(error) => {
                    let _ = std::fs::remove_dir_all(&directory);
                    return Err(error);
                }
            };
            let canonical_directory = match std::fs::canonicalize(&directory) {
                Ok(path) => path,
                Err(error) => {
                    let _ = std::fs::remove_dir_all(&directory);
                    return Err(error);
                }
            };
            if !canonical_directory.starts_with(&canonical_root) {
                let _ = std::fs::remove_dir_all(&directory);
                return Err(std::io::Error::new(
                    std::io::ErrorKind::PermissionDenied,
                    "database test directory escaped the isolated temporary root",
                ));
            }

            Ok(Self {
                path: canonical_directory.join("test.sqlite"),
                directory: canonical_directory,
            })
        }

        pub(crate) fn path(&self) -> &Path {
            &self.path
        }

        pub(crate) fn directory(&self) -> &Path {
            &self.directory
        }
    }

    impl Drop for IsolatedTestDatabase {
        fn drop(&mut self) {
            let _ = std::fs::remove_dir_all(&self.directory);
        }
    }

    #[cfg(test)]
    mod tests {
        use super::ensure_isolated_test_mode;

        #[test]
        fn refuses_database_tests_when_development_database_override_is_configured() {
            assert!(ensure_isolated_test_mode(true).is_err());
            assert!(ensure_isolated_test_mode(false).is_ok());
        }
    }
}

#[cfg(test)]
mod tests {
    use super::test_support::IsolatedTestDatabase;
    use super::*;

    #[test]
    fn initial_schema_migrates_and_enforces_foreign_keys() {
        let database = IsolatedTestDatabase::new("initial-schema").unwrap();
        let conn = open_and_migrate(database.path()).unwrap();

        let foreign_keys: i64 = conn
            .query_row("PRAGMA foreign_keys", [], |row| row.get(0))
            .unwrap();
        assert_eq!(foreign_keys, 1);

        let business_count: i64 = conn
            .query_row("SELECT COUNT(*) FROM businesses", [], |row| row.get(0))
            .unwrap();
        assert_eq!(business_count, 1);

        let table_count: i64 = conn
            .query_row(
                "SELECT COUNT(*) FROM sqlite_master WHERE type = 'table'",
                [],
                |row| row.get(0),
            )
            .unwrap();
        assert!(table_count >= 38);
        let schema_version: i64 = conn
            .query_row("PRAGMA user_version", [], |row| row.get(0))
            .unwrap();
        assert_eq!(schema_version, 3);
        let admin_permission_count: i64 = conn
            .query_row(
                "SELECT COUNT(*) FROM role_permissions rp
                 JOIN roles r ON r.id = rp.role_id
                 WHERE r.role_code = 'ADMIN'",
                [],
                |row| row.get(0),
            )
            .unwrap();
        assert!(admin_permission_count >= 10);

        drop(conn);
        drop(database);
    }

    fn create_pre_domain_database(label: &str) -> (IsolatedTestDatabase, Connection) {
        let database = IsolatedTestDatabase::new(label).unwrap();
        let connection = Connection::open(database.path()).unwrap();
        connection
            .pragma_update(None, "foreign_keys", "ON")
            .unwrap();
        connection
            .execute_batch(include_str!("../migrations/001_initial_schema.sql"))
            .unwrap();
        seed_defaults(&connection).unwrap();
        (database, connection)
    }

    fn insert_migration_test_user(connection: &Connection) {
        connection
            .execute(
                "INSERT INTO users
                 (id, username, password_hash, full_name, is_active, created_at, updated_at)
                 VALUES ('migration-user', 'migration-user', 'test-hash', 'Migration User', 1, '2026-01-01', '2026-01-01')",
                [],
            )
            .unwrap();
    }

    #[test]
    fn business_domain_migration_preserves_repair_and_stock_data() {
        let (database, old) = create_pre_domain_database("business-domain-preserve");
        insert_migration_test_user(&old);
        old.execute(
            "INSERT INTO customers (id, customer_code, name, phone, created_at, updated_at)
             VALUES ('customer-1', 'C-1', 'Customer One', ' 555-0100 ', '2026-01-01', '2026-01-01')",
            [],
        )
        .unwrap();
        old.execute(
            "INSERT INTO vehicles (id, customer_id, license_plate, province, created_at, updated_at)
             VALUES ('vehicle-1', 'customer-1', 'ABC-123', 'Nakhon Ratchasima', '2026-01-01', '2026-01-01')",
            [],
        )
        .unwrap();
        old.execute(
            "INSERT INTO products
             (id, sku, product_name, cost_sat, selling_price_sat, track_stock, created_at, updated_at)
             VALUES ('product-1', 'SKU-1', 'Product One', 100, 200, 1, '2026-01-01', '2026-01-01')",
            [],
        )
        .unwrap();
        old.execute(
            "INSERT INTO repair_orders
             (id, document_no, branch_id, customer_id, vehicle_id, received_at, created_by, created_at, updated_at)
             VALUES ('repair-1', 'R-1', '00000000-0000-4000-8000-000000000002',
                     'customer-1', 'vehicle-1', '2026-01-01', 'migration-user', '2026-01-01', '2026-01-01')",
            [],
        )
        .unwrap();
        old.execute(
            "INSERT INTO repair_items (id, repair_order_id, item_type, description, quantity, created_at)
             VALUES ('repair-item-1', 'repair-1', 'part', 'Historical part', 1.25, '2026-01-01')",
            [],
        )
        .unwrap();
        old.execute(
            "INSERT INTO stock_movements
             (id, product_id, branch_id, movement_type, quantity, created_by, created_at)
             VALUES ('movement-1', 'product-1', '00000000-0000-4000-8000-000000000002',
                     'RECEIPT', 2.5, 'migration-user', '2026-01-01')",
            [],
        )
        .unwrap();
        drop(old);

        let migrated = open_and_migrate(database.path()).unwrap();
        let repair_order_id: Option<String> = migrated
            .query_row(
                "SELECT order_id FROM repair_orders WHERE id = 'repair-1'",
                [],
                |row| row.get(0),
            )
            .unwrap();
        let repair_quantity: i64 = migrated
            .query_row(
                "SELECT quantity_hundredths FROM repair_items WHERE id = 'repair-item-1'",
                [],
                |row| row.get(0),
            )
            .unwrap();
        let movement_quantity: i64 = migrated
            .query_row(
                "SELECT quantity_hundredths FROM stock_movements WHERE id = 'movement-1'",
                [],
                |row| row.get(0),
            )
            .unwrap();
        let nullable_customer: i64 = migrated
            .query_row(
                "SELECT \"notnull\" FROM pragma_table_info('vehicles') WHERE name = 'customer_id'",
                [],
                |row| row.get(0),
            )
            .unwrap();
        let nullable_customer_name: i64 = migrated
            .query_row(
                "SELECT \"notnull\" FROM pragma_table_info('customers') WHERE name = 'name'",
                [],
                |row| row.get(0),
            )
            .unwrap();
        let owner_new_grants: i64 = migrated
            .query_row(
                "SELECT COUNT(*)
                 FROM role_permissions rp
                 JOIN roles r ON r.id = rp.role_id
                 JOIN permissions p ON p.id = rp.permission_id
                 WHERE r.role_code = 'OWNER'
                   AND p.permission_code IN (
                       'products.read', 'products.write', 'products.delete',
                       'inventory.adjust', 'inventory.reverse',
                       'orders.read', 'orders.write', 'orders.mark_paid', 'orders.unpay',
                       'orders.cancel', 'orders.delete_draft',
                       'expenses.read', 'expenses.write', 'expenses.delete',
                       'reports.pnl.read', 'reports.read'
                   )",
                [],
                |row| row.get(0),
            )
            .unwrap();

        assert_eq!(repair_order_id, None);
        assert_eq!(repair_quantity, 125);
        assert_eq!(movement_quantity, 250);
        assert_eq!(nullable_customer, 0);
        assert_eq!(nullable_customer_name, 0);
        assert_eq!(owner_new_grants, 0);
        migrated
            .execute(
                "INSERT INTO customers (id, customer_code, name, phone, created_at, updated_at)
                 VALUES ('phone-only', 'C-PHONE', NULL, '555-0199', '2026-01-02', '2026-01-02')",
                [],
            )
            .unwrap();
        let foreign_key_violations: i64 = migrated
            .query_row("SELECT COUNT(*) FROM pragma_foreign_key_check", [], |row| {
                row.get(0)
            })
            .unwrap();
        assert_eq!(foreign_key_violations, 0);
        let linked_repair_count: i64 = migrated
            .query_row(
                "SELECT COUNT(*) FROM repair_orders ro
                 JOIN vehicles v ON v.id = ro.vehicle_id
                 WHERE ro.id = 'repair-1' AND v.id = 'vehicle-1'",
                [],
                |row| row.get(0),
            )
            .unwrap();
        assert_eq!(linked_repair_count, 1);
        drop(migrated);
        drop(database);
    }

    #[test]
    fn business_domain_migration_reports_existing_duplicates_and_guards_new_writes() {
        let (database, old) = create_pre_domain_database("business-domain-duplicates");
        old.execute_batch(
            "INSERT INTO customers (id, customer_code, name, phone, created_at, updated_at)
             VALUES
                 ('customer-a', 'C-A', 'Customer A', '(555) 010-2000', '2026-01-01', '2026-01-01'),
                 ('customer-b', 'C-B', 'Customer B', '5550102000', '2026-01-01', '2026-01-01');
             INSERT INTO vehicles (id, customer_id, license_plate, province, created_at, updated_at)
             VALUES
                 ('vehicle-a', 'customer-a', ' ab 123-cd ', 'Province A', '2026-01-01', '2026-01-01'),
                 ('vehicle-b', 'customer-b', 'AB123CD', 'Province B', '2026-01-01', '2026-01-01');",
        )
        .unwrap();
        drop(old);

        let migrated = open_and_migrate(database.path()).unwrap();
        let phone_collision_count: i64 = migrated
            .query_row(
                "SELECT COUNT(*) FROM customer_phone_duplicate_report",
                [],
                |row| row.get(0),
            )
            .unwrap();
        let plate_collision_count: i64 = migrated
            .query_row(
                "SELECT COUNT(*) FROM vehicle_plate_duplicate_report",
                [],
                |row| row.get(0),
            )
            .unwrap();
        assert_eq!(phone_collision_count, 1);
        assert_eq!(plate_collision_count, 1);
        assert!(
            migrated
                .execute(
                    "INSERT INTO customers
                     (id, customer_code, name, phone, created_at, updated_at)
                     VALUES ('customer-c', 'C-C', 'Customer C', '555-010-2000', '2026-01-01', '2026-01-01')",
                    [],
                )
                .is_err()
        );
        assert!(migrated
            .execute(
                "INSERT INTO vehicles
                     (id, license_plate, province, created_at, updated_at)
                     VALUES ('vehicle-c', 'AB 123CD', 'Province C', '2026-01-01', '2026-01-01')",
                [],
            )
            .is_err());
        migrated
            .execute(
                "INSERT INTO vehicles
                 (id, license_plate, province, created_at, updated_at)
                 VALUES ('vehicle-unlinked', 'ZX 987-QW', 'Province A', '2026-01-01', '2026-01-01')",
                [],
            )
            .unwrap();
        drop(migrated);
        drop(database);
    }

    #[test]
    fn business_domain_migration_rejects_unrepresentable_quantities_without_data_loss() {
        let (database, old) = create_pre_domain_database("business-domain-precision");
        insert_migration_test_user(&old);
        old.execute(
            "INSERT INTO products
             (id, sku, product_name, cost_sat, selling_price_sat, track_stock, created_at, updated_at)
             VALUES ('product-precision', 'SKU-P', 'Precision Product', 100, 200, 1, '2026-01-01', '2026-01-01')",
            [],
        )
        .unwrap();
        old.execute(
            "INSERT INTO stock_movements
             (id, product_id, branch_id, movement_type, quantity, created_by, created_at)
             VALUES ('movement-precision', 'product-precision',
                     '00000000-0000-4000-8000-000000000002', 'RECEIPT', 1.234,
                     'migration-user', '2026-01-01')",
            [],
        )
        .unwrap();
        drop(old);

        let error = open_and_migrate(database.path()).unwrap_err();
        assert!(error.to_string().contains("stock_movements.quantity"));

        let unchanged = Connection::open(database.path()).unwrap();
        let quantity: f64 = unchanged
            .query_row(
                "SELECT quantity FROM stock_movements WHERE id = 'movement-precision'",
                [],
                |row| row.get(0),
            )
            .unwrap();
        let orders_table_count: i64 = unchanged
            .query_row(
                "SELECT COUNT(*) FROM sqlite_master WHERE type = 'table' AND name = 'orders'",
                [],
                |row| row.get(0),
            )
            .unwrap();
        let migration_version: i64 = unchanged
            .query_row("SELECT MAX(version) FROM schema_migrations", [], |row| {
                row.get(0)
            })
            .unwrap();
        let foreign_keys: i64 = unchanged
            .query_row("PRAGMA foreign_keys", [], |row| row.get(0))
            .unwrap();
        assert!((quantity - 1.234).abs() < f64::EPSILON);
        assert_eq!(orders_table_count, 0);
        assert_eq!(migration_version, 2);
        assert_eq!(foreign_keys, 1);
        drop(unchanged);
        drop(database);
    }

    #[test]
    fn business_domain_migration_rolls_back_after_schema_changes_fail() {
        let (database, old) = create_pre_domain_database("business-domain-rollback");
        old.execute_batch(include_str!("../migrations/002_security_data_safety.sql"))
            .unwrap();
        old.execute_batch(
            "CREATE TABLE schema_migrations (
                 version INTEGER PRIMARY KEY,
                 name TEXT NOT NULL,
                 applied_at TEXT NOT NULL
             );
             INSERT INTO schema_migrations (version, name, applied_at)
             VALUES (1, '001_initial_schema', '2026-01-01'),
                    (2, '002_security_data_safety', '2026-01-01');
             CREATE TRIGGER reject_business_domain_migration
             BEFORE INSERT ON schema_migrations
             WHEN NEW.version = 3
             BEGIN
                 SELECT RAISE(ABORT, 'injected migration failure');
             END;",
        )
        .unwrap();
        drop(old);

        assert!(open_and_migrate(database.path()).is_err());

        let unchanged = Connection::open(database.path()).unwrap();
        let orders_table_count: i64 = unchanged
            .query_row(
                "SELECT COUNT(*) FROM sqlite_master WHERE type = 'table' AND name = 'orders'",
                [],
                |row| row.get(0),
            )
            .unwrap();
        let vehicles_customer_not_null: i64 = unchanged
            .query_row(
                "SELECT \"notnull\" FROM pragma_table_info('vehicles') WHERE name = 'customer_id'",
                [],
                |row| row.get(0),
            )
            .unwrap();
        let migration_version: i64 = unchanged
            .query_row("SELECT MAX(version) FROM schema_migrations", [], |row| {
                row.get(0)
            })
            .unwrap();
        let foreign_keys: i64 = unchanged
            .query_row("PRAGMA foreign_keys", [], |row| row.get(0))
            .unwrap();
        assert_eq!(orders_table_count, 0);
        assert_eq!(vehicles_customer_not_null, 1);
        assert_eq!(migration_version, 2);
        assert_eq!(foreign_keys, 1);
        drop(unchanged);
        drop(database);
    }

    #[test]
    fn security_migration_preserves_existing_owner_assignment() {
        let database = IsolatedTestDatabase::new("owner-migration").unwrap();
        let initial = Connection::open(database.path()).unwrap();
        initial
            .execute_batch(include_str!("../migrations/001_initial_schema.sql"))
            .unwrap();
        seed_defaults(&initial).unwrap();
        initial
            .execute(
                "INSERT INTO users
                 (id, username, password_hash, full_name, is_active, created_at, updated_at)
                 VALUES ('legacy-user', 'owner', 'legacy-hash', 'Legacy Owner', 1, '2026-01-01', '2026-01-01')",
                [],
            )
            .unwrap();
        initial
            .execute(
                "INSERT INTO user_roles (user_id, role_id)
                 VALUES ('legacy-user', '00000000-0000-4000-8000-000000000010')",
                [],
            )
            .unwrap();
        initial
            .execute(
                "INSERT INTO permissions (id, permission_code, description)
                 VALUES ('legacy-permission', 'legacy.owner.permission', 'Existing OWNER permission')",
                [],
            )
            .unwrap();
        initial
            .execute(
                "INSERT INTO role_permissions (role_id, permission_id)
                 VALUES ('00000000-0000-4000-8000-000000000010', 'legacy-permission')",
                [],
            )
            .unwrap();
        drop(initial);

        let migrated = open_and_migrate(database.path()).unwrap();
        let role_code: String = migrated
            .query_row(
                "SELECT r.role_code FROM user_roles ur
                 JOIN roles r ON r.id = ur.role_id
                 WHERE ur.user_id = 'legacy-user'",
                [],
                |row| row.get(0),
            )
            .unwrap();
        let mapping_count: i64 = migrated
            .query_row(
                "SELECT COUNT(*) FROM role_migration_map WHERE user_id = 'legacy-user'",
                [],
                |row| row.get(0),
            )
            .unwrap();
        let preserved_permission_count: i64 = migrated
            .query_row(
                "SELECT COUNT(*) FROM role_permissions rp
                 JOIN permissions p ON p.id = rp.permission_id
                 WHERE rp.role_id = '00000000-0000-4000-8000-000000000010'
                   AND p.permission_code = 'legacy.owner.permission'",
                [],
                |row| row.get(0),
            )
            .unwrap();
        let newly_granted_permission_count: i64 = migrated
            .query_row(
                "SELECT COUNT(*) FROM role_permissions rp
                 JOIN permissions p ON p.id = rp.permission_id
                 WHERE rp.role_id = '00000000-0000-4000-8000-000000000010'
                   AND p.permission_code IN (
                     'dashboard.read', 'customers.read', 'customers.write',
                     'vehicles.read', 'vehicles.write', 'users.read', 'users.manage',
                     'backup.create', 'backup.restore', 'audit.read'
                   )",
                [],
                |row| row.get(0),
            )
            .unwrap();
        assert_eq!(role_code, "OWNER");
        assert_eq!(mapping_count, 0);
        assert_eq!(preserved_permission_count, 1);
        assert_eq!(newly_granted_permission_count, 0);

        drop(migrated);
        drop(database);
    }
}
