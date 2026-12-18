PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS businesses (
    id TEXT PRIMARY KEY,
    legal_name TEXT NOT NULL,
    trade_name TEXT NOT NULL,
    tax_id TEXT NOT NULL,
    vat_registered INTEGER NOT NULL DEFAULT 1,
    vat_registration_date TEXT,
    address TEXT NOT NULL,
    phone TEXT,
    email TEXT,
    logo_path TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS branches (
    id TEXT PRIMARY KEY,
    business_id TEXT NOT NULL REFERENCES businesses(id),
    branch_code TEXT NOT NULL,
    branch_name TEXT NOT NULL,
    address TEXT,
    phone TEXT,
    tax_branch_code TEXT NOT NULL DEFAULT '00000',
    is_head_office INTEGER NOT NULL DEFAULT 1,
    is_active INTEGER NOT NULL DEFAULT 1,
    UNIQUE(business_id, branch_code)
);

CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    username TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    full_name TEXT NOT NULL,
    phone TEXT,
    is_active INTEGER NOT NULL DEFAULT 1,
    last_login_at TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS roles (
    id TEXT PRIMARY KEY,
    role_code TEXT NOT NULL UNIQUE,
    role_name TEXT NOT NULL,
    description TEXT
);

CREATE TABLE IF NOT EXISTS permissions (
    id TEXT PRIMARY KEY,
    permission_code TEXT NOT NULL UNIQUE,
    description TEXT
);

CREATE TABLE IF NOT EXISTS user_roles (
    user_id TEXT NOT NULL REFERENCES users(id),
    role_id TEXT NOT NULL REFERENCES roles(id),
    branch_id TEXT REFERENCES branches(id),
    PRIMARY KEY(user_id, role_id)
);

CREATE TABLE IF NOT EXISTS role_permissions (
    role_id TEXT NOT NULL REFERENCES roles(id),
    permission_id TEXT NOT NULL REFERENCES permissions(id),
    PRIMARY KEY(role_id, permission_id)
);

CREATE TABLE IF NOT EXISTS customers (
    id TEXT PRIMARY KEY,
    customer_code TEXT NOT NULL UNIQUE,
    customer_type TEXT NOT NULL DEFAULT 'individual' CHECK(customer_type IN ('individual','company')),
    name TEXT NOT NULL,
    tax_id TEXT,
    phone TEXT,
    email TEXT,
    billing_address TEXT,
    tax_address TEXT,
    tax_branch_code TEXT,
    is_vat_customer INTEGER NOT NULL DEFAULT 0,
    notes TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_customers_phone ON customers(phone);

CREATE TABLE IF NOT EXISTS vehicles (
    id TEXT PRIMARY KEY,
    customer_id TEXT NOT NULL REFERENCES customers(id),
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
    updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_vehicles_plate ON vehicles(license_plate, province);

CREATE TABLE IF NOT EXISTS repair_orders (
    id TEXT PRIMARY KEY,
    document_no TEXT NOT NULL UNIQUE,
    branch_id TEXT NOT NULL REFERENCES branches(id),
    customer_id TEXT NOT NULL REFERENCES customers(id),
    vehicle_id TEXT NOT NULL REFERENCES vehicles(id),
    assigned_user_id TEXT REFERENCES users(id),
    received_at TEXT NOT NULL,
    completed_at TEXT,
    customer_complaint TEXT,
    diagnosis TEXT,
    technician_notes TEXT,
    status TEXT NOT NULL DEFAULT 'received',
    odometer INTEGER,
    subtotal_sat INTEGER NOT NULL DEFAULT 0,
    discount_sat INTEGER NOT NULL DEFAULT 0,
    vat_sat INTEGER NOT NULL DEFAULT 0,
    grand_total_sat INTEGER NOT NULL DEFAULT 0,
    created_by TEXT NOT NULL REFERENCES users(id),
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS repair_items (
    id TEXT PRIMARY KEY,
    repair_order_id TEXT NOT NULL REFERENCES repair_orders(id),
    product_id TEXT REFERENCES products(id),
    item_type TEXT NOT NULL,
    description TEXT NOT NULL,
    quantity REAL NOT NULL DEFAULT 1,
    unit TEXT NOT NULL DEFAULT 'unit',
    unit_price_sat INTEGER NOT NULL DEFAULT 0,
    cost_sat INTEGER NOT NULL DEFAULT 0,
    discount_sat INTEGER NOT NULL DEFAULT 0,
    vat_rate REAL NOT NULL DEFAULT 0,
    vat_amount_sat INTEGER NOT NULL DEFAULT 0,
    line_total_sat INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS repair_status_history (
    id TEXT PRIMARY KEY,
    repair_order_id TEXT NOT NULL REFERENCES repair_orders(id),
    old_status TEXT,
    new_status TEXT NOT NULL,
    changed_by TEXT NOT NULL REFERENCES users(id),
    note TEXT,
    changed_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS quotations (
    id TEXT PRIMARY KEY,
    document_no TEXT NOT NULL UNIQUE,
    branch_id TEXT NOT NULL REFERENCES branches(id),
    customer_id TEXT NOT NULL REFERENCES customers(id),
    vehicle_id TEXT REFERENCES vehicles(id),
    repair_order_id TEXT REFERENCES repair_orders(id),
    issue_date TEXT NOT NULL,
    expiry_date TEXT,
    status TEXT NOT NULL DEFAULT 'draft',
    subtotal_sat INTEGER NOT NULL DEFAULT 0,
    discount_sat INTEGER NOT NULL DEFAULT 0,
    vat_sat INTEGER NOT NULL DEFAULT 0,
    grand_total_sat INTEGER NOT NULL DEFAULT 0,
    notes TEXT,
    created_by TEXT NOT NULL REFERENCES users(id),
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS quotation_items (
    id TEXT PRIMARY KEY,
    quotation_id TEXT NOT NULL REFERENCES quotations(id),
    description TEXT NOT NULL,
    item_type TEXT NOT NULL,
    quantity REAL NOT NULL DEFAULT 1,
    unit TEXT NOT NULL DEFAULT 'unit',
    unit_price_sat INTEGER NOT NULL DEFAULT 0,
    discount_sat INTEGER NOT NULL DEFAULT 0,
    vat_rate REAL NOT NULL DEFAULT 0,
    vat_amount_sat INTEGER NOT NULL DEFAULT 0,
    line_total_sat INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS suppliers (
    id TEXT PRIMARY KEY,
    supplier_code TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    tax_id TEXT,
    phone TEXT,
    address TEXT,
    email TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS purchase_orders (
    id TEXT PRIMARY KEY,
    document_no TEXT NOT NULL UNIQUE,
    supplier_id TEXT NOT NULL REFERENCES suppliers(id),
    branch_id TEXT NOT NULL REFERENCES branches(id),
    order_date TEXT NOT NULL,
    expected_date TEXT,
    status TEXT NOT NULL DEFAULT 'draft',
    subtotal_sat INTEGER NOT NULL DEFAULT 0,
    vat_sat INTEGER NOT NULL DEFAULT 0,
    grand_total_sat INTEGER NOT NULL DEFAULT 0,
    created_by TEXT NOT NULL REFERENCES users(id),
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS products (
    id TEXT PRIMARY KEY,
    sku TEXT NOT NULL UNIQUE,
    barcode TEXT,
    product_name TEXT NOT NULL,
    category TEXT,
    brand TEXT,
    unit TEXT NOT NULL DEFAULT 'unit',
    cost_sat INTEGER NOT NULL DEFAULT 0,
    selling_price_sat INTEGER NOT NULL DEFAULT 0,
    vat_rate REAL NOT NULL DEFAULT 0,
    track_stock INTEGER NOT NULL DEFAULT 1,
    minimum_stock REAL NOT NULL DEFAULT 0,
    is_active INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS purchase_order_items (
    id TEXT PRIMARY KEY,
    purchase_order_id TEXT NOT NULL REFERENCES purchase_orders(id),
    product_id TEXT NOT NULL REFERENCES products(id),
    description TEXT NOT NULL,
    quantity REAL NOT NULL,
    received_quantity REAL NOT NULL DEFAULT 0,
    unit_cost_sat INTEGER NOT NULL,
    vat_rate REAL NOT NULL DEFAULT 0,
    vat_amount_sat INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS stock_movements (
    id TEXT PRIMARY KEY,
    product_id TEXT NOT NULL REFERENCES products(id),
    branch_id TEXT NOT NULL REFERENCES branches(id),
    movement_type TEXT NOT NULL,
    quantity REAL NOT NULL,
    unit_cost_sat INTEGER NOT NULL DEFAULT 0,
    reference_type TEXT,
    reference_id TEXT,
    note TEXT,
    created_by TEXT NOT NULL REFERENCES users(id),
    created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_stock_product ON stock_movements(product_id, branch_id, created_at);

CREATE TABLE IF NOT EXISTS tax_rates (
    id TEXT PRIMARY KEY,
    tax_code TEXT NOT NULL,
    tax_name TEXT NOT NULL,
    rate REAL NOT NULL,
    effective_from TEXT NOT NULL,
    effective_to TEXT,
    is_active INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS invoices (
    id TEXT PRIMARY KEY,
    document_no TEXT NOT NULL UNIQUE,
    branch_id TEXT NOT NULL REFERENCES branches(id),
    customer_id TEXT NOT NULL REFERENCES customers(id),
    repair_order_id TEXT REFERENCES repair_orders(id),
    quotation_id TEXT REFERENCES quotations(id),
    invoice_type TEXT NOT NULL DEFAULT 'tax_invoice_full',
    issue_date TEXT NOT NULL,
    due_date TEXT,
    customer_name_snapshot TEXT NOT NULL,
    customer_tax_id_snapshot TEXT,
    customer_address_snapshot TEXT,
    customer_branch_snapshot TEXT,
    seller_name_snapshot TEXT,
    seller_tax_id_snapshot TEXT,
    seller_address_snapshot TEXT,
    seller_branch_snapshot TEXT,
    tax_point_date TEXT,
    tax_invoice_no TEXT,
    pricing_mode TEXT NOT NULL DEFAULT 'exclusive' CHECK(pricing_mode IN ('exclusive','inclusive')),
    subtotal_sat INTEGER NOT NULL DEFAULT 0,
    discount_sat INTEGER NOT NULL DEFAULT 0,
    tax_base_sat INTEGER NOT NULL DEFAULT 0,
    vat_sat INTEGER NOT NULL DEFAULT 0,
    grand_total_sat INTEGER NOT NULL DEFAULT 0,
    paid_sat INTEGER NOT NULL DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'draft',
    cancelled_at TEXT,
    cancellation_reason TEXT,
    created_by TEXT NOT NULL REFERENCES users(id),
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS invoice_items (
    id TEXT PRIMARY KEY,
    invoice_id TEXT NOT NULL REFERENCES invoices(id),
    description TEXT NOT NULL,
    quantity REAL NOT NULL,
    unit TEXT NOT NULL,
    unit_price_sat INTEGER NOT NULL,
    discount_sat INTEGER NOT NULL DEFAULT 0,
    tax_code TEXT NOT NULL,
    vat_rate REAL NOT NULL DEFAULT 0,
    tax_base_sat INTEGER NOT NULL DEFAULT 0,
    vat_amount_sat INTEGER NOT NULL DEFAULT 0,
    line_total_sat INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS payments (
    id TEXT PRIMARY KEY,
    receipt_no TEXT NOT NULL UNIQUE,
    customer_id TEXT NOT NULL REFERENCES customers(id),
    payment_date TEXT NOT NULL,
    payment_method TEXT NOT NULL,
    amount_sat INTEGER NOT NULL CHECK(amount_sat >= 0),
    reference_no TEXT,
    note TEXT,
    received_by TEXT NOT NULL REFERENCES users(id),
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS payment_allocations (
    id TEXT PRIMARY KEY,
    payment_id TEXT NOT NULL REFERENCES payments(id),
    invoice_id TEXT NOT NULL REFERENCES invoices(id),
    allocated_sat INTEGER NOT NULL CHECK(allocated_sat > 0),
    UNIQUE(payment_id, invoice_id)
);

CREATE TABLE IF NOT EXISTS expenses (
    id TEXT PRIMARY KEY,
    document_no TEXT NOT NULL UNIQUE,
    branch_id TEXT NOT NULL REFERENCES branches(id),
    expense_date TEXT NOT NULL,
    category TEXT NOT NULL,
    description TEXT NOT NULL,
    supplier_id TEXT REFERENCES suppliers(id),
    amount_before_vat_sat INTEGER NOT NULL DEFAULT 0,
    vat_sat INTEGER NOT NULL DEFAULT 0,
    withholding_tax_sat INTEGER NOT NULL DEFAULT 0,
    total_sat INTEGER NOT NULL DEFAULT 0,
    payment_method TEXT,
    created_by TEXT NOT NULL REFERENCES users(id),
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS document_sequences (
    id TEXT PRIMARY KEY,
    branch_id TEXT NOT NULL REFERENCES branches(id),
    document_type TEXT NOT NULL,
    period TEXT NOT NULL,
    prefix TEXT NOT NULL,
    next_number INTEGER NOT NULL DEFAULT 1,
    UNIQUE(branch_id, document_type, period)
);

CREATE TABLE IF NOT EXISTS attachments (
    id TEXT PRIMARY KEY,
    entity_type TEXT NOT NULL,
    entity_id TEXT NOT NULL,
    file_name TEXT NOT NULL,
    relative_path TEXT NOT NULL,
    mime_type TEXT,
    file_size INTEGER,
    sha256 TEXT,
    created_by TEXT REFERENCES users(id),
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS audit_logs (
    id TEXT PRIMARY KEY,
    user_id TEXT REFERENCES users(id),
    action TEXT NOT NULL,
    entity_type TEXT NOT NULL,
    entity_id TEXT,
    old_values_json TEXT,
    new_values_json TEXT,
    reason TEXT,
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS backup_logs (
    id TEXT PRIMARY KEY,
    destination TEXT NOT NULL,
    backup_path TEXT NOT NULL,
    backup_size INTEGER,
    checksum_sha256 TEXT,
    status TEXT NOT NULL,
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS app_settings (
    setting_key TEXT PRIMARY KEY,
    setting_value TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS tax_adjustment_notes (
    id TEXT PRIMARY KEY,
    document_no TEXT NOT NULL UNIQUE,
    note_type TEXT NOT NULL CHECK(note_type IN ('debit_note','credit_note')),
    original_invoice_id TEXT NOT NULL REFERENCES invoices(id),
    customer_id TEXT NOT NULL REFERENCES customers(id),
    issue_date TEXT NOT NULL,
    reason TEXT NOT NULL,
    tax_base_difference_sat INTEGER NOT NULL,
    vat_difference_sat INTEGER NOT NULL,
    total_difference_sat INTEGER NOT NULL,
    status TEXT NOT NULL DEFAULT 'draft',
    created_by TEXT NOT NULL REFERENCES users(id),
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS tax_adjustment_items (
    id TEXT PRIMARY KEY,
    adjustment_id TEXT NOT NULL REFERENCES tax_adjustment_notes(id),
    description TEXT NOT NULL,
    quantity REAL NOT NULL,
    amount_difference_sat INTEGER NOT NULL,
    vat_rate REAL NOT NULL,
    vat_difference_sat INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS supplier_invoices (
    id TEXT PRIMARY KEY,
    supplier_id TEXT NOT NULL REFERENCES suppliers(id),
    supplier_document_no TEXT NOT NULL,
    received_date TEXT NOT NULL,
    tax_invoice_date TEXT,
    tax_invoice_type TEXT,
    tax_base_sat INTEGER NOT NULL DEFAULT 0,
    vat_sat INTEGER NOT NULL DEFAULT 0,
    total_sat INTEGER NOT NULL DEFAULT 0,
    input_vat_creditable INTEGER NOT NULL DEFAULT 1,
    status TEXT NOT NULL DEFAULT 'recorded',
    created_by TEXT NOT NULL REFERENCES users(id),
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS supplier_invoice_items (
    id TEXT PRIMARY KEY,
    supplier_invoice_id TEXT NOT NULL REFERENCES supplier_invoices(id),
    description TEXT NOT NULL,
    quantity REAL NOT NULL,
    amount_sat INTEGER NOT NULL,
    vat_rate REAL NOT NULL,
    vat_sat INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS inventory_counts (
    id TEXT PRIMARY KEY,
    document_no TEXT NOT NULL UNIQUE,
    branch_id TEXT NOT NULL REFERENCES branches(id),
    count_date TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'draft',
    created_by TEXT NOT NULL REFERENCES users(id),
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS inventory_count_items (
    id TEXT PRIMARY KEY,
    count_id TEXT NOT NULL REFERENCES inventory_counts(id),
    product_id TEXT NOT NULL REFERENCES products(id),
    system_quantity REAL NOT NULL,
    counted_quantity REAL NOT NULL,
    difference_quantity REAL NOT NULL
);

CREATE TABLE IF NOT EXISTS document_cancellations (
    id TEXT PRIMARY KEY,
    document_type TEXT NOT NULL,
    document_id TEXT NOT NULL,
    reason TEXT NOT NULL,
    cancelled_by TEXT NOT NULL REFERENCES users(id),
    cancelled_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS product_categories (
    id TEXT PRIMARY KEY,
    code TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    is_active INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS service_catalog (
    id TEXT PRIMARY KEY,
    code TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    base_price_sat INTEGER NOT NULL DEFAULT 0,
    vat_rate REAL NOT NULL DEFAULT 0,
    is_active INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS stock_receipts (
    id TEXT PRIMARY KEY,
    document_no TEXT NOT NULL UNIQUE,
    purchase_order_id TEXT REFERENCES purchase_orders(id),
    branch_id TEXT NOT NULL REFERENCES branches(id),
    received_at TEXT NOT NULL,
    created_by TEXT NOT NULL REFERENCES users(id),
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS document_replacements (
    id TEXT PRIMARY KEY,
    document_type TEXT NOT NULL,
    original_document_id TEXT NOT NULL,
    replacement_document_id TEXT NOT NULL,
    reason TEXT NOT NULL,
    created_by TEXT NOT NULL REFERENCES users(id),
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS fiscal_periods (
    id TEXT PRIMARY KEY,
    branch_id TEXT NOT NULL REFERENCES branches(id),
    period_name TEXT NOT NULL,
    period_start TEXT NOT NULL,
    period_end TEXT NOT NULL,
    is_closed INTEGER NOT NULL DEFAULT 0,
    closed_at TEXT,
    closed_by TEXT REFERENCES users(id)
);

CREATE TABLE IF NOT EXISTS accounting_entries (
    id TEXT PRIMARY KEY,
    fiscal_period_id TEXT REFERENCES fiscal_periods(id),
    entry_date TEXT NOT NULL,
    account_code TEXT NOT NULL,
    debit_sat INTEGER NOT NULL DEFAULT 0,
    credit_sat INTEGER NOT NULL DEFAULT 0,
    reference_type TEXT,
    reference_id TEXT,
    description TEXT,
    created_by TEXT NOT NULL REFERENCES users(id),
    created_at TEXT NOT NULL
);
