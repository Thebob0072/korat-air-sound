CREATE TABLE auth_rate_limits (
    purpose TEXT NOT NULL,
    bucket_key TEXT NOT NULL,
    failure_count INTEGER NOT NULL DEFAULT 0,
    next_allowed_at INTEGER NOT NULL DEFAULT 0,
    updated_at TEXT NOT NULL,
    PRIMARY KEY (purpose, bucket_key)
);

CREATE TABLE recovery_credentials (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    secret_hash TEXT NOT NULL,
    generation INTEGER NOT NULL CHECK (generation > 0),
    created_at TEXT NOT NULL
);

CREATE TABLE role_migration_map (
    user_id TEXT NOT NULL REFERENCES users(id),
    source_role_id TEXT NOT NULL REFERENCES roles(id),
    target_role_id TEXT NOT NULL REFERENCES roles(id),
    mapped_by TEXT NOT NULL REFERENCES users(id),
    mapped_at TEXT NOT NULL,
    PRIMARY KEY (user_id, source_role_id)
);

ALTER TABLE backup_logs ADD COLUMN created_by TEXT REFERENCES users(id);
ALTER TABLE backup_logs ADD COLUMN manifest_sha256 TEXT;
ALTER TABLE backup_logs ADD COLUMN operation_id TEXT;

INSERT OR IGNORE INTO roles (id, role_code, role_name, description)
VALUES
    ('00000000-0000-4000-8000-000000000016', 'ADMIN', 'ผู้ดูแลระบบ', 'จัดการระบบและข้อมูลทั้งหมด'),
    ('00000000-0000-4000-8000-000000000017', 'EMPLOYEE', 'พนักงาน', 'ปฏิบัติงานตามหน้าที่');

INSERT OR IGNORE INTO permissions (id, permission_code, description)
VALUES
    ('00000000-0000-4000-8000-000000000101', 'dashboard.read', 'ดูภาพรวมกิจการ'),
    ('00000000-0000-4000-8000-000000000102', 'customers.read', 'ดูข้อมูลลูกค้า'),
    ('00000000-0000-4000-8000-000000000103', 'customers.write', 'เพิ่มและแก้ไขข้อมูลลูกค้า'),
    ('00000000-0000-4000-8000-000000000104', 'vehicles.read', 'ดูข้อมูลรถ'),
    ('00000000-0000-4000-8000-000000000105', 'vehicles.write', 'เพิ่มและแก้ไขข้อมูลรถ'),
    ('00000000-0000-4000-8000-000000000106', 'users.read', 'ดูบัญชีผู้ใช้'),
    ('00000000-0000-4000-8000-000000000107', 'users.manage', 'จัดการบัญชีและบทบาทผู้ใช้'),
    ('00000000-0000-4000-8000-000000000108', 'backup.create', 'สร้างและตรวจสอบข้อมูลสำรอง'),
    ('00000000-0000-4000-8000-000000000109', 'backup.restore', 'กู้คืนข้อมูลสำรอง'),
    ('00000000-0000-4000-8000-000000000110', 'audit.read', 'ดูประวัติการตรวจสอบ');

INSERT OR IGNORE INTO role_permissions (role_id, permission_id)
SELECT '00000000-0000-4000-8000-000000000016', id FROM permissions;

INSERT OR IGNORE INTO role_permissions (role_id, permission_id)
SELECT '00000000-0000-4000-8000-000000000011', id
FROM permissions
WHERE permission_code IN (
    'dashboard.read',
    'customers.read',
    'customers.write',
    'vehicles.read',
    'vehicles.write',
    'backup.create'
);

INSERT OR IGNORE INTO role_permissions (role_id, permission_id)
SELECT '00000000-0000-4000-8000-000000000017', id
FROM permissions
WHERE permission_code IN (
    'dashboard.read',
    'customers.read',
    'customers.write',
    'vehicles.read',
    'vehicles.write'
);

PRAGMA user_version = 2;
