use rusqlite::{backup::Backup, Connection, OpenFlags};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::collections::BTreeSet;
use std::fs::{self, File, OpenOptions};
use std::io::{Read, Write};
use std::path::{Component, Path, PathBuf};
use std::time::Duration;

const FORMAT_VERSION: u32 = 1;
const SCHEMA_VERSION: i64 = 3;
const REQUIRED_TABLES: &[&str] = &[
    "schema_migrations",
    "businesses",
    "branches",
    "users",
    "roles",
    "permissions",
    "user_roles",
    "role_permissions",
    "customers",
    "vehicles",
    "orders",
    "order_items",
    "order_status_history",
    "repair_orders",
    "repair_items",
    "repair_status_history",
    "quotations",
    "quotation_items",
    "suppliers",
    "purchase_orders",
    "products",
    "purchase_order_items",
    "stock_movements",
    "tax_rates",
    "invoices",
    "invoice_items",
    "payments",
    "payment_allocations",
    "expenses",
    "document_sequences",
    "attachments",
    "audit_logs",
    "backup_logs",
    "app_settings",
    "auth_rate_limits",
    "recovery_credentials",
    "role_migration_map",
    "tax_adjustment_notes",
    "tax_adjustment_items",
    "supplier_invoices",
    "supplier_invoice_items",
    "inventory_counts",
    "inventory_count_items",
    "document_cancellations",
    "product_categories",
    "service_catalog",
    "stock_receipts",
    "document_replacements",
    "fiscal_periods",
    "accounting_entries",
];

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BackupMetadata {
    pub size_bytes: u64,
    pub checksum_sha256: String,
    pub manifest_sha256: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RestoreMetadata {
    pub operation_id: String,
    pub safety_snapshot: String,
    pub manifest_sha256: String,
}

#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct BackupManifest {
    format_version: u32,
    schema_version: i64,
    created_at: String,
    database_file: String,
    database_size_bytes: u64,
    database_sha256: String,
    attachments: Vec<AttachmentManifestEntry>,
}

#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct AttachmentManifestEntry {
    relative_path: String,
    size_bytes: u64,
    sha256: String,
}

struct ValidatedPackage {
    database_path: PathBuf,
    attachments_path: PathBuf,
    metadata: BackupMetadata,
}

struct TemporaryDirectory(Option<PathBuf>);

impl TemporaryDirectory {
    fn new(parent: &Path, label: &str) -> Result<Self, String> {
        fs::create_dir_all(parent).map_err(|error| error.to_string())?;
        let path = parent.join(format!(".{label}-{}.tmp", uuid::Uuid::new_v4()));
        fs::create_dir(&path).map_err(|error| error.to_string())?;
        Ok(Self(Some(path)))
    }

    fn path(&self) -> &Path {
        self.0
            .as_deref()
            .expect("temporary directory path is present")
    }
}

impl Drop for TemporaryDirectory {
    fn drop(&mut self) {
        if let Some(path) = self.0.take() {
            let _ = fs::remove_dir_all(path);
        }
    }
}

#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct RawSafetyManifest {
    database_exists: bool,
    wal_exists: bool,
    shm_exists: bool,
    attachments_exist: bool,
}

#[derive(Debug, Clone)]
pub struct EmergencyRestoreHandle {
    pub operation_id: String,
    pub safety_snapshot: Option<PathBuf>,
    pub manifest_sha256: String,
    database_path: PathBuf,
    attachments_path: PathBuf,
    sidecar_path: PathBuf,
}

pub fn create_snapshot(source: &Connection, destination: &Path) -> Result<BackupMetadata, String> {
    if destination.exists() {
        return Err("backup destination already exists".to_string());
    }

    let parent = destination
        .parent()
        .filter(|path| !path.as_os_str().is_empty())
        .unwrap_or_else(|| Path::new("."));
    fs::create_dir_all(parent).map_err(|error| error.to_string())?;
    let temporary_directory = TemporaryDirectory::new(parent, "sqlite-snapshot")?;
    let temporary_path = temporary_directory.path().join("database.sqlite");
    let mut snapshot = Connection::open(&temporary_path).map_err(|error| error.to_string())?;
    {
        let backup = Backup::new(source, &mut snapshot).map_err(|error| error.to_string())?;
        backup
            .run_to_completion(64, Duration::from_millis(10), None)
            .map_err(|error| error.to_string())?;
    }
    drop(snapshot);
    validate_backup(&temporary_path)?;
    sync_file(&temporary_path)?;
    fs::rename(&temporary_path, destination).map_err(|error| error.to_string())?;
    checksum_and_size(destination)
}

pub fn create_package(
    source: &Connection,
    database_path: &Path,
    attachments_root: &Path,
    destination: &Path,
) -> Result<BackupMetadata, String> {
    if destination.exists() {
        return Err("backup destination already exists".to_string());
    }
    if destination.starts_with(attachments_root) {
        return Err("backup destination cannot be inside the attachments directory".to_string());
    }

    let parent = destination
        .parent()
        .filter(|path| !path.as_os_str().is_empty())
        .unwrap_or_else(|| Path::new("."));
    fs::create_dir_all(parent).map_err(|error| error.to_string())?;
    let package_stage = TemporaryDirectory::new(parent, "backup-package")?;
    let database_file = package_stage.path().join("database.sqlite");
    create_snapshot(source, &database_file)?;

    let staged_attachments = package_stage.path().join("attachments");
    fs::create_dir_all(&staged_attachments).map_err(|error| error.to_string())?;
    let attachment_paths = attachment_paths(source)?;
    let canonical_root = if attachment_paths.is_empty() {
        None
    } else {
        Some(
            fs::canonicalize(attachments_root)
                .map_err(|error| format!("attachment storage directory is unavailable: {error}"))?,
        )
    };
    let mut attachments = Vec::with_capacity(attachment_paths.len());
    let mut unique_paths = BTreeSet::new();
    for relative_path in attachment_paths {
        let relative = safe_relative_path(&relative_path)?;
        let normalized = relative.to_string_lossy().replace('\\', "/");
        if !unique_paths.insert(normalized.clone()) {
            continue;
        }
        let source_path = attachments_root.join(&relative);
        let source_canonical = fs::canonicalize(&source_path).map_err(|error| {
            format!("referenced attachment is unavailable: {normalized}: {error}")
        })?;
        if !source_canonical.starts_with(canonical_root.as_ref().expect("attachment root exists")) {
            return Err(format!(
                "attachment path is outside the configured storage directory: {normalized}"
            ));
        }
        if !source_canonical.is_file() {
            return Err(format!("referenced attachment is not a file: {normalized}"));
        }
        let target_path = staged_attachments.join(&relative);
        copy_file(&source_canonical, &target_path)?;
        let metadata = checksum_and_size(&target_path)?;
        attachments.push(AttachmentManifestEntry {
            relative_path: normalized,
            size_bytes: metadata.size_bytes,
            sha256: metadata.checksum_sha256,
        });
    }

    let database_metadata = checksum_and_size(&database_file)?;
    let manifest = BackupManifest {
        format_version: FORMAT_VERSION,
        schema_version: SCHEMA_VERSION,
        created_at: chrono::Utc::now().to_rfc3339(),
        database_file: "database.sqlite".to_string(),
        database_size_bytes: database_metadata.size_bytes,
        database_sha256: database_metadata.checksum_sha256,
        attachments,
    };
    write_manifest(package_stage.path(), &manifest)?;
    sync_tree(package_stage.path())?;
    fs::rename(package_stage.path(), destination).map_err(|error| error.to_string())?;
    let _ = database_path;
    validate_package_inner(destination).map(|validated| validated.metadata)
}

pub fn validate_package(package_path: &Path) -> Result<BackupMetadata, String> {
    validate_package_inner(package_path).map(|validated| validated.metadata)
}

pub fn verify_package(package_path: &Path) -> Result<BackupMetadata, String> {
    validate_package(package_path)
}

pub fn restore_from_file(target: &mut Connection, backup_path: &Path) -> Result<(), String> {
    validate_backup(backup_path)?;
    let source = Connection::open_with_flags(backup_path, OpenFlags::SQLITE_OPEN_READ_ONLY)
        .map_err(|error| format!("cannot open backup: {error}"))?;
    {
        let backup = Backup::new(&source, target).map_err(|error| error.to_string())?;
        backup
            .run_to_completion(64, Duration::from_millis(10), None)
            .map_err(|error| error.to_string())?;
    }

    target
        .pragma_update(None, "foreign_keys", "ON")
        .map_err(|error| error.to_string())?;
    target
        .pragma_update(None, "journal_mode", "WAL")
        .map_err(|error| error.to_string())?;
    validate_connection(target)
}

pub fn restore_package(
    target: &mut Connection,
    database_path: &Path,
    attachments_root: &Path,
    package_path: &Path,
    actor_id: &str,
) -> Result<RestoreMetadata, String> {
    let validated = validate_package_inner(package_path)?;
    let safety_parent = database_path
        .parent()
        .ok_or_else(|| "database path has no parent directory".to_string())?
        .join("restore-safety");
    fs::create_dir_all(&safety_parent).map_err(|error| error.to_string())?;
    let operation_id = uuid::Uuid::new_v4().to_string();
    let safety_path = safety_parent.join(format!("normal-{operation_id}.kasbackup"));
    create_package(target, database_path, attachments_root, &safety_path)?;

    let stage = TemporaryDirectory::new(
        database_path
            .parent()
            .ok_or_else(|| "database path has no parent directory".to_string())?,
        "normal-restore",
    )?;
    let staged_database = stage.path().join("database.sqlite");
    let staged_attachments = stage.path().join("attachments");
    copy_file(&validated.database_path, &staged_database)?;
    copy_directory_contents(&validated.attachments_path, &staged_attachments)?;

    let previous_attachments = stage.path().join("previous-attachments");
    let had_attachments = attachments_root.exists();
    if had_attachments {
        fs::rename(attachments_root, &previous_attachments).map_err(|error| error.to_string())?;
    }
    if let Err(error) = fs::rename(&staged_attachments, attachments_root) {
        restore_previous_attachments(attachments_root, &previous_attachments, had_attachments)?;
        return Err(format!("could not install restored attachments: {error}"));
    }

    if let Err(restore_error) = restore_from_file(target, &staged_database) {
        let database_rollback = restore_from_file(target, &safety_path.join("database.sqlite"));
        let attachments_rollback =
            restore_previous_attachments(attachments_root, &previous_attachments, had_attachments);
        return Err(format_rollback_error(
            "restore failed",
            restore_error,
            database_rollback,
            attachments_rollback,
            &safety_path,
        ));
    }

    if let Err(audit_error) = write_restore_audit(
        target,
        package_path,
        actor_id,
        &operation_id,
        &validated.metadata,
    ) {
        let database_rollback = restore_from_file(target, &safety_path.join("database.sqlite"));
        let attachments_rollback =
            restore_previous_attachments(attachments_root, &previous_attachments, had_attachments);
        return Err(format_rollback_error(
            "restore audit failed",
            audit_error,
            database_rollback,
            attachments_rollback,
            &safety_path,
        ));
    }

    Ok(RestoreMetadata {
        operation_id,
        safety_snapshot: safety_path.to_string_lossy().into_owned(),
        manifest_sha256: validated.metadata.manifest_sha256,
    })
}

fn write_restore_audit(
    connection: &mut Connection,
    package_path: &Path,
    actor_id: &str,
    operation_id: &str,
    metadata: &BackupMetadata,
) -> Result<(), String> {
    let transaction = connection
        .transaction()
        .map_err(|error| error.to_string())?;
    let actor_exists: bool = transaction
        .query_row(
            "SELECT EXISTS(SELECT 1 FROM users WHERE id = ?1)",
            [actor_id],
            |row| row.get(0),
        )
        .map_err(|error| error.to_string())?;
    let actor_for_log = actor_exists.then_some(actor_id);
    let reason = if actor_exists {
        "Admin-authorized restore".to_string()
    } else {
        format!("Admin-authorized restore; actor absent from restored snapshot: {actor_id}")
    };
    let now = chrono::Utc::now().to_rfc3339();
    transaction
        .execute(
            "INSERT INTO backup_logs
             (id, destination, backup_path, backup_size, checksum_sha256, status,
              created_at, created_by, manifest_sha256, operation_id)
             VALUES (?1, ?2, ?2, ?3, ?4, 'restored', ?5, ?6, ?7, ?8)",
            rusqlite::params![
                uuid::Uuid::new_v4().to_string(),
                package_path.to_string_lossy(),
                metadata.size_bytes as i64,
                metadata.checksum_sha256,
                now,
                actor_for_log,
                metadata.manifest_sha256,
                operation_id
            ],
        )
        .map_err(|error| error.to_string())?;
    crate::auth::audit(
        &transaction,
        actor_for_log,
        "backup_restored",
        "backup",
        Some(operation_id),
        None,
        Some(&serde_json::json!({ "manifestSha256": metadata.manifest_sha256 }).to_string()),
        Some(&reason),
    )?;
    transaction.commit().map_err(|error| error.to_string())
}

pub fn emergency_restore_files(
    database_path: &Path,
    attachments_root: &Path,
    package_path: &Path,
    sidecar_path: &Path,
    operator: &str,
) -> Result<EmergencyRestoreHandle, String> {
    let operation_id = uuid::Uuid::new_v4().to_string();
    append_sidecar(
        sidecar_path,
        &serde_json::json!({
            "operationId": operation_id,
            "event": "emergency_restore_started",
            "timestamp": chrono::Utc::now().to_rfc3339(),
            "operator": operator,
            "backupPath": package_path.to_string_lossy()
        }),
    )?;

    match emergency_restore_files_inner(
        database_path,
        attachments_root,
        package_path,
        sidecar_path,
        operation_id.clone(),
    ) {
        Ok(handle) => Ok(handle),
        Err(error) => {
            let audit_result = append_sidecar(
                sidecar_path,
                &serde_json::json!({
                    "operationId": operation_id,
                    "event": "emergency_restore_failed",
                    "timestamp": chrono::Utc::now().to_rfc3339(),
                    "reason": error
                }),
            );
            match audit_result {
                Ok(()) => Err(error),
                Err(audit_error) => Err(format!(
                    "{error}; could not append failure audit: {audit_error}"
                )),
            }
        }
    }
}

fn emergency_restore_files_inner(
    database_path: &Path,
    attachments_root: &Path,
    package_path: &Path,
    sidecar_path: &Path,
    operation_id: String,
) -> Result<EmergencyRestoreHandle, String> {
    let validated = validate_package_inner(package_path)?;

    let parent = database_path
        .parent()
        .ok_or_else(|| "database path has no parent directory".to_string())?;
    let safety_parent = parent.join("restore-safety");
    fs::create_dir_all(&safety_parent).map_err(|error| error.to_string())?;
    let safety_snapshot = create_raw_safety_snapshot(
        database_path,
        attachments_root,
        &safety_parent.join(format!("emergency-{operation_id}")),
    )?;
    append_sidecar(
        sidecar_path,
        &serde_json::json!({
            "operationId": operation_id,
            "event": "emergency_safety_snapshot_created",
            "timestamp": chrono::Utc::now().to_rfc3339(),
            "safetySnapshot": safety_snapshot.as_ref().map(|path| path.to_string_lossy())
        }),
    )?;

    let stage = TemporaryDirectory::new(parent, "emergency-restore")?;
    let staged_database = stage.path().join("database.sqlite");
    let staged_attachments = stage.path().join("attachments");
    copy_file(&validated.database_path, &staged_database)?;
    copy_directory_contents(&validated.attachments_path, &staged_attachments)?;

    let previous_database = stage.path().join("previous-database.sqlite");
    let previous_wal = stage.path().join("previous-database.sqlite-wal");
    let previous_shm = stage.path().join("previous-database.sqlite-shm");
    let had_database = database_path.exists();
    let had_wal = sidecar(database_path, "-wal").exists();
    let had_shm = sidecar(database_path, "-shm").exists();
    if had_database {
        if let Err(error) = fs::rename(database_path, &previous_database) {
            return Err(format!("could not stage the existing database: {error}"));
        }
    }
    if had_wal {
        if let Err(error) = fs::rename(sidecar(database_path, "-wal"), &previous_wal) {
            restore_renamed_file(&previous_database, database_path, had_database);
            return Err(format!("could not stage the existing SQLite WAL: {error}"));
        }
    }
    if had_shm {
        if let Err(error) = fs::rename(sidecar(database_path, "-shm"), &previous_shm) {
            restore_renamed_file(&previous_wal, &sidecar(database_path, "-wal"), had_wal);
            restore_renamed_file(&previous_database, database_path, had_database);
            return Err(format!(
                "could not stage the existing SQLite SHM file: {error}"
            ));
        }
    }

    let previous_attachments = stage.path().join("previous-attachments");
    let had_attachments = attachments_root.exists();
    if had_attachments {
        if let Err(error) = fs::rename(attachments_root, &previous_attachments) {
            restore_renamed_file(&previous_shm, &sidecar(database_path, "-shm"), had_shm);
            restore_renamed_file(&previous_wal, &sidecar(database_path, "-wal"), had_wal);
            restore_renamed_file(&previous_database, database_path, had_database);
            return Err(format!("could not stage existing attachments: {error}"));
        }
    }
    fs::create_dir_all(parent).map_err(|error| error.to_string())?;
    if let Err(error) = fs::rename(&staged_attachments, attachments_root) {
        restore_renamed_directory(&previous_attachments, attachments_root, had_attachments);
        restore_renamed_file(&previous_shm, &sidecar(database_path, "-shm"), had_shm);
        restore_renamed_file(&previous_wal, &sidecar(database_path, "-wal"), had_wal);
        restore_renamed_file(&previous_database, database_path, had_database);
        return Err(format!("could not install emergency attachments: {error}"));
    }
    if let Err(error) = fs::rename(&staged_database, database_path) {
        let _ = fs::remove_dir_all(attachments_root);
        restore_renamed_directory(&previous_attachments, attachments_root, had_attachments);
        restore_renamed_file(&previous_shm, &sidecar(database_path, "-shm"), had_shm);
        restore_renamed_file(&previous_wal, &sidecar(database_path, "-wal"), had_wal);
        restore_renamed_file(&previous_database, database_path, had_database);
        return Err(format!("could not install emergency database: {error}"));
    }

    let handle = EmergencyRestoreHandle {
        operation_id,
        safety_snapshot,
        database_path: database_path.to_path_buf(),
        attachments_path: attachments_root.to_path_buf(),
        sidecar_path: sidecar_path.to_path_buf(),
        manifest_sha256: validated.metadata.manifest_sha256,
    };
    if let Err(error) = append_sidecar(
        sidecar_path,
        &serde_json::json!({
            "operationId": handle.operation_id,
            "event": "emergency_restore_files_installed",
            "timestamp": chrono::Utc::now().to_rfc3339(),
            "manifestSha256": handle.manifest_sha256
        }),
    ) {
        let rollback = rollback_emergency_restore(&handle);
        return Err(format!(
            "could not audit staged restore: {error}; rollback: {rollback:?}"
        ));
    }
    Ok(handle)
}

pub fn finish_emergency_restore(
    handle: &EmergencyRestoreHandle,
    operator: &str,
) -> Result<(), String> {
    append_sidecar(
        &handle.sidecar_path,
        &serde_json::json!({
            "operationId": handle.operation_id,
            "event": "emergency_restore_completed",
            "timestamp": chrono::Utc::now().to_rfc3339(),
            "operator": operator,
            "manifestSha256": handle.manifest_sha256,
            "safetySnapshot": handle.safety_snapshot.as_ref().map(|path| path.to_string_lossy())
        }),
    )
}

pub fn rollback_emergency_restore(handle: &EmergencyRestoreHandle) -> Result<(), String> {
    let Some(safety_snapshot) = handle.safety_snapshot.as_deref() else {
        if handle.database_path.exists() {
            fs::remove_file(&handle.database_path).map_err(|error| error.to_string())?;
        }
        for suffix in ["-wal", "-shm"] {
            let path = sidecar(&handle.database_path, suffix);
            if path.exists() {
                fs::remove_file(path).map_err(|error| error.to_string())?;
            }
        }
        if handle.attachments_path.exists() {
            fs::remove_dir_all(&handle.attachments_path).map_err(|error| error.to_string())?;
        }
        append_sidecar(
            &handle.sidecar_path,
            &serde_json::json!({
                "operationId": handle.operation_id,
                "event": "emergency_restore_rolled_back",
                "timestamp": chrono::Utc::now().to_rfc3339(),
                "reason": "no prior database or attachments existed"
            }),
        )?;
        return Ok(());
    };

    let manifest: RawSafetyManifest = serde_json::from_slice(
        &fs::read(safety_snapshot.join("safety-manifest.json"))
            .map_err(|error| error.to_string())?,
    )
    .map_err(|error| error.to_string())?;
    remove_database_files(&handle.database_path)?;
    if manifest.database_exists {
        copy_file(
            &safety_snapshot.join("original-database.sqlite"),
            &handle.database_path,
        )?;
    }
    if manifest.wal_exists {
        copy_file(
            &safety_snapshot.join("original-database.sqlite-wal"),
            &sidecar(&handle.database_path, "-wal"),
        )?;
    }
    if manifest.shm_exists {
        copy_file(
            &safety_snapshot.join("original-database.sqlite-shm"),
            &sidecar(&handle.database_path, "-shm"),
        )?;
    }
    if handle.attachments_path.exists() {
        fs::remove_dir_all(&handle.attachments_path).map_err(|error| error.to_string())?;
    }
    if manifest.attachments_exist {
        copy_directory_contents(
            &safety_snapshot.join("attachments"),
            &handle.attachments_path,
        )?;
    }
    append_sidecar(
        &handle.sidecar_path,
        &serde_json::json!({
            "operationId": handle.operation_id,
            "event": "emergency_restore_rolled_back",
            "timestamp": chrono::Utc::now().to_rfc3339(),
            "safetySnapshot": safety_snapshot.to_string_lossy()
        }),
    )
}

pub fn checksum_and_size(path: &Path) -> Result<BackupMetadata, String> {
    let mut file = File::open(path).map_err(|error| error.to_string())?;
    let mut digest = Sha256::new();
    let mut size_bytes = 0u64;
    let mut buffer = [0u8; 64 * 1024];

    loop {
        let bytes_read = file.read(&mut buffer).map_err(|error| error.to_string())?;
        if bytes_read == 0 {
            break;
        }
        digest.update(&buffer[..bytes_read]);
        size_bytes += bytes_read as u64;
    }
    let checksum_sha256 = format!("{:x}", digest.finalize());
    Ok(BackupMetadata {
        size_bytes,
        checksum_sha256: checksum_sha256.clone(),
        manifest_sha256: checksum_sha256,
    })
}

pub fn validate_backup(path: &Path) -> Result<(), String> {
    let connection = Connection::open_with_flags(path, OpenFlags::SQLITE_OPEN_READ_ONLY)
        .map_err(|error| format!("cannot open backup database: {error}"))?;
    validate_connection(&connection)
}

fn validate_package_inner(package_path: &Path) -> Result<ValidatedPackage, String> {
    let metadata = fs::symlink_metadata(package_path)
        .map_err(|error| format!("backup package is unavailable: {error}"))?;
    if metadata.file_type().is_symlink() || !metadata.is_dir() {
        return Err("backup package must be a directory".to_string());
    }
    let package_root = fs::canonicalize(package_path).map_err(|error| error.to_string())?;
    let manifest_path = package_root.join("manifest.json");
    let manifest_checksum_path = package_root.join("manifest.sha256");
    reject_symlink(&manifest_path)?;
    reject_symlink(&manifest_checksum_path)?;
    let manifest_bytes = fs::read(&manifest_path).map_err(|error| error.to_string())?;
    let manifest_sha256 = sha256_bytes(&manifest_bytes);
    let expected_manifest_sha256 = fs::read_to_string(&manifest_checksum_path)
        .map_err(|error| error.to_string())?
        .trim()
        .to_ascii_lowercase();
    if manifest_sha256 != expected_manifest_sha256 {
        return Err("backup manifest checksum does not match".to_string());
    }
    let manifest: BackupManifest = serde_json::from_slice(&manifest_bytes)
        .map_err(|error| format!("invalid backup manifest: {error}"))?;
    if manifest.format_version != FORMAT_VERSION {
        return Err(format!(
            "unsupported backup format version: {}",
            manifest.format_version
        ));
    }
    if manifest.schema_version != SCHEMA_VERSION {
        return Err(format!(
            "unsupported database schema version: {}",
            manifest.schema_version
        ));
    }
    if manifest.database_file != "database.sqlite" {
        return Err("backup manifest references an unexpected database file".to_string());
    }

    let database_path = package_root.join("database.sqlite");
    reject_symlink(&database_path)?;
    let database_metadata = checksum_and_size(&database_path)?;
    if database_metadata.size_bytes != manifest.database_size_bytes
        || database_metadata.checksum_sha256 != manifest.database_sha256
    {
        return Err("backup database checksum or size does not match".to_string());
    }
    validate_backup(&database_path)?;

    let attachments_path = package_root.join("attachments");
    if attachments_path.exists() {
        reject_symlink(&attachments_path)?;
        if !attachments_path.is_dir() {
            return Err("backup attachments entry must be a directory".to_string());
        }
    }
    let mut manifest_paths = BTreeSet::new();
    for entry in &manifest.attachments {
        let relative = safe_relative_path(&entry.relative_path)?;
        let normalized = relative.to_string_lossy().replace('\\', "/");
        if normalized != entry.relative_path || !manifest_paths.insert(normalized.clone()) {
            return Err(format!(
                "invalid or duplicate attachment path: {}",
                entry.relative_path
            ));
        }
        let path = attachments_path.join(relative);
        reject_symlink(&path)?;
        let file_metadata = checksum_and_size(&path)
            .map_err(|error| format!("attachment validation failed: {normalized}: {error}"))?;
        if file_metadata.size_bytes != entry.size_bytes
            || file_metadata.checksum_sha256 != entry.sha256
        {
            return Err(format!(
                "attachment checksum or size does not match: {normalized}"
            ));
        }
    }
    let actual_paths = if attachments_path.exists() {
        collect_relative_files(&attachments_path)?
    } else {
        BTreeSet::new()
    };
    if actual_paths != manifest_paths {
        return Err("backup package attachments do not match the manifest".to_string());
    }

    let connection = Connection::open_with_flags(&database_path, OpenFlags::SQLITE_OPEN_READ_ONLY)
        .map_err(|error| error.to_string())?;
    let database_attachment_paths: BTreeSet<String> = attachment_paths(&connection)?
        .into_iter()
        .map(|path| {
            safe_relative_path(&path).map(|value| value.to_string_lossy().replace('\\', "/"))
        })
        .collect::<Result<_, _>>()?;
    if database_attachment_paths != manifest_paths {
        return Err("database attachment references do not match the backup manifest".to_string());
    }

    let total_size = package_size(&package_root)?;
    Ok(ValidatedPackage {
        database_path,
        attachments_path,
        metadata: BackupMetadata {
            size_bytes: total_size,
            checksum_sha256: manifest_sha256.clone(),
            manifest_sha256,
        },
    })
}

fn validate_connection(connection: &Connection) -> Result<(), String> {
    let integrity: String = connection
        .query_row("PRAGMA integrity_check", [], |row| row.get(0))
        .map_err(|error| format!("SQLite integrity check failed: {error}"))?;
    if integrity != "ok" {
        return Err(format!("SQLite integrity check returned: {integrity}"));
    }
    let schema_version: i64 = connection
        .query_row("PRAGMA user_version", [], |row| row.get(0))
        .map_err(|error| error.to_string())?;
    if schema_version != SCHEMA_VERSION {
        return Err(format!(
            "unsupported SQLite schema version: {schema_version}"
        ));
    }

    for table in REQUIRED_TABLES {
        let exists: bool = connection
            .query_row(
                "SELECT EXISTS(SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?1)",
                [table],
                |row| row.get(0),
            )
            .map_err(|error| error.to_string())?;
        if !exists {
            return Err(format!("database is missing required ERP table: {table}"));
        }
    }
    let mut foreign_key_statement = connection
        .prepare("PRAGMA foreign_key_check")
        .map_err(|error| format!("SQLite foreign-key check failed: {error}"))?;
    let mut foreign_key_rows = foreign_key_statement
        .query([])
        .map_err(|error| format!("SQLite foreign-key check failed: {error}"))?;
    let foreign_key_violation = foreign_key_rows
        .next()
        .map_err(|error| format!("SQLite foreign-key check failed: {error}"))?
        .is_some();
    if foreign_key_violation {
        return Err("SQLite foreign-key check found a violation".to_string());
    }
    let migration_version: i64 = connection
        .query_row(
            "SELECT COALESCE(MAX(version), 0) FROM schema_migrations",
            [],
            |row| row.get(0),
        )
        .map_err(|error| error.to_string())?;
    if migration_version != SCHEMA_VERSION {
        return Err(format!(
            "database migration version mismatch: expected {SCHEMA_VERSION}, got {migration_version}"
        ));
    }
    Ok(())
}

fn attachment_paths(connection: &Connection) -> Result<Vec<String>, String> {
    let mut statement = connection
        .prepare("SELECT relative_path FROM attachments ORDER BY relative_path")
        .map_err(|error| error.to_string())?;
    let rows = statement
        .query_map([], |row| row.get::<_, String>(0))
        .map_err(|error| error.to_string())?;
    rows.collect::<Result<Vec<_>, _>>()
        .map_err(|error| error.to_string())
}

fn safe_relative_path(value: &str) -> Result<PathBuf, String> {
    let path = Path::new(value);
    if value.trim().is_empty()
        || path.is_absolute()
        || path
            .components()
            .any(|component| !matches!(component, Component::Normal(_)))
    {
        return Err(format!("unsafe attachment path: {value}"));
    }
    Ok(path.to_path_buf())
}

fn write_manifest(package_path: &Path, manifest: &BackupManifest) -> Result<String, String> {
    let bytes = serde_json::to_vec_pretty(manifest).map_err(|error| error.to_string())?;
    let checksum = sha256_bytes(&bytes);
    let manifest_path = package_path.join("manifest.json");
    let checksum_path = package_path.join("manifest.sha256");
    fs::write(&manifest_path, bytes).map_err(|error| error.to_string())?;
    fs::write(&checksum_path, format!("{checksum}\n")).map_err(|error| error.to_string())?;
    sync_file(&manifest_path)?;
    sync_file(&checksum_path)?;
    Ok(checksum)
}

fn sha256_bytes(bytes: &[u8]) -> String {
    format!("{:x}", Sha256::digest(bytes))
}

fn reject_symlink(path: &Path) -> Result<(), String> {
    if fs::symlink_metadata(path)
        .map(|metadata| metadata.file_type().is_symlink())
        .unwrap_or(false)
    {
        return Err(format!(
            "symbolic links are not allowed in backup packages: {}",
            path.display()
        ));
    }
    Ok(())
}

fn collect_relative_files(root: &Path) -> Result<BTreeSet<String>, String> {
    let mut files = BTreeSet::new();
    if !root.exists() {
        return Ok(files);
    }
    collect_relative_files_inner(root, root, &mut files)?;
    Ok(files)
}

fn collect_relative_files_inner(
    root: &Path,
    directory: &Path,
    files: &mut BTreeSet<String>,
) -> Result<(), String> {
    for entry in fs::read_dir(directory).map_err(|error| error.to_string())? {
        let entry = entry.map_err(|error| error.to_string())?;
        let path = entry.path();
        let metadata = fs::symlink_metadata(&path).map_err(|error| error.to_string())?;
        if metadata.file_type().is_symlink() {
            return Err(format!(
                "symbolic links are not allowed in backup packages: {}",
                path.display()
            ));
        }
        if metadata.is_dir() {
            collect_relative_files_inner(root, &path, files)?;
        } else if metadata.is_file() {
            let relative = path
                .strip_prefix(root)
                .map_err(|error| error.to_string())?
                .to_string_lossy()
                .replace('\\', "/");
            files.insert(relative);
        }
    }
    Ok(())
}

fn package_size(root: &Path) -> Result<u64, String> {
    collect_files(root)?.iter().try_fold(0u64, |total, path| {
        let size = fs::metadata(path).map_err(|error| error.to_string())?.len();
        total
            .checked_add(size)
            .ok_or_else(|| "backup package size overflow".to_string())
    })
}

fn collect_files(root: &Path) -> Result<Vec<PathBuf>, String> {
    let mut files = Vec::new();
    collect_files_inner(root, &mut files)?;
    Ok(files)
}

fn collect_files_inner(directory: &Path, files: &mut Vec<PathBuf>) -> Result<(), String> {
    for entry in fs::read_dir(directory).map_err(|error| error.to_string())? {
        let path = entry.map_err(|error| error.to_string())?.path();
        let metadata = fs::symlink_metadata(&path).map_err(|error| error.to_string())?;
        if metadata.file_type().is_symlink() {
            return Err(format!(
                "symbolic links are not allowed: {}",
                path.display()
            ));
        }
        if metadata.is_dir() {
            collect_files_inner(&path, files)?;
        } else if metadata.is_file() {
            files.push(path);
        }
    }
    Ok(())
}

fn copy_file(source: &Path, destination: &Path) -> Result<(), String> {
    let parent = destination
        .parent()
        .ok_or_else(|| "file destination has no parent directory".to_string())?;
    fs::create_dir_all(parent).map_err(|error| error.to_string())?;
    fs::copy(source, destination).map_err(|error| error.to_string())?;
    sync_file(destination)
}

fn copy_directory_contents(source: &Path, destination: &Path) -> Result<(), String> {
    fs::create_dir_all(destination).map_err(|error| error.to_string())?;
    if !source.exists() {
        return Ok(());
    }
    for entry in fs::read_dir(source).map_err(|error| error.to_string())? {
        let entry = entry.map_err(|error| error.to_string())?;
        let source_path = entry.path();
        let target_path = destination.join(entry.file_name());
        let metadata = fs::symlink_metadata(&source_path).map_err(|error| error.to_string())?;
        if metadata.file_type().is_symlink() {
            return Err(format!(
                "symbolic links are not allowed: {}",
                source_path.display()
            ));
        }
        if metadata.is_dir() {
            copy_directory_contents(&source_path, &target_path)?;
        } else if metadata.is_file() {
            copy_file(&source_path, &target_path)?;
        }
    }
    Ok(())
}

fn sync_file(path: &Path) -> Result<(), String> {
    OpenOptions::new()
        .read(true)
        .write(true)
        .open(path)
        .and_then(|file| file.sync_all())
        .map_err(|error| error.to_string())
}

fn sync_tree(root: &Path) -> Result<(), String> {
    for path in collect_files(root)? {
        sync_file(&path)?;
    }
    Ok(())
}

fn restore_previous_attachments(
    attachments_root: &Path,
    previous_attachments: &Path,
    had_attachments: bool,
) -> Result<(), String> {
    if attachments_root.exists() {
        fs::remove_dir_all(attachments_root).map_err(|error| error.to_string())?;
    }
    if had_attachments {
        fs::rename(previous_attachments, attachments_root).map_err(|error| error.to_string())?;
    }
    Ok(())
}

fn format_rollback_error(
    stage: &str,
    restore_error: String,
    database_rollback: Result<(), String>,
    attachments_rollback: Result<(), String>,
    safety_path: &Path,
) -> String {
    let mut message = format!(
        "{stage}: {restore_error}; safety snapshot retained at {}",
        safety_path.display()
    );
    if let Err(error) = database_rollback {
        message.push_str(&format!("; database rollback failed: {error}"));
    }
    if let Err(error) = attachments_rollback {
        message.push_str(&format!("; attachments rollback failed: {error}"));
    }
    message
}

fn create_raw_safety_snapshot(
    database_path: &Path,
    attachments_root: &Path,
    destination: &Path,
) -> Result<Option<PathBuf>, String> {
    let has_database = database_path.exists();
    let has_wal = sidecar(database_path, "-wal").exists();
    let has_shm = sidecar(database_path, "-shm").exists();
    let has_attachments = attachments_root.exists();
    if !has_database && !has_wal && !has_shm && !has_attachments {
        return Ok(None);
    }
    fs::create_dir_all(destination).map_err(|error| error.to_string())?;
    if has_database {
        copy_file(database_path, &destination.join("original-database.sqlite"))?;
    }
    if has_wal {
        copy_file(
            &sidecar(database_path, "-wal"),
            &destination.join("original-database.sqlite-wal"),
        )?;
    }
    if has_shm {
        copy_file(
            &sidecar(database_path, "-shm"),
            &destination.join("original-database.sqlite-shm"),
        )?;
    }
    if has_attachments {
        copy_directory_contents(attachments_root, &destination.join("attachments"))?;
    }
    let manifest = RawSafetyManifest {
        database_exists: has_database,
        wal_exists: has_wal,
        shm_exists: has_shm,
        attachments_exist: has_attachments,
    };
    let manifest_path = destination.join("safety-manifest.json");
    fs::write(
        &manifest_path,
        serde_json::to_vec_pretty(&manifest).map_err(|error| error.to_string())?,
    )
    .map_err(|error| error.to_string())?;
    sync_tree(destination)?;
    sync_file(&manifest_path)?;
    Ok(Some(destination.to_path_buf()))
}

fn append_sidecar(path: &Path, event: &serde_json::Value) -> Result<(), String> {
    let parent = path
        .parent()
        .ok_or_else(|| "audit sidecar path has no parent directory".to_string())?;
    fs::create_dir_all(parent).map_err(|error| error.to_string())?;
    let mut file = OpenOptions::new()
        .create(true)
        .append(true)
        .open(path)
        .map_err(|error| format!("cannot write emergency audit sidecar: {error}"))?;
    serde_json::to_writer(&mut file, event).map_err(|error| error.to_string())?;
    file.write_all(b"\n").map_err(|error| error.to_string())?;
    file.sync_all().map_err(|error| error.to_string())
}

fn restore_renamed_file(source: &Path, destination: &Path, existed: bool) {
    if existed {
        let _ = fs::rename(source, destination);
    }
}

fn restore_renamed_directory(source: &Path, destination: &Path, existed: bool) {
    if existed {
        let _ = fs::rename(source, destination);
    }
}

fn remove_database_files(database_path: &Path) -> Result<(), String> {
    for path in [
        database_path.to_path_buf(),
        sidecar(database_path, "-wal"),
        sidecar(database_path, "-shm"),
    ] {
        if path.exists() {
            fs::remove_file(path).map_err(|error| error.to_string())?;
        }
    }
    Ok(())
}

fn sidecar(database_path: &Path, suffix: &str) -> PathBuf {
    PathBuf::from(format!("{}{suffix}", database_path.display()))
}

#[cfg(test)]
mod tests {
    use super::{
        create_package, create_snapshot, emergency_restore_files, finish_emergency_restore,
        restore_from_file, restore_package, rollback_emergency_restore, validate_backup,
        validate_package, verify_package,
    };
    use crate::database::{open_and_migrate, test_support::IsolatedTestDatabase};
    use rusqlite::{Connection, OpenFlags};
    use sha2::{Digest, Sha256};
    use std::fs;
    use std::path::{Path, PathBuf};

    struct TestDirectory(IsolatedTestDatabase);

    impl TestDirectory {
        fn new(label: &str) -> Self {
            Self(IsolatedTestDatabase::new(label).unwrap())
        }

        fn file(&self, name: &str) -> PathBuf {
            self.0.directory().join(name)
        }
    }

    fn create_database(path: &Path, business_name: &str) -> Connection {
        let conn = open_and_migrate(path).unwrap();
        conn.execute(
            "UPDATE businesses SET legal_name = ?1, trade_name = ?1",
            [business_name],
        )
        .unwrap();
        conn
    }

    fn add_attachment(connection: &Connection, root: &Path, name: &str, content: &[u8]) {
        let path = root.join(name);
        fs::create_dir_all(path.parent().unwrap()).unwrap();
        fs::write(&path, content).unwrap();
        connection
            .execute(
                "INSERT INTO attachments
                 (id, entity_type, entity_id, file_name, relative_path, file_size, sha256, created_at)
                 VALUES (?1, 'customer', 'customer-1', ?2, ?2, ?3, ?4, '2026-01-01')",
                rusqlite::params![
                    uuid::Uuid::new_v4().to_string(),
                    name,
                    content.len() as i64,
                    format!("{:x}", sha2::Sha256::digest(content))
                ],
            )
            .unwrap();
    }

    #[test]
    fn snapshot_includes_committed_data_still_in_wal() {
        let directory = TestDirectory::new("source-wal");
        let source_path = directory.file("source.db");
        let backup_path = directory.file("snapshot.db");
        let source = create_database(&source_path, "Latest committed value");

        let metadata = create_snapshot(&source, &backup_path).unwrap();

        assert!(metadata.size_bytes > 0);
        assert_eq!(metadata.checksum_sha256.len(), 64);
        let backup = Connection::open(&backup_path).unwrap();
        let name: String = backup
            .query_row("SELECT legal_name FROM businesses LIMIT 1", [], |row| {
                row.get(0)
            })
            .unwrap();
        assert_eq!(name, "Latest committed value");
    }

    #[test]
    fn package_includes_and_verifies_attachments_and_manifest() {
        let directory = TestDirectory::new("manifest");
        let db_path = directory.file("source.db");
        let attachment_root = directory.file("attachments-live");
        let package_path = directory.file("external-backup.kasbackup");
        fs::create_dir_all(&attachment_root).unwrap();
        let source = create_database(&db_path, "Backup business");
        add_attachment(
            &source,
            &attachment_root,
            "customers/customer-1/photo.jpg",
            b"workshop image",
        );

        let metadata = create_package(&source, &db_path, &attachment_root, &package_path).unwrap();

        assert_eq!(metadata.manifest_sha256.len(), 64);
        assert_eq!(metadata.checksum_sha256, metadata.manifest_sha256);
        assert_eq!(
            fs::read(package_path.join("attachments/customers/customer-1/photo.jpg")).unwrap(),
            b"workshop image"
        );
        validate_package(&package_path).unwrap();
        verify_package(&package_path).unwrap();
    }

    #[test]
    fn manifest_checksum_mismatch_is_rejected() {
        let directory = TestDirectory::new("manifest-checksum");
        let db_path = directory.file("source.db");
        let attachment_root = directory.file("attachments-live");
        let package_path = directory.file("backup.kasbackup");
        fs::create_dir_all(&attachment_root).unwrap();
        let source = create_database(&db_path, "Backup business");
        create_package(&source, &db_path, &attachment_root, &package_path).unwrap();
        fs::write(package_path.join("manifest.json"), b"{}").unwrap();

        let error = validate_package(&package_path).unwrap_err();

        assert!(error.contains("backup manifest checksum does not match"));
    }

    #[test]
    fn unsupported_manifest_schema_version_is_rejected() {
        let directory = TestDirectory::new("manifest-schema-version");
        let db_path = directory.file("source.db");
        let attachment_root = directory.file("attachments-live");
        let package_path = directory.file("backup.kasbackup");
        fs::create_dir_all(&attachment_root).unwrap();
        let source = create_database(&db_path, "Backup business");
        create_package(&source, &db_path, &attachment_root, &package_path).unwrap();

        let manifest_path = package_path.join("manifest.json");
        let mut manifest: serde_json::Value =
            serde_json::from_slice(&fs::read(&manifest_path).unwrap()).unwrap();
        manifest["schemaVersion"] = serde_json::json!(999);
        let manifest_bytes = serde_json::to_vec_pretty(&manifest).unwrap();
        fs::write(&manifest_path, &manifest_bytes).unwrap();
        fs::write(
            package_path.join("manifest.sha256"),
            format!("{:x}\n", Sha256::digest(&manifest_bytes)),
        )
        .unwrap();

        let error = validate_package(&package_path).unwrap_err();

        assert!(error.contains("unsupported database schema version: 999"));
    }

    #[test]
    fn database_checksum_mismatch_is_rejected() {
        let directory = TestDirectory::new("database-checksum");
        let db_path = directory.file("source.db");
        let attachment_root = directory.file("attachments-live");
        let package_path = directory.file("backup.kasbackup");
        fs::create_dir_all(&attachment_root).unwrap();
        let source = create_database(&db_path, "Backup business");
        create_package(&source, &db_path, &attachment_root, &package_path).unwrap();

        let database_path = package_path.join("database.sqlite");
        let mut database_bytes = fs::read(&database_path).unwrap();
        database_bytes.push(0);
        fs::write(&database_path, database_bytes).unwrap();

        let error = validate_package(&package_path).unwrap_err();

        assert!(error.contains("backup database checksum or size does not match"));
    }

    #[test]
    fn backup_with_foreign_key_violation_is_rejected() {
        let directory = TestDirectory::new("foreign-key-check");
        let database_path = directory.file("invalid-fk.db");
        let connection = create_database(&database_path, "Invalid foreign key");
        connection
            .execute_batch(
                "PRAGMA foreign_keys = OFF;
                 CREATE TABLE backup_fk_parent (id TEXT PRIMARY KEY);
                 CREATE TABLE backup_fk_child (
                    id TEXT PRIMARY KEY,
                    parent_id TEXT REFERENCES backup_fk_parent(id)
                 );
                 INSERT INTO backup_fk_child (id, parent_id) VALUES ('child', 'missing-parent');",
            )
            .unwrap();

        let error = validate_backup(&database_path).unwrap_err();

        assert!(error.contains("SQLite foreign-key check found a violation"));
    }

    #[test]
    fn backup_fails_when_a_referenced_attachment_is_missing() {
        let directory = TestDirectory::new("missing-attachment");
        let db_path = directory.file("source.db");
        let attachment_root = directory.file("attachments-live");
        let package_path = directory.file("backup.kasbackup");
        fs::create_dir_all(&attachment_root).unwrap();
        let source = create_database(&db_path, "Backup business");
        source
            .execute(
                "INSERT INTO attachments
                 (id, entity_type, entity_id, file_name, relative_path, created_at)
                 VALUES ('missing-1', 'customer', 'customer-1', 'missing.jpg', 'missing.jpg', '2026-01-01')",
                [],
            )
            .unwrap();

        let error = create_package(&source, &db_path, &attachment_root, &package_path).unwrap_err();
        assert!(error.contains("referenced attachment is unavailable"));
        assert!(!package_path.exists());
    }

    #[test]
    fn tampered_attachment_is_rejected_before_restore() {
        let directory = TestDirectory::new("tamper");
        let db_path = directory.file("source.db");
        let attachment_root = directory.file("attachments-live");
        let package_path = directory.file("backup.kasbackup");
        fs::create_dir_all(&attachment_root).unwrap();
        let source = create_database(&db_path, "Backup business");
        add_attachment(&source, &attachment_root, "photo.jpg", b"image");
        create_package(&source, &db_path, &attachment_root, &package_path).unwrap();
        fs::write(package_path.join("attachments/photo.jpg"), b"tampered").unwrap();

        assert!(validate_package(&package_path).is_err());
    }

    #[test]
    fn missing_package_attachment_is_rejected_before_restore() {
        let directory = TestDirectory::new("missing-package-attachment");
        let db_path = directory.file("source.db");
        let attachment_root = directory.file("attachments-live");
        let package_path = directory.file("backup.kasbackup");
        fs::create_dir_all(&attachment_root).unwrap();
        let source = create_database(&db_path, "Backup business");
        add_attachment(&source, &attachment_root, "photo.jpg", b"image");
        create_package(&source, &db_path, &attachment_root, &package_path).unwrap();
        fs::remove_file(package_path.join("attachments/photo.jpg")).unwrap();

        assert!(validate_package(&package_path).is_err());
    }

    #[test]
    fn normal_restore_keeps_safety_snapshot_and_restores_database_and_attachments() {
        let directory = TestDirectory::new("normal-restore");
        let db_path = directory.file("live.db");
        let attachment_root = directory.file("attachments");
        let package_path = directory.file("source.kasbackup");
        fs::create_dir_all(&attachment_root).unwrap();
        let mut live = create_database(&db_path, "Old value");
        fs::write(attachment_root.join("old.txt"), b"old attachment").unwrap();

        let source_db_path = directory.file("source.db");
        let source_attachment_root = directory.file("source-attachments");
        fs::create_dir_all(&source_attachment_root).unwrap();
        let source = create_database(&source_db_path, "Restored value");
        add_attachment(
            &source,
            &source_attachment_root,
            "new.txt",
            b"new attachment",
        );
        create_package(
            &source,
            &source_db_path,
            &source_attachment_root,
            &package_path,
        )
        .unwrap();

        let result = restore_package(
            &mut live,
            &db_path,
            &attachment_root,
            &package_path,
            "missing-current-admin",
        )
        .unwrap();

        assert!(Path::new(&result.safety_snapshot).exists());
        let name: String = live
            .query_row("SELECT legal_name FROM businesses LIMIT 1", [], |row| {
                row.get(0)
            })
            .unwrap();
        assert_eq!(name, "Restored value");
        assert_eq!(
            fs::read(attachment_root.join("new.txt")).unwrap(),
            b"new attachment"
        );
        assert!(!attachment_root.join("old.txt").exists());
        let audit_count: i64 = live
            .query_row(
                "SELECT COUNT(*) FROM audit_logs WHERE action = 'backup_restored'",
                [],
                |row| row.get(0),
            )
            .unwrap();
        assert_eq!(audit_count, 1);
        validate_package(Path::new(&result.safety_snapshot)).unwrap();
    }

    #[test]
    fn normal_restore_failure_rolls_back_database_and_attachment_directory() {
        let directory = TestDirectory::new("restore-rollback");
        let db_path = directory.file("live.db");
        let attachment_root = directory.file("attachments");
        let package_path = directory.file("source.kasbackup");
        fs::create_dir_all(&attachment_root).unwrap();
        let mut live = create_database(&db_path, "Keep live value");
        fs::write(attachment_root.join("old.txt"), b"old attachment").unwrap();

        let source_db_path = directory.file("source.db");
        let source_attachment_root = directory.file("source-attachments");
        fs::create_dir_all(&source_attachment_root).unwrap();
        let source = create_database(&source_db_path, "Do not keep source");
        add_attachment(
            &source,
            &source_attachment_root,
            "new.txt",
            b"new attachment",
        );
        source
            .execute_batch(
                "CREATE TRIGGER reject_restore_audit
                 BEFORE INSERT ON audit_logs
                 WHEN NEW.action = 'backup_restored'
                 BEGIN
                     SELECT RAISE(ABORT, 'injected restore audit failure');
                 END;",
            )
            .unwrap();
        create_package(
            &source,
            &source_db_path,
            &source_attachment_root,
            &package_path,
        )
        .unwrap();

        let error = restore_package(
            &mut live,
            &db_path,
            &attachment_root,
            &package_path,
            "admin-not-in-source",
        )
        .unwrap_err();
        assert!(error.contains("restore audit failed"));
        let name: String = live
            .query_row("SELECT legal_name FROM businesses LIMIT 1", [], |row| {
                row.get(0)
            })
            .unwrap();
        assert_eq!(name, "Keep live value");
        assert_eq!(
            fs::read(attachment_root.join("old.txt")).unwrap(),
            b"old attachment"
        );
        assert!(!attachment_root.join("new.txt").exists());
    }

    #[test]
    fn invalid_backup_is_rejected_without_changing_live_database() {
        let directory = TestDirectory::new("invalid");
        let invalid_file = directory.file("invalid.db");
        let target_file = directory.file("target.db");
        fs::write(&invalid_file, b"not a SQLite database").unwrap();
        let mut target = create_database(&target_file, "Keep existing data");

        assert!(restore_from_file(&mut target, &invalid_file).is_err());

        let name: String = target
            .query_row("SELECT legal_name FROM businesses LIMIT 1", [], |row| {
                row.get(0)
            })
            .unwrap();
        assert_eq!(name, "Keep existing data");
    }

    #[test]
    fn incomplete_erp_backup_is_rejected_before_restore() {
        let directory = TestDirectory::new("incomplete");
        let incomplete_file = directory.file("incomplete.db");
        let target_file = directory.file("target.db");
        let incomplete = Connection::open(&incomplete_file).unwrap();
        incomplete
            .execute_batch(
                "CREATE TABLE businesses (id TEXT PRIMARY KEY, legal_name TEXT NOT NULL);
                 CREATE TABLE app_settings (setting_key TEXT PRIMARY KEY, setting_value TEXT NOT NULL);",
            )
            .unwrap();
        drop(incomplete);
        let mut target = create_database(&target_file, "Keep complete ERP database");

        assert!(restore_from_file(&mut target, &incomplete_file).is_err());

        let name: String = target
            .query_row("SELECT legal_name FROM businesses LIMIT 1", [], |row| {
                row.get(0)
            })
            .unwrap();
        assert_eq!(name, "Keep complete ERP database");
    }

    #[test]
    fn emergency_restore_requires_a_valid_package_and_can_rollback_staged_files() {
        let directory = TestDirectory::new("emergency");
        let database_path = directory.file("missing.db");
        let attachment_root = directory.file("attachments");
        let sidecar_path = directory.file("audit/emergency.jsonl");
        let package_db = directory.file("source.db");
        let package_attachments = directory.file("source-attachments");
        fs::create_dir_all(&package_attachments).unwrap();
        let source = create_database(&package_db, "Emergency source");
        add_attachment(&source, &package_attachments, "source.txt", b"safe source");
        let package_path = directory.file("good.kasbackup");
        create_package(&source, &package_db, &package_attachments, &package_path).unwrap();

        let invalid_path = directory.file("invalid.kasbackup");
        fs::create_dir_all(&invalid_path).unwrap();
        assert!(emergency_restore_files(
            &database_path,
            &attachment_root,
            &invalid_path,
            &sidecar_path,
            "test-admin"
        )
        .is_err());
        assert!(!database_path.exists());

        let handle = emergency_restore_files(
            &database_path,
            &attachment_root,
            &package_path,
            &sidecar_path,
            "test-admin",
        )
        .unwrap();
        assert!(database_path.exists());
        assert_eq!(
            fs::read(attachment_root.join("source.txt")).unwrap(),
            b"safe source"
        );
        finish_emergency_restore(&handle, "test-admin").unwrap();
        let success_audit = fs::read_to_string(&sidecar_path).unwrap();
        assert!(success_audit.contains("emergency_restore_started"));
        assert!(success_audit.contains("emergency_restore_completed"));
        rollback_emergency_restore(&handle).unwrap();
        assert!(!database_path.exists());
        assert!(!attachment_root.exists());
        let sidecar = fs::read_to_string(sidecar_path).unwrap();
        assert!(sidecar.contains("emergency_restore_failed"));
        assert!(sidecar.contains("emergency_restore_rolled_back"));
    }

    #[test]
    fn emergency_restore_replaces_corrupt_database_and_preserves_a_raw_snapshot() {
        let directory = TestDirectory::new("corrupt-emergency");
        let database_path = directory.file("corrupt.db");
        let attachment_root = directory.file("attachments");
        let sidecar_path = directory.file("audit/emergency.jsonl");
        let package_db = directory.file("source.db");
        let package_attachments = directory.file("source-attachments");
        fs::create_dir_all(&package_attachments).unwrap();
        let source = create_database(&package_db, "Verified source");
        let package_path = directory.file("verified.kasbackup");
        create_package(&source, &package_db, &package_attachments, &package_path).unwrap();
        fs::write(&database_path, b"damaged sqlite bytes").unwrap();

        let handle = emergency_restore_files(
            &database_path,
            &attachment_root,
            &package_path,
            &sidecar_path,
            "test-admin",
        )
        .unwrap();
        let restored =
            Connection::open_with_flags(&database_path, OpenFlags::SQLITE_OPEN_READ_ONLY).unwrap();
        let name: String = restored
            .query_row("SELECT legal_name FROM businesses LIMIT 1", [], |row| {
                row.get(0)
            })
            .unwrap();
        assert_eq!(name, "Verified source");
        drop(restored);
        let safety_snapshot = handle.safety_snapshot.as_ref().unwrap();
        assert_eq!(
            fs::read(safety_snapshot.join("original-database.sqlite")).unwrap(),
            b"damaged sqlite bytes"
        );
        rollback_emergency_restore(&handle).unwrap();
        assert_eq!(fs::read(database_path).unwrap(), b"damaged sqlite bytes");
    }
}
