use argon2::{
    password_hash::{rand_core::OsRng, PasswordHash, PasswordHasher, PasswordVerifier, SaltString},
    Argon2,
};
use rand::RngCore;
use rusqlite::{params, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};
use std::sync::Mutex;

const ADMIN_ROLE_ID: &str = "00000000-0000-4000-8000-000000000016";
const MIN_PASSWORD_CHARS: usize = 12;

#[derive(Default)]
pub struct AuthState {
    session_user_id: Mutex<Option<String>>,
}

impl AuthState {
    pub fn current_user_id(&self) -> Result<Option<String>, String> {
        self.session_user_id
            .lock()
            .map(|session| session.clone())
            .map_err(|_| "authentication state lock failed".to_string())
    }

    fn set_session(&self, user_id: String) -> Result<(), String> {
        let mut session = self
            .session_user_id
            .lock()
            .map_err(|_| "authentication state lock failed".to_string())?;
        *session = Some(user_id);
        Ok(())
    }

    pub fn clear_session(&self) -> Result<(), String> {
        let mut session = self
            .session_user_id
            .lock()
            .map_err(|_| "authentication state lock failed".to_string())?;
        *session = None;
        Ok(())
    }
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BootstrapAdminInput {
    pub username: String,
    pub full_name: String,
    pub password: String,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LoginInput {
    pub username: String,
    pub password: String,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RecoveryInput {
    pub username: String,
    pub recovery_key: String,
    pub new_password: String,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CreateUserInput {
    pub username: String,
    pub full_name: String,
    pub password: String,
    pub role_code: String,
}

#[derive(Debug, Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct UserSummary {
    pub id: String,
    pub username: String,
    pub full_name: String,
    pub is_active: bool,
    pub roles: Vec<String>,
    pub permissions: Vec<String>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AuthResponse {
    pub user: UserSummary,
    pub recovery_key: Option<String>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AuthStatus {
    pub database_state: String,
    pub database_error: Option<String>,
    pub bootstrap_required: bool,
    pub recovery_available: bool,
    pub legacy_account_migration_required: bool,
    pub authenticated: bool,
    pub current_user: Option<UserSummary>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RecoveryResponse {
    pub recovery_key: String,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct UserList {
    pub users: Vec<UserSummary>,
}

pub fn status(
    connection: Option<&Connection>,
    auth: &AuthState,
    database_state: &str,
    database_error: Option<String>,
) -> Result<AuthStatus, String> {
    let Some(connection) = connection else {
        return Ok(AuthStatus {
            database_state: database_state.to_string(),
            database_error,
            bootstrap_required: false,
            recovery_available: false,
            legacy_account_migration_required: false,
            authenticated: false,
            current_user: None,
        });
    };

    let user_count: i64 = connection
        .query_row("SELECT COUNT(*) FROM users", [], |row| row.get(0))
        .map_err(|error| error.to_string())?;
    let bootstrap_complete: Option<String> = connection
        .query_row(
            "SELECT setting_value FROM app_settings WHERE setting_key = 'security_bootstrap_complete'",
            [],
            |row| row.get(0),
        )
        .optional()
        .map_err(|error| error.to_string())?;
    let recovery_credential_exists: bool = connection
        .query_row(
            "SELECT EXISTS(SELECT 1 FROM recovery_credentials WHERE id = 1)",
            [],
            |row| row.get(0),
        )
        .map_err(|error| error.to_string())?;
    let active_admin_exists: bool = connection
        .query_row(
            "SELECT EXISTS(
                SELECT 1 FROM users u
                JOIN user_roles ur ON ur.user_id = u.id
                JOIN roles r ON r.id = ur.role_id
                WHERE u.is_active = 1 AND r.role_code = 'ADMIN'
             )",
            [],
            |row| row.get(0),
        )
        .map_err(|error| error.to_string())?;

    let current_user_id = auth.current_user_id()?;
    let current_user = match current_user_id {
        Some(user_id) => match user_summary(connection, &user_id) {
            Ok(Some(user)) if user.is_active => Some(user),
            Ok(_) => {
                auth.clear_session()?;
                None
            }
            Err(error) => return Err(error),
        },
        None => None,
    };

    Ok(AuthStatus {
        database_state: database_state.to_string(),
        database_error,
        bootstrap_required: user_count == 0 && bootstrap_complete.as_deref() != Some("true"),
        recovery_available: recovery_credential_exists && active_admin_exists,
        legacy_account_migration_required: user_count > 0
            && !active_admin_exists
            && !recovery_credential_exists,
        authenticated: current_user.is_some(),
        current_user,
    })
}

pub fn bootstrap_admin(
    connection: &mut Connection,
    auth: &AuthState,
    input: BootstrapAdminInput,
) -> Result<AuthResponse, String> {
    let username = validate_username(&input.username)?;
    let full_name = validate_full_name(&input.full_name)?;
    validate_password(&input.password)?;
    let password_hash = hash_secret(&input.password)?;
    let recovery_key = generate_recovery_key();
    let recovery_hash = hash_secret(&recovery_key)?;
    let now = chrono::Utc::now().to_rfc3339();

    let transaction = connection
        .transaction()
        .map_err(|error| error.to_string())?;
    let user_count: i64 = transaction
        .query_row("SELECT COUNT(*) FROM users", [], |row| row.get(0))
        .map_err(|error| error.to_string())?;
    let bootstrap_complete: Option<String> = transaction
        .query_row(
            "SELECT setting_value FROM app_settings WHERE setting_key = 'security_bootstrap_complete'",
            [],
            |row| row.get(0),
        )
        .optional()
        .map_err(|error| error.to_string())?;
    if user_count != 0 || bootstrap_complete.as_deref() == Some("true") {
        audit(
            &transaction,
            None,
            "bootstrap_admin_rejected",
            "auth",
            Some(&username),
            None,
            None,
            Some("existing users or completed bootstrap"),
        )?;
        transaction.commit().map_err(|error| error.to_string())?;
        return Err(
            "initial Admin setup is unavailable because accounts already exist; map legacy accounts explicitly"
                .to_string(),
        );
    }

    let user_id = uuid::Uuid::new_v4().to_string();
    transaction
        .execute(
            "INSERT INTO users
             (id, username, password_hash, full_name, is_active, created_at, updated_at)
             VALUES (?1, ?2, ?3, ?4, 1, ?5, ?5)",
            params![user_id, username, password_hash, full_name, now],
        )
        .map_err(|error| error.to_string())?;
    transaction
        .execute(
            "INSERT INTO user_roles (user_id, role_id) VALUES (?1, ?2)",
            params![user_id, ADMIN_ROLE_ID],
        )
        .map_err(|error| error.to_string())?;
    transaction
        .execute(
            "INSERT INTO recovery_credentials (id, secret_hash, generation, created_at)
             VALUES (1, ?1, 1, ?2)",
            params![recovery_hash, now],
        )
        .map_err(|error| error.to_string())?;
    transaction
        .execute(
            "INSERT INTO app_settings (setting_key, setting_value, updated_at)
             VALUES ('security_bootstrap_complete', 'true', ?1)
             ON CONFLICT(setting_key) DO UPDATE SET setting_value = 'true', updated_at = excluded.updated_at",
            [&now],
        )
        .map_err(|error| error.to_string())?;
    audit(
        &transaction,
        Some(&user_id),
        "bootstrap_admin",
        "auth",
        Some(&username),
        None,
        None,
        None,
    )?;
    transaction.commit().map_err(|error| error.to_string())?;

    auth.set_session(user_id.clone())?;
    let user = user_summary(connection, &user_id)?
        .ok_or_else(|| "created Admin account could not be loaded".to_string())?;
    Ok(AuthResponse {
        user,
        recovery_key: Some(recovery_key),
    })
}

pub fn login(
    connection: &mut Connection,
    auth: &AuthState,
    input: LoginInput,
) -> Result<AuthResponse, String> {
    let username = normalize_username(&input.username);
    if username.is_empty() {
        return Err("invalid username or password".to_string());
    }
    let now = unix_time();
    let bucket = format!("username:{username}");
    if check_rate_limit(connection, "login", &bucket, now)? {
        audit(
            connection,
            None,
            "login_rate_limited",
            "auth",
            Some(&username),
            None,
            None,
            None,
        )?;
        return Err("too many attempts; wait before trying again".to_string());
    }

    let user: Option<(String, String, i64)> = connection
        .query_row(
            "SELECT id, password_hash, is_active FROM users WHERE lower(username) = ?1",
            [&username],
            |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?)),
        )
        .optional()
        .map_err(|error| error.to_string())?;

    let valid = match &user {
        Some((_, stored_hash, is_active)) => {
            *is_active == 1 && verify_secret(&input.password, stored_hash)
        }
        None => false,
    };
    if !valid {
        record_failure(connection, "login", &bucket, now)?;
        audit(
            connection,
            user.as_ref().map(|(id, _, _)| id.as_str()),
            "login_failed",
            "auth",
            Some(&username),
            None,
            None,
            None,
        )?;
        return Err("invalid username or password".to_string());
    }

    let (user_id, _, _) = user.ok_or_else(|| "invalid username or password".to_string())?;
    clear_rate_limit(connection, "login", &bucket)?;
    let now_text = chrono::Utc::now().to_rfc3339();
    connection
        .execute(
            "UPDATE users SET last_login_at = ?1, updated_at = ?1 WHERE id = ?2",
            params![now_text, user_id],
        )
        .map_err(|error| error.to_string())?;
    audit(
        connection,
        Some(&user_id),
        "login_success",
        "auth",
        Some(&username),
        None,
        None,
        None,
    )?;
    auth.set_session(user_id.clone())?;
    let user = user_summary(connection, &user_id)?
        .ok_or_else(|| "authenticated account could not be loaded".to_string())?;
    Ok(AuthResponse {
        user,
        recovery_key: None,
    })
}

pub fn logout(connection: &Connection, auth: &AuthState) -> Result<(), String> {
    if let Some(user_id) = auth.current_user_id()? {
        audit(
            connection,
            Some(&user_id),
            "logout",
            "auth",
            Some(&user_id),
            None,
            None,
            None,
        )?;
    }
    auth.clear_session()
}

pub fn recover_admin_password(
    connection: &mut Connection,
    input: RecoveryInput,
) -> Result<RecoveryResponse, String> {
    let username = normalize_username(&input.username);
    validate_password(&input.new_password)?;
    let now = unix_time();
    let bucket = format!("username:{username}");
    if check_rate_limit(connection, "recovery", &bucket, now)? {
        audit(
            connection,
            None,
            "admin_recovery_rate_limited",
            "auth",
            Some(&username),
            None,
            None,
            None,
        )?;
        return Err("too many recovery attempts; wait before trying again".to_string());
    }

    let admin: Option<String> = connection
        .query_row(
            "SELECT u.id FROM users u
             JOIN user_roles ur ON ur.user_id = u.id
             JOIN roles r ON r.id = ur.role_id
             WHERE lower(u.username) = ?1 AND u.is_active = 1 AND r.role_code = 'ADMIN'",
            [&username],
            |row| row.get(0),
        )
        .optional()
        .map_err(|error| error.to_string())?;
    let stored_hash: Option<String> = connection
        .query_row(
            "SELECT secret_hash FROM recovery_credentials WHERE id = 1",
            [],
            |row| row.get(0),
        )
        .optional()
        .map_err(|error| error.to_string())?;
    let valid = stored_hash
        .as_deref()
        .map(|hash| verify_secret(input.recovery_key.trim(), hash))
        .unwrap_or(false);

    let Some(user_id) = admin.filter(|_| valid) else {
        record_failure(connection, "recovery", &bucket, now)?;
        audit(
            connection,
            None,
            "admin_recovery_failed",
            "auth",
            Some(&username),
            None,
            None,
            None,
        )?;
        return Err("recovery could not be completed".to_string());
    };

    let recovery_key = generate_recovery_key();
    let recovery_hash = hash_secret(&recovery_key)?;
    let password_hash = hash_secret(&input.new_password)?;
    let now_text = chrono::Utc::now().to_rfc3339();
    let transaction = connection
        .transaction()
        .map_err(|error| error.to_string())?;
    let generation: i64 = transaction
        .query_row(
            "SELECT generation FROM recovery_credentials WHERE id = 1",
            [],
            |row| row.get(0),
        )
        .map_err(|error| error.to_string())?;
    transaction
        .execute(
            "UPDATE users SET password_hash = ?1, updated_at = ?2 WHERE id = ?3",
            params![password_hash, now_text, user_id],
        )
        .map_err(|error| error.to_string())?;
    transaction
        .execute(
            "UPDATE recovery_credentials
             SET secret_hash = ?1, generation = ?2, created_at = ?3 WHERE id = 1",
            params![recovery_hash, generation + 1, now_text],
        )
        .map_err(|error| error.to_string())?;
    transaction
        .execute(
            "DELETE FROM auth_rate_limits WHERE purpose = 'recovery'",
            [],
        )
        .map_err(|error| error.to_string())?;
    audit(
        &transaction,
        Some(&user_id),
        "admin_recovery_succeeded",
        "auth",
        Some(&username),
        None,
        None,
        None,
    )?;
    transaction.commit().map_err(|error| error.to_string())?;
    Ok(RecoveryResponse { recovery_key })
}

pub fn require_permission(
    connection: &Connection,
    auth: &AuthState,
    permission: &str,
) -> Result<String, String> {
    let user_id = auth
        .current_user_id()?
        .ok_or_else(|| "authentication required".to_string())?;
    let allowed: bool = connection
        .query_row(
            "SELECT EXISTS(
                SELECT 1
                FROM users u
                JOIN user_roles ur ON ur.user_id = u.id
                JOIN role_permissions rp ON rp.role_id = ur.role_id
                JOIN permissions p ON p.id = rp.permission_id
                WHERE u.id = ?1 AND u.is_active = 1 AND p.permission_code = ?2
             )",
            params![user_id, permission],
            |row| row.get(0),
        )
        .map_err(|error| error.to_string())?;
    if allowed {
        Ok(user_id)
    } else {
        Err("permission denied".to_string())
    }
}

pub fn require_admin(connection: &Connection, auth: &AuthState) -> Result<String, String> {
    let user_id = auth
        .current_user_id()?
        .ok_or_else(|| "authentication required".to_string())?;
    let is_admin: bool = connection
        .query_row(
            "SELECT EXISTS(
                SELECT 1 FROM users u
                JOIN user_roles ur ON ur.user_id = u.id
                JOIN roles r ON r.id = ur.role_id
                WHERE u.id = ?1 AND u.is_active = 1 AND r.role_code = 'ADMIN'
             )",
            [&user_id],
            |row| row.get(0),
        )
        .map_err(|error| error.to_string())?;
    if is_admin {
        Ok(user_id)
    } else {
        Err("Admin role required".to_string())
    }
}

pub fn require_backup_restore(connection: &Connection, auth: &AuthState) -> Result<String, String> {
    let user_id = require_admin(connection, auth)?;
    require_permission(connection, auth, "backup.restore")?;
    Ok(user_id)
}

pub fn list_users(connection: &Connection, auth: &AuthState) -> Result<UserList, String> {
    require_permission(connection, auth, "users.read")?;
    let mut statement = connection
        .prepare("SELECT id FROM users ORDER BY full_name COLLATE NOCASE")
        .map_err(|error| error.to_string())?;
    let ids = statement
        .query_map([], |row| row.get::<_, String>(0))
        .map_err(|error| error.to_string())?
        .collect::<Result<Vec<_>, _>>()
        .map_err(|error| error.to_string())?;
    let users = ids
        .iter()
        .map(|id| {
            user_summary(connection, id)?
                .ok_or_else(|| "listed account could not be loaded".to_string())
        })
        .collect::<Result<Vec<_>, _>>()?;
    Ok(UserList { users })
}

pub fn create_user(
    connection: &mut Connection,
    auth: &AuthState,
    input: CreateUserInput,
) -> Result<UserSummary, String> {
    let actor_id = require_permission(connection, auth, "users.manage")?;
    let username = validate_username(&input.username)?;
    let full_name = validate_full_name(&input.full_name)?;
    validate_password(&input.password)?;
    let role_code = validate_role_code(&input.role_code)?;
    let password_hash = hash_secret(&input.password)?;
    let user_id = uuid::Uuid::new_v4().to_string();
    let now = chrono::Utc::now().to_rfc3339();
    let transaction = connection
        .transaction()
        .map_err(|error| error.to_string())?;
    let role_id: String = transaction
        .query_row(
            "SELECT id FROM roles WHERE role_code = ?1",
            [&role_code],
            |row| row.get(0),
        )
        .map_err(|error| error.to_string())?;
    transaction
        .execute(
            "INSERT INTO users
             (id, username, password_hash, full_name, is_active, created_at, updated_at)
             VALUES (?1, ?2, ?3, ?4, 1, ?5, ?5)",
            params![user_id, username, password_hash, full_name, now],
        )
        .map_err(|error| error.to_string())?;
    transaction
        .execute(
            "INSERT INTO user_roles (user_id, role_id) VALUES (?1, ?2)",
            params![user_id, role_id],
        )
        .map_err(|error| error.to_string())?;
    audit(
        &transaction,
        Some(&actor_id),
        "user_created",
        "user",
        Some(&user_id),
        None,
        None,
        Some(&format!("role={role_code}")),
    )?;
    transaction.commit().map_err(|error| error.to_string())?;
    user_summary(connection, &user_id)?
        .ok_or_else(|| "created user could not be loaded".to_string())
}

pub fn set_user_role(
    connection: &mut Connection,
    auth: &AuthState,
    target_user_id: &str,
    target_role_code: &str,
) -> Result<(), String> {
    let actor_id = require_permission(connection, auth, "users.manage")?;
    let target_role_code = validate_role_code(target_role_code)?;
    let now = chrono::Utc::now().to_rfc3339();
    let transaction = connection
        .transaction()
        .map_err(|error| error.to_string())?;
    let old_roles = role_codes(&transaction, target_user_id)?;
    if old_roles.iter().any(|role| role == "ADMIN")
        && target_role_code != "ADMIN"
        && active_admin_count(&transaction)? <= 1
    {
        return Err("cannot remove or downgrade the last active Admin".to_string());
    }
    let target_role_id: String = transaction
        .query_row(
            "SELECT id FROM roles WHERE role_code = ?1",
            [&target_role_code],
            |row| row.get(0),
        )
        .map_err(|error| error.to_string())?;
    for source_role in &old_roles {
        if source_role != &target_role_code {
            if let Some(source_role_id) = role_id(&transaction, source_role)? {
                transaction
                    .execute(
                        "INSERT INTO role_migration_map
                         (user_id, source_role_id, target_role_id, mapped_by, mapped_at)
                         VALUES (?1, ?2, ?3, ?4, ?5)
                         ON CONFLICT(user_id, source_role_id) DO UPDATE SET
                           target_role_id = excluded.target_role_id,
                           mapped_by = excluded.mapped_by,
                           mapped_at = excluded.mapped_at",
                        params![
                            target_user_id,
                            source_role_id,
                            target_role_id,
                            actor_id,
                            now
                        ],
                    )
                    .map_err(|error| error.to_string())?;
            }
        }
    }
    transaction
        .execute(
            "DELETE FROM user_roles
             WHERE user_id = ?1 AND role_id IN (
                 SELECT id FROM roles WHERE role_code IN ('ADMIN', 'MANAGER', 'EMPLOYEE')
             )",
            [target_user_id],
        )
        .map_err(|error| error.to_string())?;
    transaction
        .execute(
            "INSERT INTO user_roles (user_id, role_id) VALUES (?1, ?2)",
            params![target_user_id, target_role_id],
        )
        .map_err(|error| error.to_string())?;
    audit(
        &transaction,
        Some(&actor_id),
        "user_role_changed",
        "user",
        Some(target_user_id),
        Some(&serde_json::json!({ "roles": old_roles }).to_string()),
        Some(&serde_json::json!({ "role": target_role_code }).to_string()),
        Some("explicit role mapping; legacy assignments retained"),
    )?;
    transaction.commit().map_err(|error| error.to_string())
}

pub fn set_user_active(
    connection: &mut Connection,
    auth: &AuthState,
    target_user_id: &str,
    is_active: bool,
) -> Result<(), String> {
    let actor_id = require_permission(connection, auth, "users.manage")?;
    let transaction = connection
        .transaction()
        .map_err(|error| error.to_string())?;
    let was_admin: bool = transaction
        .query_row(
            "SELECT EXISTS(
                SELECT 1 FROM user_roles ur JOIN roles r ON r.id = ur.role_id
                WHERE ur.user_id = ?1 AND r.role_code = 'ADMIN'
             )",
            [target_user_id],
            |row| row.get(0),
        )
        .map_err(|error| error.to_string())?;
    let was_active: bool = transaction
        .query_row(
            "SELECT is_active FROM users WHERE id = ?1",
            [target_user_id],
            |row| row.get(0),
        )
        .optional()
        .map_err(|error| error.to_string())?
        .ok_or_else(|| "user not found".to_string())?;
    if was_admin && was_active && !is_active && active_admin_count(&transaction)? <= 1 {
        return Err("cannot disable the last active Admin".to_string());
    }
    let now = chrono::Utc::now().to_rfc3339();
    transaction
        .execute(
            "UPDATE users SET is_active = ?1, updated_at = ?2 WHERE id = ?3",
            params![is_active, now, target_user_id],
        )
        .map_err(|error| error.to_string())?;
    audit(
        &transaction,
        Some(&actor_id),
        "user_active_changed",
        "user",
        Some(target_user_id),
        Some(&serde_json::json!({ "isActive": was_active }).to_string()),
        Some(&serde_json::json!({ "isActive": is_active }).to_string()),
        None,
    )?;
    transaction.commit().map_err(|error| error.to_string())
}

pub fn audit(
    connection: &Connection,
    user_id: Option<&str>,
    action: &str,
    entity_type: &str,
    entity_id: Option<&str>,
    old_values: Option<&str>,
    new_values: Option<&str>,
    reason: Option<&str>,
) -> Result<(), String> {
    connection
        .execute(
            "INSERT INTO audit_logs
             (id, user_id, action, entity_type, entity_id, old_values_json,
              new_values_json, reason, created_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)",
            params![
                uuid::Uuid::new_v4().to_string(),
                user_id,
                action,
                entity_type,
                entity_id,
                old_values,
                new_values,
                reason,
                chrono::Utc::now().to_rfc3339()
            ],
        )
        .map_err(|error| error.to_string())?;
    Ok(())
}

fn user_summary(connection: &Connection, user_id: &str) -> Result<Option<UserSummary>, String> {
    let base: Option<(String, String, String, i64)> = connection
        .query_row(
            "SELECT id, username, full_name, is_active FROM users WHERE id = ?1",
            [user_id],
            |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?, row.get(3)?)),
        )
        .optional()
        .map_err(|error| error.to_string())?;
    let Some((id, username, full_name, is_active)) = base else {
        return Ok(None);
    };
    let mut roles_statement = connection
        .prepare(
            "SELECT r.role_code FROM user_roles ur
             JOIN roles r ON r.id = ur.role_id
             WHERE ur.user_id = ?1 ORDER BY r.role_code",
        )
        .map_err(|error| error.to_string())?;
    let roles = roles_statement
        .query_map([user_id], |row| row.get::<_, String>(0))
        .map_err(|error| error.to_string())?
        .collect::<Result<Vec<_>, _>>()
        .map_err(|error| error.to_string())?;
    let mut permissions_statement = connection
        .prepare(
            "SELECT DISTINCT p.permission_code FROM user_roles ur
             JOIN role_permissions rp ON rp.role_id = ur.role_id
             JOIN permissions p ON p.id = rp.permission_id
             WHERE ur.user_id = ?1 ORDER BY p.permission_code",
        )
        .map_err(|error| error.to_string())?;
    let permissions = permissions_statement
        .query_map([user_id], |row| row.get::<_, String>(0))
        .map_err(|error| error.to_string())?
        .collect::<Result<Vec<_>, _>>()
        .map_err(|error| error.to_string())?;
    Ok(Some(UserSummary {
        id,
        username,
        full_name,
        is_active: is_active == 1,
        roles,
        permissions,
    }))
}

fn role_codes(connection: &Connection, user_id: &str) -> Result<Vec<String>, String> {
    let mut statement = connection
        .prepare(
            "SELECT r.role_code FROM user_roles ur
             JOIN roles r ON r.id = ur.role_id WHERE ur.user_id = ?1",
        )
        .map_err(|error| error.to_string())?;
    let rows = statement
        .query_map([user_id], |row| row.get(0))
        .map_err(|error| error.to_string())?
        .collect::<Result<Vec<_>, _>>()
        .map_err(|error| error.to_string())?;
    Ok(rows)
}

fn role_id(connection: &Connection, role_code: &str) -> Result<Option<String>, String> {
    connection
        .query_row(
            "SELECT id FROM roles WHERE role_code = ?1",
            [role_code],
            |row| row.get(0),
        )
        .optional()
        .map_err(|error| error.to_string())
}

fn active_admin_count(connection: &Connection) -> Result<i64, String> {
    connection
        .query_row(
            "SELECT COUNT(DISTINCT u.id) FROM users u
             JOIN user_roles ur ON ur.user_id = u.id
             JOIN roles r ON r.id = ur.role_id
             WHERE u.is_active = 1 AND r.role_code = 'ADMIN'",
            [],
            |row| row.get(0),
        )
        .map_err(|error| error.to_string())
}

fn validate_role_code(role_code: &str) -> Result<String, String> {
    let role_code = role_code.trim().to_ascii_uppercase();
    if !matches!(role_code.as_str(), "ADMIN" | "MANAGER" | "EMPLOYEE") {
        return Err("role must be ADMIN, MANAGER, or EMPLOYEE".to_string());
    }
    Ok(role_code)
}

fn validate_username(value: &str) -> Result<String, String> {
    let username = normalize_username(value);
    if !(3..=32).contains(&username.len())
        || !username.bytes().all(|byte| {
            byte.is_ascii_lowercase() || byte.is_ascii_digit() || b"._-".contains(&byte)
        })
    {
        return Err(
            "username must be 3-32 letters, numbers, dots, underscores, or hyphens".to_string(),
        );
    }
    Ok(username)
}

fn validate_full_name(value: &str) -> Result<String, String> {
    let full_name = value.trim();
    if full_name.is_empty() || full_name.chars().count() > 100 {
        return Err("full name must contain 1-100 characters".to_string());
    }
    Ok(full_name.to_string())
}

fn validate_password(value: &str) -> Result<(), String> {
    let count = value.chars().count();
    if !(MIN_PASSWORD_CHARS..=128).contains(&count) || value.len() > 512 {
        return Err(format!(
            "password must contain {MIN_PASSWORD_CHARS}-128 characters"
        ));
    }
    Ok(())
}

fn normalize_username(value: &str) -> String {
    value.trim().to_ascii_lowercase()
}

fn hash_secret(secret: &str) -> Result<String, String> {
    let salt = SaltString::generate(&mut OsRng);
    Argon2::default()
        .hash_password(secret.as_bytes(), &salt)
        .map(|hash| hash.to_string())
        .map_err(|error| error.to_string())
}

fn verify_secret(secret: &str, encoded_hash: &str) -> bool {
    let Ok(parsed_hash) = PasswordHash::new(encoded_hash) else {
        return false;
    };
    Argon2::default()
        .verify_password(secret.as_bytes(), &parsed_hash)
        .is_ok()
}

fn generate_recovery_key() -> String {
    let mut bytes = [0u8; 32];
    OsRng.fill_bytes(&mut bytes);
    bytes.iter().map(|byte| format!("{byte:02x}")).collect()
}

fn check_rate_limit(
    connection: &Connection,
    purpose: &str,
    actor: &str,
    now: i64,
) -> Result<bool, String> {
    for bucket in [actor, "global"] {
        let next_allowed_at: Option<i64> = connection
            .query_row(
                "SELECT next_allowed_at FROM auth_rate_limits
                 WHERE purpose = ?1 AND bucket_key = ?2",
                params![purpose, bucket],
                |row| row.get(0),
            )
            .optional()
            .map_err(|error| error.to_string())?;
        if next_allowed_at.is_some_and(|limit| limit > now) {
            return Ok(true);
        }
    }
    Ok(false)
}

fn record_failure(
    connection: &Connection,
    purpose: &str,
    actor: &str,
    now: i64,
) -> Result<(), String> {
    let now_text = chrono::Utc::now().to_rfc3339();
    for bucket in [actor, "global"] {
        let failures: i64 = connection
            .query_row(
                "SELECT failure_count FROM auth_rate_limits
                 WHERE purpose = ?1 AND bucket_key = ?2",
                params![purpose, bucket],
                |row| row.get(0),
            )
            .optional()
            .map_err(|error| error.to_string())?
            .unwrap_or(0)
            + 1;
        let delay = if failures >= 3 {
            5i64.saturating_mul(1i64 << (failures.saturating_sub(3).min(10) as u32))
                .min(900)
        } else {
            0
        };
        connection
            .execute(
                "INSERT INTO auth_rate_limits
                 (purpose, bucket_key, failure_count, next_allowed_at, updated_at)
                 VALUES (?1, ?2, ?3, ?4, ?5)
                 ON CONFLICT(purpose, bucket_key) DO UPDATE SET
                   failure_count = excluded.failure_count,
                   next_allowed_at = excluded.next_allowed_at,
                   updated_at = excluded.updated_at",
                params![purpose, bucket, failures, now + delay, now_text],
            )
            .map_err(|error| error.to_string())?;
    }
    Ok(())
}

fn clear_rate_limit(connection: &Connection, purpose: &str, actor: &str) -> Result<(), String> {
    connection
        .execute(
            "DELETE FROM auth_rate_limits
             WHERE purpose = ?1 AND bucket_key IN (?2, 'global')",
            params![purpose, actor],
        )
        .map_err(|error| error.to_string())?;
    Ok(())
}

fn unix_time() -> i64 {
    chrono::Utc::now().timestamp()
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::database::{open_and_migrate, test_support::IsolatedTestDatabase};

    struct TestDatabase(IsolatedTestDatabase);

    impl TestDatabase {
        fn new() -> Self {
            Self(IsolatedTestDatabase::new("auth").unwrap())
        }

        fn open(&self) -> Connection {
            open_and_migrate(self.0.path()).unwrap()
        }
    }

    fn bootstrap(connection: &mut Connection, auth: &AuthState) -> AuthResponse {
        bootstrap_admin(
            connection,
            auth,
            BootstrapAdminInput {
                username: "admin".to_string(),
                full_name: "Test Admin".to_string(),
                password: "correct horse battery".to_string(),
            },
        )
        .unwrap()
    }

    #[test]
    fn bootstrap_stores_only_argon2id_hashes_and_recovery_key_is_one_time() {
        let database = TestDatabase::new();
        let mut connection = database.open();
        let auth = AuthState::default();
        let result = bootstrap(&mut connection, &auth);
        let recovery_key = result.recovery_key.unwrap();
        assert_eq!(recovery_key.len(), 64);
        assert!(recovery_key
            .chars()
            .all(|character| character.is_ascii_hexdigit()));

        let password_hash: String = connection
            .query_row(
                "SELECT password_hash FROM users WHERE username = 'admin'",
                [],
                |row| row.get(0),
            )
            .unwrap();
        let recovery_hash: String = connection
            .query_row(
                "SELECT secret_hash FROM recovery_credentials WHERE id = 1",
                [],
                |row| row.get(0),
            )
            .unwrap();
        assert!(password_hash.starts_with("$argon2id$"));
        assert!(recovery_hash.starts_with("$argon2id$"));
        assert!(!recovery_hash.contains(&recovery_key));

        let recovery = recover_admin_password(
            &mut connection,
            RecoveryInput {
                username: "admin".to_string(),
                recovery_key: recovery_key.clone(),
                new_password: "new strong password".to_string(),
            },
        )
        .unwrap();
        assert_ne!(recovery.recovery_key, recovery_key);
        assert!(recover_admin_password(
            &mut connection,
            RecoveryInput {
                username: "admin".to_string(),
                recovery_key,
                new_password: "another strong password".to_string(),
            }
        )
        .is_err());
        assert!(login(
            &mut connection,
            &AuthState::default(),
            LoginInput {
                username: "admin".to_string(),
                password: "new strong password".to_string(),
            }
        )
        .is_ok());
    }

    #[test]
    fn bootstrap_rejects_weak_credentials_without_creating_an_account() {
        let database = TestDatabase::new();
        let mut connection = database.open();
        let auth = AuthState::default();
        let result = bootstrap_admin(
            &mut connection,
            &auth,
            BootstrapAdminInput {
                username: "admin".to_string(),
                full_name: "Test Admin".to_string(),
                password: "password".to_string(),
            },
        );

        assert!(result.is_err());
        let user_count: i64 = connection
            .query_row("SELECT COUNT(*) FROM users", [], |row| row.get(0))
            .unwrap();
        assert_eq!(user_count, 0);
        assert!(
            status(Some(&connection), &auth, "ready", None)
                .unwrap()
                .bootstrap_required
        );
    }

    #[test]
    fn login_rejects_unknown_wrong_and_inactive_accounts_without_authenticating() {
        let database = TestDatabase::new();
        let mut connection = database.open();
        let admin_auth = AuthState::default();
        bootstrap(&mut connection, &admin_auth);
        let manager = create_user(
            &mut connection,
            &admin_auth,
            CreateUserInput {
                username: "manager".to_string(),
                full_name: "Test Manager".to_string(),
                password: "manager password".to_string(),
                role_code: "MANAGER".to_string(),
            },
        )
        .unwrap();
        set_user_active(&mut connection, &admin_auth, &manager.id, false).unwrap();

        let login_auth = AuthState::default();
        for (username, password) in [
            ("missing-user", "some valid password"),
            ("admin", "incorrect password"),
            ("manager", "manager password"),
        ] {
            assert!(login(
                &mut connection,
                &login_auth,
                LoginInput {
                    username: username.to_string(),
                    password: password.to_string(),
                }
            )
            .is_err());
        }
        assert_eq!(login_auth.current_user_id().unwrap(), None);
    }

    #[test]
    fn logout_clears_session_and_records_the_security_event() {
        let database = TestDatabase::new();
        let mut connection = database.open();
        let auth = AuthState::default();
        bootstrap(&mut connection, &auth);

        logout(&connection, &auth).unwrap();

        assert_eq!(auth.current_user_id().unwrap(), None);
        assert!(require_permission(&connection, &auth, "users.read").is_err());
        let logout_events: i64 = connection
            .query_row(
                "SELECT COUNT(*) FROM audit_logs WHERE action = 'logout'",
                [],
                |row| row.get(0),
            )
            .unwrap();
        assert_eq!(logout_events, 1);
    }

    #[test]
    fn login_rate_limit_applies_progressive_delay_and_clears_after_success() {
        let database = TestDatabase::new();
        let mut connection = database.open();
        let auth = AuthState::default();
        bootstrap(&mut connection, &auth);
        auth.clear_session().unwrap();

        for _ in 0..3 {
            assert!(login(
                &mut connection,
                &auth,
                LoginInput {
                    username: "admin".to_string(),
                    password: "wrong password value".to_string(),
                }
            )
            .is_err());
        }
        let next_allowed: i64 = connection
            .query_row(
                "SELECT next_allowed_at FROM auth_rate_limits
                 WHERE purpose = 'login' AND bucket_key = 'username:admin'",
                [],
                |row| row.get(0),
            )
            .unwrap();
        assert!(next_allowed > unix_time());
        assert!(login(
            &mut connection,
            &auth,
            LoginInput {
                username: "admin".to_string(),
                password: "correct horse battery".to_string(),
            }
        )
        .is_err());

        connection
            .execute(
                "UPDATE auth_rate_limits SET next_allowed_at = 0 WHERE purpose = 'login'",
                [],
            )
            .unwrap();
        login(
            &mut connection,
            &auth,
            LoginInput {
                username: "admin".to_string(),
                password: "correct horse battery".to_string(),
            },
        )
        .unwrap();
        let remaining: i64 = connection
            .query_row(
                "SELECT COUNT(*) FROM auth_rate_limits WHERE purpose = 'login'",
                [],
                |row| row.get(0),
            )
            .unwrap();
        assert_eq!(remaining, 0);
    }

    #[test]
    fn role_permissions_are_enforced_by_backend_and_last_admin_is_protected() {
        let database = TestDatabase::new();
        let mut connection = database.open();
        let admin_auth = AuthState::default();
        let admin = bootstrap(&mut connection, &admin_auth);
        for permission in [
            "dashboard.read",
            "customers.read",
            "customers.write",
            "vehicles.read",
            "vehicles.write",
            "users.read",
            "users.manage",
            "backup.create",
            "backup.restore",
            "audit.read",
            "products.read",
            "products.write",
            "products.delete",
            "inventory.adjust",
            "inventory.reverse",
            "orders.read",
            "orders.write",
            "orders.mark_paid",
            "orders.unpay",
            "orders.cancel",
            "orders.delete_draft",
            "expenses.read",
            "expenses.write",
            "expenses.delete",
            "reports.pnl.read",
            "reports.read",
        ] {
            assert!(
                require_permission(&connection, &admin_auth, permission).is_ok(),
                "Admin should have {permission}"
            );
        }
        assert!(require_backup_restore(&connection, &admin_auth).is_ok());
        create_user(
            &mut connection,
            &admin_auth,
            CreateUserInput {
                username: "manager".to_string(),
                full_name: "Test Manager".to_string(),
                password: "manager password".to_string(),
                role_code: "MANAGER".to_string(),
            },
        )
        .unwrap();
        let employee = create_user(
            &mut connection,
            &admin_auth,
            CreateUserInput {
                username: "employee".to_string(),
                full_name: "Test Employee".to_string(),
                password: "employee password".to_string(),
                role_code: "EMPLOYEE".to_string(),
            },
        )
        .unwrap();
        let second_admin = create_user(
            &mut connection,
            &admin_auth,
            CreateUserInput {
                username: "admin-two".to_string(),
                full_name: "Second Admin".to_string(),
                password: "second admin password".to_string(),
                role_code: "ADMIN".to_string(),
            },
        )
        .unwrap();

        let manager_auth = AuthState::default();
        login(
            &mut connection,
            &manager_auth,
            LoginInput {
                username: "manager".to_string(),
                password: "manager password".to_string(),
            },
        )
        .unwrap();
        for permission in [
            "dashboard.read",
            "customers.read",
            "customers.write",
            "vehicles.read",
            "vehicles.write",
            "backup.create",
            "products.read",
            "products.write",
            "inventory.adjust",
            "inventory.reverse",
            "orders.read",
            "orders.write",
            "orders.mark_paid",
            "orders.unpay",
            "orders.cancel",
            "orders.delete_draft",
            "expenses.read",
            "expenses.write",
            "reports.read",
        ] {
            assert!(
                require_permission(&connection, &manager_auth, permission).is_ok(),
                "Manager should have {permission}"
            );
        }
        for permission in [
            "users.read",
            "users.manage",
            "backup.restore",
            "audit.read",
            "products.delete",
            "expenses.delete",
            "reports.pnl.read",
        ] {
            assert!(
                require_permission(&connection, &manager_auth, permission).is_err(),
                "Manager must not have {permission}"
            );
        }
        assert!(require_backup_restore(&connection, &manager_auth).is_err());

        let employee_auth = AuthState::default();
        login(
            &mut connection,
            &employee_auth,
            LoginInput {
                username: "employee".to_string(),
                password: "employee password".to_string(),
            },
        )
        .unwrap();
        for permission in [
            "dashboard.read",
            "customers.read",
            "customers.write",
            "vehicles.read",
            "vehicles.write",
            "products.read",
            "orders.read",
            "orders.write",
            "orders.mark_paid",
        ] {
            assert!(
                require_permission(&connection, &employee_auth, permission).is_ok(),
                "Employee should have {permission}"
            );
        }
        for permission in [
            "backup.create",
            "backup.restore",
            "users.read",
            "users.manage",
            "audit.read",
            "expenses.read",
            "products.write",
            "inventory.adjust",
            "orders.unpay",
            "reports.read",
        ] {
            assert!(
                require_permission(&connection, &employee_auth, permission).is_err(),
                "Employee must not have {permission}"
            );
        }
        assert!(require_backup_restore(&connection, &employee_auth).is_err());
        let users_before: i64 = connection
            .query_row("SELECT COUNT(*) FROM users", [], |row| row.get(0))
            .unwrap();
        assert!(create_user(
            &mut connection,
            &employee_auth,
            CreateUserInput {
                username: "unauthorized".to_string(),
                full_name: "Unauthorized User".to_string(),
                password: "valid password value".to_string(),
                role_code: "EMPLOYEE".to_string(),
            }
        )
        .is_err());
        let users_after: i64 = connection
            .query_row("SELECT COUNT(*) FROM users", [], |row| row.get(0))
            .unwrap();
        assert_eq!(users_before, users_after);

        set_user_active(&mut connection, &admin_auth, &admin.user.id, false).unwrap();
        let last_admin_auth = AuthState::default();
        login(
            &mut connection,
            &last_admin_auth,
            LoginInput {
                username: "admin-two".to_string(),
                password: "second admin password".to_string(),
            },
        )
        .unwrap();
        assert!(set_user_role(
            &mut connection,
            &last_admin_auth,
            &second_admin.id,
            "EMPLOYEE"
        )
        .is_err());
        assert!(
            set_user_active(&mut connection, &last_admin_auth, &second_admin.id, false).is_err()
        );
        assert!(employee.is_active);
    }

    #[test]
    fn bootstrap_cannot_implicitly_claim_legacy_accounts() {
        let database = TestDatabase::new();
        let mut connection = database.open();
        connection
            .execute(
                "INSERT INTO users
                 (id, username, password_hash, full_name, is_active, created_at, updated_at)
                 VALUES ('legacy', 'legacy', 'old-hash', 'Legacy User', 1, '2026-01-01', '2026-01-01')",
                [],
            )
            .unwrap();
        let result = bootstrap_admin(
            &mut connection,
            &AuthState::default(),
            BootstrapAdminInput {
                username: "admin".to_string(),
                full_name: "New Admin".to_string(),
                password: "correct horse battery".to_string(),
            },
        );
        assert!(result.is_err());
        let users: i64 = connection
            .query_row("SELECT COUNT(*) FROM users", [], |row| row.get(0))
            .unwrap();
        assert_eq!(users, 1);
    }

    #[test]
    fn migration_mapping_records_explicit_role_changes_and_retains_owner() {
        let database = TestDatabase::new();
        let mut connection = database.open();
        let auth = AuthState::default();
        let admin = bootstrap(&mut connection, &auth);
        connection
            .execute(
                "INSERT INTO users
                 (id, username, password_hash, full_name, is_active, created_at, updated_at)
                 VALUES ('legacy-owner', 'owner', 'legacy-hash', 'Legacy Owner', 1, '2026-01-01', '2026-01-01')",
                [],
            )
            .unwrap();
        connection
            .execute(
                "INSERT INTO user_roles (user_id, role_id)
                 VALUES ('legacy-owner', '00000000-0000-4000-8000-000000000010')",
                [],
            )
            .unwrap();

        set_user_role(&mut connection, &auth, "legacy-owner", "ADMIN").unwrap();
        let owner_count: i64 = connection
            .query_row(
                "SELECT COUNT(*) FROM user_roles ur JOIN roles r ON r.id = ur.role_id
                 WHERE ur.user_id = 'legacy-owner' AND r.role_code = 'OWNER'",
                [],
                |row| row.get(0),
            )
            .unwrap();
        let mapping_count: i64 = connection
            .query_row(
                "SELECT COUNT(*) FROM role_migration_map
                 WHERE user_id = 'legacy-owner' AND mapped_by = ?1",
                [&admin.user.id],
                |row| row.get(0),
            )
            .unwrap();
        assert_eq!(owner_count, 1);
        assert_eq!(mapping_count, 1);
    }
}
