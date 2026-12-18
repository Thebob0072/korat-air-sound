CREATE TABLE orders (
    id TEXT PRIMARY KEY,
    order_number TEXT NOT NULL UNIQUE,
    vehicle_id TEXT NOT NULL REFERENCES vehicles(id),
    status TEXT NOT NULL DEFAULT 'Draft'
        CHECK(status IN ('Draft', 'Quoted', 'InProgress', 'WaitingForParts', 'InvoicePending', 'Ready', 'Paid', 'Cancelled')),
    subtotal_sat INTEGER NOT NULL DEFAULT 0 CHECK(subtotal_sat >= 0),
    discount_sat INTEGER NOT NULL DEFAULT 0 CHECK(discount_sat >= 0),
    total_sat INTEGER NOT NULL DEFAULT 0 CHECK(total_sat >= 0),
    due_date TEXT,
    source_system TEXT,
    source_id TEXT,
    created_by TEXT NOT NULL REFERENCES users(id),
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

CREATE INDEX idx_orders_vehicle ON orders(vehicle_id, created_at);
CREATE INDEX idx_orders_status ON orders(status, updated_at);
CREATE INDEX idx_orders_due_date ON orders(due_date) WHERE due_date IS NOT NULL;
CREATE UNIQUE INDEX idx_orders_source ON orders(source_system, source_id)
    WHERE source_system IS NOT NULL AND source_id IS NOT NULL;

CREATE TABLE order_items (
    id TEXT PRIMARY KEY,
    order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
    product_id TEXT REFERENCES products(id),
    item_type TEXT NOT NULL,
    custom_label TEXT,
    technician_name TEXT,
    quantity_hundredths INTEGER NOT NULL CHECK(quantity_hundredths > 0),
    unit TEXT NOT NULL DEFAULT 'unit',
    unit_price_sat INTEGER NOT NULL CHECK(unit_price_sat >= 0),
    subtotal_sat INTEGER NOT NULL CHECK(subtotal_sat >= 0),
    metadata_json TEXT,
    warranty_months INTEGER,
    warranty_end_date TEXT,
    source_system TEXT,
    source_id TEXT,
    created_at TEXT NOT NULL
);

CREATE INDEX idx_order_items_order ON order_items(order_id, created_at);
CREATE INDEX idx_order_items_product ON order_items(product_id) WHERE product_id IS NOT NULL;
CREATE UNIQUE INDEX idx_order_items_source ON order_items(source_system, source_id)
    WHERE source_system IS NOT NULL AND source_id IS NOT NULL;

CREATE TABLE order_status_history (
    id TEXT PRIMARY KEY,
    order_id TEXT NOT NULL REFERENCES orders(id),
    old_status TEXT,
    new_status TEXT NOT NULL,
    changed_by TEXT NOT NULL REFERENCES users(id),
    note TEXT,
    changed_at TEXT NOT NULL
);

CREATE INDEX idx_order_status_history_order ON order_status_history(order_id, changed_at);

ALTER TABLE repair_orders ADD COLUMN order_id TEXT REFERENCES orders(id);
CREATE UNIQUE INDEX idx_repair_orders_order ON repair_orders(order_id)
    WHERE order_id IS NOT NULL;

CREATE TABLE repair_items_new (
    id TEXT PRIMARY KEY,
    repair_order_id TEXT NOT NULL REFERENCES repair_orders(id),
    product_id TEXT REFERENCES products(id),
    item_type TEXT NOT NULL,
    description TEXT NOT NULL,
    quantity_hundredths INTEGER NOT NULL,
    unit TEXT NOT NULL DEFAULT 'unit',
    unit_price_sat INTEGER NOT NULL DEFAULT 0,
    cost_sat INTEGER NOT NULL DEFAULT 0,
    discount_sat INTEGER NOT NULL DEFAULT 0,
    vat_rate REAL NOT NULL DEFAULT 0,
    vat_amount_sat INTEGER NOT NULL DEFAULT 0,
    line_total_sat INTEGER NOT NULL DEFAULT 0,
    order_item_id TEXT REFERENCES order_items(id),
    billing_type TEXT NOT NULL DEFAULT 'legacy_unmapped'
        CHECK(billing_type IN ('legacy_unmapped', 'shared_order_item', 'non_billed')),
    created_at TEXT NOT NULL
);

INSERT INTO repair_items_new (
    id, repair_order_id, product_id, item_type, description, quantity_hundredths,
    unit, unit_price_sat, cost_sat, discount_sat, vat_rate, vat_amount_sat,
    line_total_sat, billing_type, created_at
)
SELECT
    id, repair_order_id, product_id, item_type, description,
    CAST(ROUND(quantity * 100.0) AS INTEGER),
    unit, unit_price_sat, cost_sat, discount_sat, vat_rate, vat_amount_sat,
    line_total_sat, 'legacy_unmapped', created_at
FROM repair_items;

DROP TABLE repair_items;
ALTER TABLE repair_items_new RENAME TO repair_items;
CREATE INDEX idx_repair_items_order_item ON repair_items(order_item_id)
    WHERE order_item_id IS NOT NULL;

CREATE TABLE customers_new (
    id TEXT PRIMARY KEY,
    customer_code TEXT NOT NULL UNIQUE,
    customer_type TEXT NOT NULL DEFAULT 'individual'
        CHECK(customer_type IN ('individual', 'company')),
    name TEXT,
    tax_id TEXT,
    phone TEXT,
    email TEXT,
    billing_address TEXT,
    tax_address TEXT,
    tax_branch_code TEXT,
    is_vat_customer INTEGER NOT NULL DEFAULT 0,
    notes TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    phone_normalized TEXT
        GENERATED ALWAYS AS (
            CASE
                WHEN phone IS NULL OR trim(phone) = '' THEN NULL
                ELSE NULLIF(
                    replace(replace(replace(replace(
                        trim(phone), ' ', ''), '-', ''), '(', ''), ')', ''),
                    ''
                )
            END
        ) VIRTUAL
);

INSERT INTO customers_new (
    id, customer_code, customer_type, name, tax_id, phone, email,
    billing_address, tax_address, tax_branch_code, is_vat_customer,
    notes, created_at, updated_at
)
SELECT
    id, customer_code, customer_type, name, tax_id, phone, email,
    billing_address, tax_address, tax_branch_code, is_vat_customer,
    notes, created_at, updated_at
FROM customers;

DROP TABLE customers;
ALTER TABLE customers_new RENAME TO customers;
CREATE INDEX idx_customers_phone ON customers(phone);
CREATE INDEX idx_customers_phone_normalized ON customers(phone_normalized)
    WHERE phone_normalized IS NOT NULL;

CREATE TABLE vehicles_new (
    id TEXT PRIMARY KEY,
    customer_id TEXT REFERENCES customers(id) ON DELETE SET NULL,
    license_plate TEXT NOT NULL,
    province TEXT NOT NULL,
    brand TEXT,
    model TEXT,
    model_year INTEGER,
    color TEXT,
    vin TEXT,
    engine_number TEXT,
    mileage INTEGER,
    notes TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    license_plate_normalized TEXT
        GENERATED ALWAYS AS (
            NULLIF(
                replace(replace(upper(trim(license_plate)), ' ', ''), '-', ''),
                ''
            )
        ) VIRTUAL
);

INSERT INTO vehicles_new (
    id, customer_id, license_plate, province, brand, model, model_year, color,
    vin, engine_number, mileage, notes, created_at, updated_at
)
SELECT
    id, customer_id, license_plate, province, brand, model, model_year, color,
    vin, engine_number, mileage, notes, created_at, updated_at
FROM vehicles;

DROP TABLE vehicles;
ALTER TABLE vehicles_new RENAME TO vehicles;
CREATE INDEX idx_vehicles_plate ON vehicles(license_plate, province);
CREATE INDEX idx_vehicles_plate_normalized ON vehicles(license_plate_normalized)
    WHERE license_plate_normalized IS NOT NULL;

CREATE VIEW customer_phone_duplicate_report AS
SELECT phone_normalized, COUNT(*) AS duplicate_count, group_concat(id, ',') AS customer_ids
FROM customers
WHERE phone_normalized IS NOT NULL
GROUP BY phone_normalized
HAVING COUNT(*) > 1;

CREATE VIEW vehicle_plate_duplicate_report AS
SELECT license_plate_normalized, COUNT(*) AS duplicate_count, group_concat(id, ',') AS vehicle_ids
FROM vehicles
WHERE license_plate_normalized IS NOT NULL
GROUP BY license_plate_normalized
HAVING COUNT(*) > 1;

CREATE TRIGGER customers_unique_phone_insert
BEFORE INSERT ON customers
WHEN NEW.phone_normalized IS NOT NULL
 AND EXISTS (
    SELECT 1 FROM customers
    WHERE phone_normalized = NEW.phone_normalized
 )
BEGIN
    SELECT RAISE(ABORT, 'duplicate normalized customer phone');
END;

CREATE TRIGGER customers_unique_phone_update
BEFORE UPDATE OF phone ON customers
WHEN NEW.phone_normalized IS NOT NULL
 AND EXISTS (
    SELECT 1 FROM customers
    WHERE phone_normalized = NEW.phone_normalized AND id <> NEW.id
 )
BEGIN
    SELECT RAISE(ABORT, 'duplicate normalized customer phone');
END;

CREATE TRIGGER vehicles_unique_plate_insert
BEFORE INSERT ON vehicles
WHEN NEW.license_plate_normalized IS NULL
 OR EXISTS (
    SELECT 1 FROM vehicles
    WHERE license_plate_normalized = NEW.license_plate_normalized
 )
BEGIN
    SELECT RAISE(ABORT, 'duplicate or empty normalized license plate');
END;

CREATE TRIGGER vehicles_unique_plate_update
BEFORE UPDATE OF license_plate ON vehicles
WHEN NEW.license_plate_normalized IS NULL
 OR EXISTS (
    SELECT 1 FROM vehicles
    WHERE license_plate_normalized = NEW.license_plate_normalized AND id <> NEW.id
 )
BEGIN
    SELECT RAISE(ABORT, 'duplicate or empty normalized license plate');
END;

CREATE TRIGGER repair_items_validate_billing_insert
BEFORE INSERT ON repair_items
WHEN NEW.quantity_hundredths <= 0
 OR NEW.billing_type = 'legacy_unmapped'
 OR (NEW.billing_type = 'shared_order_item' AND (
        NEW.order_item_id IS NULL
        OR NOT EXISTS (
            SELECT 1
            FROM repair_orders ro
            JOIN order_items oi ON oi.order_id = ro.order_id
            WHERE ro.id = NEW.repair_order_id AND oi.id = NEW.order_item_id
        )
    ))
 OR (NEW.billing_type = 'non_billed' AND NEW.order_item_id IS NOT NULL)
BEGIN
    SELECT RAISE(ABORT, 'repair item billing reference is invalid');
END;

CREATE TRIGGER repair_items_validate_billing_update
BEFORE UPDATE OF repair_order_id, order_item_id, billing_type, quantity_hundredths ON repair_items
WHEN NEW.quantity_hundredths <= 0
 OR NEW.billing_type = 'legacy_unmapped'
 OR (NEW.billing_type = 'shared_order_item' AND (
        NEW.order_item_id IS NULL
        OR NOT EXISTS (
            SELECT 1
            FROM repair_orders ro
            JOIN order_items oi ON oi.order_id = ro.order_id
            WHERE ro.id = NEW.repair_order_id AND oi.id = NEW.order_item_id
        )
    ))
 OR (NEW.billing_type = 'non_billed' AND NEW.order_item_id IS NOT NULL)
BEGIN
    SELECT RAISE(ABORT, 'repair item billing reference is invalid');
END;

ALTER TABLE products ADD COLUMN minimum_stock_hundredths INTEGER;
ALTER TABLE purchase_order_items ADD COLUMN quantity_hundredths INTEGER;
ALTER TABLE purchase_order_items ADD COLUMN received_quantity_hundredths INTEGER;
ALTER TABLE quotation_items ADD COLUMN quantity_hundredths INTEGER;
ALTER TABLE invoice_items ADD COLUMN quantity_hundredths INTEGER;
ALTER TABLE tax_adjustment_items ADD COLUMN quantity_hundredths INTEGER;
ALTER TABLE supplier_invoice_items ADD COLUMN quantity_hundredths INTEGER;
ALTER TABLE inventory_count_items ADD COLUMN system_quantity_hundredths INTEGER;
ALTER TABLE inventory_count_items ADD COLUMN counted_quantity_hundredths INTEGER;
ALTER TABLE inventory_count_items ADD COLUMN difference_quantity_hundredths INTEGER;

CREATE TABLE stock_movements_new (
    id TEXT PRIMARY KEY,
    product_id TEXT NOT NULL REFERENCES products(id),
    branch_id TEXT NOT NULL REFERENCES branches(id),
    movement_type TEXT NOT NULL,
    quantity_hundredths INTEGER NOT NULL,
    unit_cost_sat INTEGER NOT NULL DEFAULT 0,
    reference_type TEXT,
    reference_id TEXT,
    effect_key TEXT,
    reversal_of_movement_id TEXT REFERENCES stock_movements_new(id),
    note TEXT,
    created_by TEXT NOT NULL REFERENCES users(id),
    created_at TEXT NOT NULL
);

INSERT INTO stock_movements_new (
    id, product_id, branch_id, movement_type, quantity_hundredths,
    unit_cost_sat, reference_type, reference_id, note, created_by, created_at
)
SELECT
    id, product_id, branch_id, movement_type,
    CAST(ROUND(quantity * 100.0) AS INTEGER),
    unit_cost_sat, reference_type, reference_id, note, created_by, created_at
FROM stock_movements;

DROP TABLE stock_movements;
ALTER TABLE stock_movements_new RENAME TO stock_movements;
CREATE INDEX idx_stock_product ON stock_movements(product_id, branch_id, created_at);

UPDATE products
SET minimum_stock_hundredths = CAST(ROUND(minimum_stock * 100.0) AS INTEGER);
UPDATE purchase_order_items
SET quantity_hundredths = CAST(ROUND(quantity * 100.0) AS INTEGER),
    received_quantity_hundredths = CAST(ROUND(received_quantity * 100.0) AS INTEGER);
UPDATE quotation_items
SET quantity_hundredths = CAST(ROUND(quantity * 100.0) AS INTEGER);
UPDATE invoice_items
SET quantity_hundredths = CAST(ROUND(quantity * 100.0) AS INTEGER);
UPDATE tax_adjustment_items
SET quantity_hundredths = CAST(ROUND(quantity * 100.0) AS INTEGER);
UPDATE supplier_invoice_items
SET quantity_hundredths = CAST(ROUND(quantity * 100.0) AS INTEGER);
UPDATE inventory_count_items
SET system_quantity_hundredths = CAST(ROUND(system_quantity * 100.0) AS INTEGER),
    counted_quantity_hundredths = CAST(ROUND(counted_quantity * 100.0) AS INTEGER),
    difference_quantity_hundredths = CAST(ROUND(difference_quantity * 100.0) AS INTEGER);

CREATE UNIQUE INDEX idx_stock_movement_effect_key ON stock_movements(effect_key)
    WHERE effect_key IS NOT NULL;
CREATE UNIQUE INDEX idx_stock_movement_reversal ON stock_movements(reversal_of_movement_id)
    WHERE reversal_of_movement_id IS NOT NULL;
CREATE INDEX idx_stock_movement_source ON stock_movements(reference_type, reference_id);

CREATE TRIGGER stock_movements_require_fixed_effect
BEFORE INSERT ON stock_movements
WHEN NEW.quantity_hundredths IS NULL
 OR NEW.quantity_hundredths <= 0
 OR NEW.effect_key IS NULL
 OR trim(NEW.effect_key) = ''
BEGIN
    SELECT RAISE(ABORT, 'stock movement requires positive fixed quantity and effect key');
END;

INSERT OR IGNORE INTO permissions (id, permission_code, description)
VALUES
    ('00000000-0000-4000-8000-000000000111', 'products.read', 'Read product records and availability'),
    ('00000000-0000-4000-8000-000000000112', 'products.write', 'Create and update products'),
    ('00000000-0000-4000-8000-000000000113', 'products.delete', 'Delete eligible products'),
    ('00000000-0000-4000-8000-000000000114', 'inventory.adjust', 'Post reasoned inventory adjustments'),
    ('00000000-0000-4000-8000-000000000115', 'inventory.reverse', 'Reverse an exact stock movement'),
    ('00000000-0000-4000-8000-000000000116', 'orders.read', 'Read Orders, Repairs, and receivables'),
    ('00000000-0000-4000-8000-000000000117', 'orders.write', 'Create and update Orders and Repairs'),
    ('00000000-0000-4000-8000-000000000118', 'orders.mark_paid', 'Mark an Order paid without creating payment evidence'),
    ('00000000-0000-4000-8000-000000000119', 'orders.unpay', 'Reverse the Order paid state and exact stock effect'),
    ('00000000-0000-4000-8000-000000000120', 'orders.cancel', 'Cancel an Order with required stock reversal'),
    ('00000000-0000-4000-8000-000000000121', 'orders.delete_draft', 'Delete an eligible Draft Order'),
    ('00000000-0000-4000-8000-000000000122', 'expenses.read', 'Read expense records'),
    ('00000000-0000-4000-8000-000000000123', 'expenses.write', 'Create expense records'),
    ('00000000-0000-4000-8000-000000000124', 'expenses.delete', 'Delete eligible expense records'),
    ('00000000-0000-4000-8000-000000000125', 'reports.pnl.read', 'Read profit and loss reports'),
    ('00000000-0000-4000-8000-000000000126', 'reports.read', 'Read operational reports');

INSERT OR IGNORE INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM roles r CROSS JOIN permissions p
WHERE r.role_code = 'ADMIN'
  AND p.permission_code IN (
      'products.read', 'products.write', 'products.delete',
      'inventory.adjust', 'inventory.reverse',
      'orders.read', 'orders.write', 'orders.mark_paid', 'orders.unpay',
      'orders.cancel', 'orders.delete_draft',
      'expenses.read', 'expenses.write', 'expenses.delete',
      'reports.pnl.read', 'reports.read'
  );

INSERT OR IGNORE INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM roles r CROSS JOIN permissions p
WHERE r.role_code = 'MANAGER'
  AND p.permission_code IN (
      'products.read', 'products.write',
      'inventory.adjust', 'inventory.reverse',
      'orders.read', 'orders.write', 'orders.mark_paid', 'orders.unpay',
      'orders.cancel', 'orders.delete_draft',
      'expenses.read', 'expenses.write', 'reports.read'
  );

INSERT OR IGNORE INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM roles r CROSS JOIN permissions p
WHERE r.role_code = 'EMPLOYEE'
  AND p.permission_code IN (
      'products.read', 'orders.read', 'orders.write', 'orders.mark_paid'
  );

PRAGMA user_version = 3;
