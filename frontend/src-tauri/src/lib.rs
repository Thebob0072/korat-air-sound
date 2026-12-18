mod auth;
mod backup;
mod database;
mod domains;

use rusqlite::Connection;
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use tauri::Manager;

#[derive(Clone, Copy, PartialEq, Eq)]
enum DatabaseAvailability {
    Ready,
    Missing,
    Corrupt,
    Restoring,
}

struct DatabaseInner {
    connection: Connection,
    availability: DatabaseAvailability,
    error: Option<String>,
}

pub struct AppDatabase {
    inner: Mutex<DatabaseInner>,
    path: PathBuf,
    attachments_path: PathBuf,
    auth: auth::AuthState,
}

fn database_path(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    let path = if cfg!(debug_assertions) {
        if let Some(development_path) = std::env::var_os("KAS_TAURI_DEV_DB") {
            PathBuf::from(development_path)
        } else {
            std::env::temp_dir()
                .join("korat-air-sound-tauri-dev-preview")
                .join("korat-air-sound.db")
        }
    } else {
        app.path()
            .app_data_dir()
            .map_err(|error| error.to_string())?
            .join("korat-air-sound.db")
    };

    if let Some(parent) = path.parent() {
        std::fs::create_dir_all(parent).map_err(|error| error.to_string())?;
    }

    Ok(path)
}

fn marker_path(database_path: &Path) -> PathBuf {
    PathBuf::from(format!("{}.initialized", database_path.display()))
}

fn initialize_database_state(
    database_path: &Path,
    marker_path: &Path,
) -> (Connection, DatabaseAvailability, Option<String>) {
    let initialized_before = marker_path.exists();
    if !database_path.exists() && initialized_before {
        return (
            Connection::open_in_memory().expect("SQLite in-memory connection should be available"),
            DatabaseAvailability::Missing,
            Some(
                "The local database is missing; use Controlled Offline Emergency Restore."
                    .to_string(),
            ),
        );
    }

    match database::open_and_migrate(database_path) {
        Ok(connection) => {
            if let Err(error) = std::fs::write(marker_path, b"initialized\n") {
                return (
                    connection,
                    DatabaseAvailability::Ready,
                    Some(format!(
                        "Could not update the database initialization marker: {error}"
                    )),
                );
            }
            (connection, DatabaseAvailability::Ready, None)
        }
        Err(error) => (
            Connection::open_in_memory().expect("SQLite in-memory connection should be available"),
            DatabaseAvailability::Corrupt,
            Some(format!(
                "The local database could not be opened safely: {error}"
            )),
        ),
    }
}

fn lock_ready<'a>(db: &'a AppDatabase) -> Result<std::sync::MutexGuard<'a, DatabaseInner>, String> {
    let inner = db
        .inner
        .lock()
        .map_err(|_| "database lock failed".to_string())?;
    match inner.availability {
        DatabaseAvailability::Ready => Ok(inner),
        DatabaseAvailability::Missing => Err("local database is missing".to_string()),
        DatabaseAvailability::Corrupt => {
            Err("local database is unavailable because it is corrupt".to_string())
        }
        DatabaseAvailability::Restoring => Err("database restore is in progress".to_string()),
    }
}

#[tauri::command]
fn ping() -> &'static str {
    "pong"
}

#[tauri::command]
fn app_health(db: tauri::State<'_, AppDatabase>) -> Result<serde_json::Value, String> {
    let inner = db
        .inner
        .lock()
        .map_err(|_| "database lock failed".to_string())?;
    let state = match inner.availability {
        DatabaseAvailability::Ready => "ready",
        DatabaseAvailability::Missing => "missing",
        DatabaseAvailability::Corrupt => "corrupt",
        DatabaseAvailability::Restoring => "restoring",
    };
    if inner.availability != DatabaseAvailability::Ready {
        return Ok(serde_json::json!({
            "status": state,
            "database": "sqlite",
            "offline": true,
            "runtime": if cfg!(debug_assertions) { "development-preview" } else { "production" },
            "error": inner.error
        }));
    }
    let database_path: String = inner
        .connection
        .query_row("PRAGMA database_list", [], |row| row.get(2))
        .map_err(|error| error.to_string())?;
    Ok(serde_json::json!({
        "status": "ok",
        "database": "sqlite",
        "offline": true,
        "runtime": if cfg!(debug_assertions) { "development-preview" } else { "production" },
        "databasePath": database_path,
        "error": inner.error
    }))
}

#[tauri::command]
fn get_auth_status(db: tauri::State<'_, AppDatabase>) -> Result<auth::AuthStatus, String> {
    let inner = db
        .inner
        .lock()
        .map_err(|_| "database lock failed".to_string())?;
    if inner.availability == DatabaseAvailability::Ready {
        auth::status(
            Some(&inner.connection),
            &db.auth,
            "ready",
            inner.error.clone(),
        )
    } else {
        let state = match inner.availability {
            DatabaseAvailability::Ready => "ready",
            DatabaseAvailability::Missing => "missing",
            DatabaseAvailability::Corrupt => "corrupt",
            DatabaseAvailability::Restoring => "restoring",
        };
        auth::status(None, &db.auth, state, inner.error.clone())
    }
}

#[tauri::command]
fn bootstrap_admin(
    db: tauri::State<'_, AppDatabase>,
    input: auth::BootstrapAdminInput,
) -> Result<auth::AuthResponse, String> {
    let mut inner = lock_ready(&db)?;
    auth::bootstrap_admin(&mut inner.connection, &db.auth, input)
}

#[tauri::command]
fn login(
    db: tauri::State<'_, AppDatabase>,
    input: auth::LoginInput,
) -> Result<auth::AuthResponse, String> {
    let mut inner = lock_ready(&db)?;
    auth::login(&mut inner.connection, &db.auth, input)
}

#[tauri::command]
fn logout(db: tauri::State<'_, AppDatabase>) -> Result<(), String> {
    let inner = lock_ready(&db)?;
    auth::logout(&inner.connection, &db.auth)
}

#[tauri::command]
fn recover_admin_password(
    db: tauri::State<'_, AppDatabase>,
    input: auth::RecoveryInput,
) -> Result<auth::RecoveryResponse, String> {
    let mut inner = lock_ready(&db)?;
    if db.auth.current_user_id()?.is_some() {
        return Err("log out before using Admin recovery".to_string());
    }
    verify_live_database(&inner.connection)?;
    auth::recover_admin_password(&mut inner.connection, input)
}

#[tauri::command]
fn list_users(db: tauri::State<'_, AppDatabase>) -> Result<auth::UserList, String> {
    let inner = lock_ready(&db)?;
    auth::list_users(&inner.connection, &db.auth)
}

#[tauri::command]
fn create_user(
    db: tauri::State<'_, AppDatabase>,
    input: auth::CreateUserInput,
) -> Result<auth::UserSummary, String> {
    let mut inner = lock_ready(&db)?;
    auth::create_user(&mut inner.connection, &db.auth, input)
}

#[tauri::command]
fn set_user_role(
    db: tauri::State<'_, AppDatabase>,
    user_id: String,
    role_code: String,
) -> Result<(), String> {
    let mut inner = lock_ready(&db)?;
    auth::set_user_role(&mut inner.connection, &db.auth, &user_id, &role_code)
}

#[tauri::command]
fn set_user_active(
    db: tauri::State<'_, AppDatabase>,
    user_id: String,
    is_active: bool,
) -> Result<(), String> {
    let mut inner = lock_ready(&db)?;
    auth::set_user_active(&mut inner.connection, &db.auth, &user_id, is_active)
}

#[tauri::command]
fn search_customers(
    db: tauri::State<'_, AppDatabase>,
    query: String,
) -> Result<Vec<domains::Customer>, String> {
    let inner = lock_ready(&db)?;
    auth::require_permission(&inner.connection, &db.auth, "customers.read")?;
    domains::customers::search(&inner.connection, &query)
}

#[tauri::command]
fn get_customer(
    db: tauri::State<'_, AppDatabase>,
    customer_id: String,
) -> Result<domains::Customer, String> {
    let inner = lock_ready(&db)?;
    auth::require_permission(&inner.connection, &db.auth, "customers.read")?;
    domains::customers::get(&inner.connection, &customer_id)?
        .ok_or_else(|| "customer not found".to_string())
}

#[tauri::command]
fn create_customer(
    db: tauri::State<'_, AppDatabase>,
    input: domains::CreateCustomerInput,
) -> Result<domains::Customer, String> {
    let mut inner = lock_ready(&db)?;
    let actor_id = auth::require_permission(&inner.connection, &db.auth, "customers.write")?;
    domains::customers::create(&mut inner.connection, &actor_id, input)
}

#[tauri::command]
fn update_customer(
    db: tauri::State<'_, AppDatabase>,
    customer_id: String,
    input: domains::UpdateCustomerInput,
) -> Result<domains::Customer, String> {
    let mut inner = lock_ready(&db)?;
    let actor_id = auth::require_permission(&inner.connection, &db.auth, "customers.write")?;
    domains::customers::update(&mut inner.connection, &actor_id, &customer_id, input)
}

#[tauri::command]
fn get_customer_detail(
    db: tauri::State<'_, AppDatabase>,
    customer_id: String,
) -> Result<domains::CustomerDetail, String> {
    let inner = lock_ready(&db)?;
    auth::require_permission(&inner.connection, &db.auth, "customers.read")?;
    domains::customers::detail(&inner.connection, &customer_id)?
        .ok_or_else(|| "customer not found".to_string())
}

#[tauri::command]
fn get_customer_list(
    db: tauri::State<'_, AppDatabase>,
    query: Option<String>,
    page: i64,
    page_size: i64,
) -> Result<domains::CustomerListResponse, String> {
    let inner = lock_ready(&db)?;
    auth::require_permission(&inner.connection, &db.auth, "customers.read")?;
    domains::customers::list(&inner.connection, query.as_deref(), page, page_size)
}

#[tauri::command]
fn reset_dev_preview_customers(db: tauri::State<'_, AppDatabase>) -> Result<usize, String> {
    if !cfg!(debug_assertions) {
        return Err("test data can only be reset in a development build".to_string());
    }
    let mut inner = lock_ready(&db)?;
    let actor_id = auth::require_permission(&inner.connection, &db.auth, "customers.write")?;
    let transaction = inner
        .connection
        .transaction()
        .map_err(|error| error.to_string())?;
    let deleted = transaction
        .execute(
            "DELETE FROM customers WHERE name LIKE 'KAS Tauri Preview Test %'",
            [],
        )
        .map_err(|error| error.to_string())?;
    auth::audit(
        &transaction,
        Some(&actor_id),
        "dev_preview_customers_reset",
        "customer",
        None,
        None,
        None,
        Some(&format!("deleted={deleted}")),
    )?;
    transaction.commit().map_err(|error| error.to_string())?;
    Ok(deleted)
}

#[tauri::command]
fn search_vehicles(
    db: tauri::State<'_, AppDatabase>,
    query: String,
) -> Result<Vec<domains::Vehicle>, String> {
    let inner = lock_ready(&db)?;
    auth::require_permission(&inner.connection, &db.auth, "vehicles.read")?;
    domains::vehicles::search(&inner.connection, &query)
}

#[tauri::command]
fn create_vehicle(
    db: tauri::State<'_, AppDatabase>,
    input: domains::CreateVehicleInput,
) -> Result<domains::Vehicle, String> {
    let mut inner = lock_ready(&db)?;
    let actor_id = auth::require_permission(&inner.connection, &db.auth, "vehicles.write")?;
    domains::vehicles::create(&mut inner.connection, &actor_id, input)
}

#[tauri::command]
fn update_vehicle(
    db: tauri::State<'_, AppDatabase>,
    vehicle_id: String,
    input: domains::UpdateVehicleInput,
) -> Result<domains::Vehicle, String> {
    let mut inner = lock_ready(&db)?;
    let actor_id = auth::require_permission(&inner.connection, &db.auth, "vehicles.write")?;
    domains::vehicles::update(&mut inner.connection, &actor_id, &vehicle_id, input)
}

#[tauri::command]
fn get_vehicle(
    db: tauri::State<'_, AppDatabase>,
    vehicle_id: String,
) -> Result<domains::Vehicle, String> {
    let inner = lock_ready(&db)?;
    auth::require_permission(&inner.connection, &db.auth, "vehicles.read")?;
    domains::vehicles::get(&inner.connection, &vehicle_id)?
        .ok_or_else(|| "vehicle not found".to_string())
}

#[tauri::command]
fn link_vehicle_customer(
    db: tauri::State<'_, AppDatabase>,
    vehicle_id: String,
    customer_id: String,
) -> Result<domains::Vehicle, String> {
    let mut inner = lock_ready(&db)?;
    let actor_id = auth::require_permission(&inner.connection, &db.auth, "vehicles.write")?;
    domains::vehicles::link(&mut inner.connection, &actor_id, &vehicle_id, &customer_id)
}

#[tauri::command]
fn create_backup(
    db: tauri::State<'_, AppDatabase>,
    destination: String,
) -> Result<backup::BackupMetadata, String> {
    let mut inner = lock_ready(&db)?;
    let actor_id = auth::require_permission(&inner.connection, &db.auth, "backup.create")?;
    let destination_path = PathBuf::from(&destination);
    let metadata = backup::create_package(
        &inner.connection,
        &db.path,
        &db.attachments_path,
        &destination_path,
    )?;
    let now = chrono::Utc::now().to_rfc3339();
    let transaction = inner
        .connection
        .transaction()
        .map_err(|error| error.to_string())?;
    transaction
        .execute(
            "INSERT INTO backup_logs
             (id, destination, backup_path, backup_size, checksum_sha256, status,
              created_at, created_by, manifest_sha256, operation_id)
             VALUES (?1, ?2, ?2, ?3, ?4, 'completed', ?5, ?6, ?7, ?8)",
            rusqlite::params![
                uuid::Uuid::new_v4().to_string(),
                destination,
                metadata.size_bytes as i64,
                metadata.checksum_sha256,
                now,
                actor_id,
                metadata.manifest_sha256,
                uuid::Uuid::new_v4().to_string()
            ],
        )
        .map_err(|error| format!("backup package created but its audit record failed: {error}"))?;
    auth::audit(
        &transaction,
        Some(&actor_id),
        "backup_created",
        "backup",
        Some(&destination),
        None,
        Some(&serde_json::json!({ "manifestSha256": metadata.manifest_sha256 }).to_string()),
        None,
    )?;
    transaction.commit().map_err(|error| error.to_string())?;
    Ok(metadata)
}

#[tauri::command]
fn verify_backup(
    db: tauri::State<'_, AppDatabase>,
    backup_path: String,
) -> Result<backup::BackupMetadata, String> {
    let inner = lock_ready(&db)?;
    let actor_id = auth::require_permission(&inner.connection, &db.auth, "backup.create")?;
    let path = PathBuf::from(&backup_path);
    let metadata = backup::verify_package(&path)?;
    auth::audit(
        &inner.connection,
        Some(&actor_id),
        "backup_verified",
        "backup",
        Some(&backup_path),
        None,
        Some(&serde_json::json!({ "manifestSha256": metadata.manifest_sha256 }).to_string()),
        None,
    )?;
    Ok(metadata)
}

#[tauri::command]
fn restore_backup(
    db: tauri::State<'_, AppDatabase>,
    backup_path: String,
) -> Result<backup::RestoreMetadata, String> {
    let mut inner = lock_ready(&db)?;
    let actor_id = auth::require_backup_restore(&inner.connection, &db.auth)?;
    let result = backup::restore_package(
        &mut inner.connection,
        &db.path,
        &db.attachments_path,
        Path::new(&backup_path),
        &actor_id,
    )?;
    db.auth.clear_session()?;
    Ok(result)
}

#[tauri::command]
fn emergency_restore(
    db: tauri::State<'_, AppDatabase>,
    backup_path: String,
) -> Result<serde_json::Value, String> {
    require_emergency_restore_admin(is_windows_local_admin())?;

    let mut inner = db
        .inner
        .lock()
        .map_err(|_| "database lock failed".to_string())?;
    require_emergency_restore_state(inner.availability)?;

    let previous_availability = inner.availability;
    inner.availability = DatabaseAvailability::Restoring;
    let sidecar_path = db
        .path
        .parent()
        .ok_or_else(|| "database path has no parent directory".to_string())?
        .join("emergency-restore.audit.jsonl");
    let operator = current_operator();
    let handle = match backup::emergency_restore_files(
        &db.path,
        &db.attachments_path,
        Path::new(&backup_path),
        &sidecar_path,
        &operator,
    ) {
        Ok(handle) => handle,
        Err(error) => {
            inner.availability = previous_availability;
            return Err(error);
        }
    };

    let restored_connection = match database::open_and_migrate(&db.path) {
        Ok(connection) => connection,
        Err(error) => {
            let rollback = backup::rollback_emergency_restore(&handle);
            inner.availability = DatabaseAvailability::Corrupt;
            inner.error = Some(format!("restored database could not be opened: {error}"));
            return Err(format!(
                "restored database could not be opened: {error}; rollback: {rollback:?}"
            ));
        }
    };
    if let Err(error) = backup::validate_backup(&db.path) {
        let rollback = backup::rollback_emergency_restore(&handle);
        inner.availability = DatabaseAvailability::Corrupt;
        inner.error = Some(format!("restored database validation failed: {error}"));
        return Err(format!(
            "restored database validation failed: {error}; rollback: {rollback:?}"
        ));
    }
    let audit_result = auth::audit(
        &restored_connection,
        None,
        "emergency_restore_completed",
        "backup",
        Some(&handle.operation_id),
        None,
        Some(&serde_json::json!({ "manifestSha256": handle.manifest_sha256 }).to_string()),
        Some("Controlled offline restore; Windows Local Administrator verified; accounts restored as-is"),
    );
    if let Err(error) = audit_result {
        let rollback = backup::rollback_emergency_restore(&handle);
        inner.availability = DatabaseAvailability::Corrupt;
        inner.error = Some(format!("post-restore audit failed: {error}"));
        return Err(format!(
            "post-restore audit failed: {error}; rollback: {rollback:?}"
        ));
    }
    if let Err(error) = backup::finish_emergency_restore(&handle, &operator) {
        let rollback = backup::rollback_emergency_restore(&handle);
        inner.availability = DatabaseAvailability::Corrupt;
        inner.error = Some(format!(
            "emergency restore sidecar completion failed: {error}"
        ));
        return Err(format!(
            "emergency restore sidecar completion failed: {error}; rollback: {rollback:?}"
        ));
    }

    inner.connection = restored_connection;
    inner.availability = DatabaseAvailability::Ready;
    inner.error = None;
    db.auth.clear_session()?;
    Ok(serde_json::json!({
        "operationId": handle.operation_id,
        "safetySnapshot": handle.safety_snapshot.map(|path| path.to_string_lossy().into_owned()),
        "manifestSha256": handle.manifest_sha256,
        "loginRequired": true
    }))
}

fn verify_live_database(connection: &Connection) -> Result<(), String> {
    let integrity: String = connection
        .query_row("PRAGMA integrity_check", [], |row| row.get(0))
        .map_err(|error| error.to_string())?;
    if integrity != "ok" {
        return Err(format!(
            "Admin Recovery is unavailable: SQLite integrity check returned {integrity}"
        ));
    }
    let mut statement = connection
        .prepare("PRAGMA foreign_key_check")
        .map_err(|error| error.to_string())?;
    let mut rows = statement.query([]).map_err(|error| error.to_string())?;
    if rows.next().map_err(|error| error.to_string())?.is_some() {
        return Err(
            "Admin Recovery is unavailable: foreign-key integrity check failed".to_string(),
        );
    }
    Ok(())
}

fn current_operator() -> String {
    let domain = std::env::var("USERDOMAIN").unwrap_or_else(|_| "LOCAL".to_string());
    let username = std::env::var("USERNAME").unwrap_or_else(|_| "unknown".to_string());
    format!("{domain}\\{username}")
}

fn require_emergency_restore_admin(is_windows_local_admin: bool) -> Result<(), String> {
    if is_windows_local_admin {
        Ok(())
    } else {
        Err(
            "Controlled Offline Emergency Restore requires Windows Local Administrator access"
                .to_string(),
        )
    }
}

fn require_emergency_restore_state(availability: DatabaseAvailability) -> Result<(), String> {
    match availability {
        DatabaseAvailability::Missing | DatabaseAvailability::Corrupt => Ok(()),
        DatabaseAvailability::Ready => Err(
            "Emergency Restore is only available when the database is missing or corrupt"
                .to_string(),
        ),
        DatabaseAvailability::Restoring => {
            Err("database restore is already in progress".to_string())
        }
    }
}

#[cfg(windows)]
fn is_windows_local_admin() -> bool {
    #[link(name = "shell32")]
    unsafe extern "system" {
        fn IsUserAnAdmin() -> i32;
    }
    unsafe { IsUserAnAdmin() != 0 }
}

#[cfg(not(windows))]
fn is_windows_local_admin() -> bool {
    false
}

#[cfg(test)]
mod emergency_restore_policy_tests {
    use super::{
        require_emergency_restore_admin, require_emergency_restore_state, DatabaseAvailability,
    };

    #[test]
    fn emergency_restore_requires_windows_local_administrator() {
        assert!(require_emergency_restore_admin(true).is_ok());
        assert!(require_emergency_restore_admin(false).is_err());
    }

    #[test]
    fn emergency_restore_only_allows_missing_or_corrupt_database() {
        assert!(require_emergency_restore_state(DatabaseAvailability::Missing).is_ok());
        assert!(require_emergency_restore_state(DatabaseAvailability::Corrupt).is_ok());
        assert!(require_emergency_restore_state(DatabaseAvailability::Ready).is_err());
        assert!(require_emergency_restore_state(DatabaseAvailability::Restoring).is_err());
    }
}

pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_shell::init())
        .setup(|app| {
            let path = database_path(&app.handle())?;
            let attachments_path = path
                .parent()
                .ok_or_else(|| "database path has no parent directory".to_string())?
                .join("attachments");
            let marker_path = marker_path(&path);
            let (connection, availability, error) = initialize_database_state(&path, &marker_path);
            app.manage(AppDatabase {
                inner: Mutex::new(DatabaseInner {
                    connection,
                    availability,
                    error,
                }),
                path,
                attachments_path,
                auth: auth::AuthState::default(),
            });
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            ping,
            app_health,
            get_auth_status,
            bootstrap_admin,
            login,
            logout,
            recover_admin_password,
            list_users,
            create_user,
            set_user_role,
            set_user_active,
            search_customers,
            get_customer_list,
            get_customer,
            get_customer_detail,
            create_customer,
            update_customer,
            reset_dev_preview_customers,
            search_vehicles,
            get_vehicle,
            create_vehicle,
            update_vehicle,
            link_vehicle_customer,
            create_backup,
            verify_backup,
            restore_backup,
            emergency_restore
        ])
        .run(tauri::generate_context!())
        .expect("error while running Korat Air & Sound ERP");
}
