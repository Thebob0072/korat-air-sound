use crate::auth;
use crate::domains::{
    CreateVehicleInput, CustomerProfile, UpdateVehicleInput, Vehicle, VehicleOrder,
    VehicleOrderItem, VehicleOrderProduct,
};
use rusqlite::{params, Connection, OptionalExtension};

fn map_error(error: rusqlite::Error) -> String {
    error.to_string()
}

fn decimal_string(hundredths: i64) -> String {
    format!("{}.{:02}", hundredths / 100, hundredths.abs() % 100)
}

fn load_customer(
    connection: &Connection,
    customer_id: Option<&str>,
) -> Result<Option<CustomerProfile>, String> {
    let Some(customer_id) = customer_id else {
        return Ok(None);
    };
    connection
        .query_row(
            "SELECT id, customer_code, name, phone FROM customers WHERE id = ?1",
            [customer_id],
            |row| {
                Ok(CustomerProfile {
                    id: row.get(0)?,
                    customer_code: row.get(1)?,
                    name: row.get(2)?,
                    phone: row.get(3)?,
                })
            },
        )
        .optional()
        .map_err(map_error)
}

pub fn load_orders(connection: &Connection, vehicle_id: &str) -> Result<Vec<VehicleOrder>, String> {
    let orders = {
        let mut statement = connection
            .prepare(
                "SELECT id, order_number, status, total_sat, due_date, created_at
                 FROM orders WHERE vehicle_id = ?1 ORDER BY created_at DESC",
            )
            .map_err(map_error)?;
        let rows = statement
            .query_map([vehicle_id], |row| {
                let total_sat: i64 = row.get(3)?;
                Ok((
                    row.get::<_, String>(0)?,
                    row.get::<_, String>(1)?,
                    row.get::<_, String>(2)?,
                    decimal_string(total_sat),
                    row.get::<_, Option<String>>(4)?,
                    row.get::<_, String>(5)?,
                ))
            })
            .map_err(map_error)?;
        rows.collect::<Result<Vec<_>, _>>().map_err(map_error)?
    };
    let mut result = Vec::with_capacity(orders.len());
    for (id, order_number, status, total_amount, due_date, created_at) in orders {
        let mut statement = connection
            .prepare(
                "SELECT oi.id, oi.custom_label, oi.quantity_hundredths,
                        oi.unit_price_sat, oi.subtotal_sat, p.product_name
                 FROM order_items oi
                 LEFT JOIN products p ON p.id = oi.product_id
                 WHERE oi.order_id = ?1
                 ORDER BY oi.created_at, oi.id",
            )
            .map_err(map_error)?;
        let rows = statement
            .query_map([&id], |row| {
                let quantity: i64 = row.get(2)?;
                let unit_price_sat: i64 = row.get(3)?;
                let subtotal_sat: i64 = row.get(4)?;
                let product_name: Option<String> = row.get(5)?;
                Ok(VehicleOrderItem {
                    id: row.get(0)?,
                    custom_label: row.get(1)?,
                    quantity: decimal_string(quantity),
                    unit_price: decimal_string(unit_price_sat),
                    subtotal_price: decimal_string(subtotal_sat),
                    product: product_name.map(|name| VehicleOrderProduct { name }),
                })
            })
            .map_err(map_error)?;
        let order_items = rows.collect::<Result<Vec<_>, _>>().map_err(map_error)?;
        result.push(VehicleOrder {
            id,
            order_number,
            status,
            total_amount,
            due_date,
            created_at,
            order_items,
        });
    }
    Ok(result)
}

fn load_vehicle(
    connection: &Connection,
    vehicle_id: &str,
    include_order_history: bool,
) -> Result<Option<Vehicle>, String> {
    let vehicle = connection
        .query_row(
            "SELECT id, customer_id, license_plate, province, brand, model, model_year
             FROM vehicles WHERE id = ?1",
            [vehicle_id],
            |row| {
                Ok((
                    row.get::<_, String>(0)?,
                    row.get::<_, Option<String>>(1)?,
                    row.get::<_, String>(2)?,
                    row.get::<_, String>(3)?,
                    row.get::<_, Option<String>>(4)?,
                    row.get::<_, Option<String>>(5)?,
                    row.get::<_, Option<i64>>(6)?,
                ))
            },
        )
        .optional()
        .map_err(map_error)?;
    let Some((id, customer_id, license_plate, province, brand, model, model_year)) = vehicle else {
        return Ok(None);
    };
    Ok(Some(Vehicle {
        customer: load_customer(connection, customer_id.as_deref())?,
        orders: if include_order_history {
            load_orders(connection, &id)?
        } else {
            Vec::new()
        },
        id,
        customer_id,
        license_plate,
        province,
        brand,
        model,
        model_year,
    }))
}

pub fn search(connection: &Connection, query: &str) -> Result<Vec<Vehicle>, String> {
    let query = query.trim();
    if query.is_empty() {
        return Ok(Vec::new());
    }
    let normalized = query
        .chars()
        .filter(|character| *character != ' ' && *character != '-')
        .flat_map(char::to_uppercase)
        .collect::<String>();
    let pattern = format!("%{normalized}%");
    let customer_pattern = format!("%{query}%");
    let ids = {
        let mut statement = connection
            .prepare(
                "SELECT v.id
                 FROM vehicles v
                 LEFT JOIN customers c ON c.id = v.customer_id
                 WHERE v.license_plate_normalized LIKE ?1
                    OR c.phone LIKE ?2
                    OR c.name LIKE ?2
                 ORDER BY v.license_plate LIMIT 10",
            )
            .map_err(map_error)?;
        let rows = statement
            .query_map(params![pattern, customer_pattern], |row| {
                row.get::<_, String>(0)
            })
            .map_err(map_error)?;
        rows.collect::<Result<Vec<_>, _>>().map_err(map_error)?
    };
    ids.iter()
        .map(|id| {
            load_vehicle(connection, id, false)?
                .ok_or_else(|| "vehicle disappeared during search".to_string())
        })
        .collect()
}

pub fn get(connection: &Connection, vehicle_id: &str) -> Result<Option<Vehicle>, String> {
    load_vehicle(connection, vehicle_id, true)
}

pub fn create(
    connection: &mut Connection,
    actor_id: &str,
    input: CreateVehicleInput,
) -> Result<Vehicle, String> {
    let license_plate = input.license_plate.trim().to_string();
    if license_plate.is_empty() {
        return Err("license plate is required".to_string());
    }
    let customer_id = input
        .customer_id
        .and_then(|value| (!value.trim().is_empty()).then(|| value.trim().to_string()));
    let province = input.province.unwrap_or_default().trim().to_string();
    let id = uuid::Uuid::new_v4().to_string();
    let now = chrono::Utc::now().to_rfc3339();
    let transaction = connection.transaction().map_err(map_error)?;
    transaction
        .execute(
            "INSERT INTO vehicles
             (id, customer_id, license_plate, province, brand, model, model_year, created_at, updated_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?8)",
            params![
                id,
                customer_id,
                license_plate,
                province,
                input.brand,
                input.model,
                input.model_year,
                now
            ],
        )
        .map_err(map_error)?;
    auth::audit(
        &transaction,
        Some(actor_id),
        "vehicle_created",
        "vehicle",
        Some(&id),
        None,
        None,
        None,
    )?;
    transaction.commit().map_err(map_error)?;
    load_vehicle(connection, &id, true)?
        .ok_or_else(|| "created vehicle could not be loaded".to_string())
}

pub fn update(
    connection: &mut Connection,
    actor_id: &str,
    vehicle_id: &str,
    input: UpdateVehicleInput,
) -> Result<Vehicle, String> {
    let license_plate = input.license_plate.trim().to_string();
    if license_plate.is_empty() {
        return Err("license plate is required".to_string());
    }
    let customer_id = input
        .customer_id
        .and_then(|value| (!value.trim().is_empty()).then(|| value.trim().to_string()));
    let province = input.province.unwrap_or_default().trim().to_string();
    let now = chrono::Utc::now().to_rfc3339();
    let transaction = connection.transaction().map_err(map_error)?;
    let changed = transaction
        .execute(
            "UPDATE vehicles
             SET customer_id = ?1, license_plate = ?2, province = ?3,
                 brand = ?4, model = ?5, model_year = ?6, updated_at = ?7
             WHERE id = ?8",
            params![
                customer_id,
                license_plate,
                province,
                input.brand,
                input.model,
                input.model_year,
                now,
                vehicle_id
            ],
        )
        .map_err(map_error)?;
    if changed == 0 {
        return Err("vehicle not found".to_string());
    }
    auth::audit(
        &transaction,
        Some(actor_id),
        "vehicle_updated",
        "vehicle",
        Some(vehicle_id),
        None,
        None,
        None,
    )?;
    transaction.commit().map_err(map_error)?;
    load_vehicle(connection, vehicle_id, true)?
        .ok_or_else(|| "updated vehicle could not be loaded".to_string())
}

pub fn link(
    connection: &mut Connection,
    actor_id: &str,
    vehicle_id: &str,
    customer_id: &str,
) -> Result<Vehicle, String> {
    let customer_id = customer_id.trim();
    if customer_id.is_empty() {
        return Err("customer id is required".to_string());
    }
    let transaction = connection.transaction().map_err(map_error)?;
    let changed = transaction
        .execute(
            "UPDATE vehicles SET customer_id = ?1, updated_at = ?2 WHERE id = ?3",
            params![customer_id, chrono::Utc::now().to_rfc3339(), vehicle_id],
        )
        .map_err(map_error)?;
    if changed == 0 {
        return Err("vehicle not found".to_string());
    }
    auth::audit(
        &transaction,
        Some(actor_id),
        "vehicle_linked",
        "vehicle",
        Some(vehicle_id),
        None,
        None,
        Some(customer_id),
    )?;
    transaction.commit().map_err(map_error)?;
    load_vehicle(connection, vehicle_id, true)?
        .ok_or_else(|| "linked vehicle could not be loaded".to_string())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::database::{open_and_migrate, test_support::IsolatedTestDatabase};

    #[test]
    fn vehicle_dto_serializes_optional_customer_in_camel_case() {
        let vehicle = Vehicle {
            id: "vehicle-1".to_string(),
            customer_id: None,
            license_plate: "AB-123".to_string(),
            province: String::new(),
            brand: None,
            model: None,
            model_year: None,
            customer: None,
            orders: Vec::new(),
        };
        let value = serde_json::to_value(vehicle).unwrap();
        assert_eq!(value["customerId"], serde_json::Value::Null);
        assert_eq!(value["licensePlate"], "AB-123");
        assert!(value["customer_id"].is_null());
    }

    #[test]
    fn vehicle_create_accepts_optional_customer_and_normalized_plate_guard() {
        let database = IsolatedTestDatabase::new("vehicle-create").unwrap();
        let mut connection = open_and_migrate(database.path()).unwrap();
        connection
            .execute(
                "INSERT INTO users
                 (id, username, password_hash, full_name, created_at, updated_at)
                 VALUES ('00000000-0000-4000-8000-000000000001', 'vehicle-test', 'test', 'Vehicle Test', '2026-01-01', '2026-01-01')",
                [],
            )
            .unwrap();
        let vehicle = create(
            &mut connection,
            "00000000-0000-4000-8000-000000000001",
            CreateVehicleInput {
                customer_id: None,
                license_plate: " AB-123 ".to_string(),
                province: None,
                brand: Some("Toyota".to_string()),
                model: Some("Corolla".to_string()),
                model_year: None,
            },
        )
        .unwrap();
        assert_eq!(vehicle.customer_id, None);
        assert_eq!(vehicle.license_plate, "AB-123");
        let updated = update(
            &mut connection,
            "00000000-0000-4000-8000-000000000001",
            &vehicle.id,
            UpdateVehicleInput {
                license_plate: "AB-123".to_string(),
                province: Some("Nakhon Ratchasima".to_string()),
                customer_id: None,
                brand: Some("Toyota".to_string()),
                model: Some("Camry".to_string()),
                model_year: Some(2020),
            },
        )
        .unwrap();
        assert_eq!(updated.model.as_deref(), Some("Camry"));
        assert_eq!(updated.model_year, Some(2020));
        assert!(create(
            &mut connection,
            "00000000-0000-4000-8000-000000000001",
            CreateVehicleInput {
                customer_id: None,
                license_plate: "ab 123".to_string(),
                province: None,
                brand: None,
                model: None,
                model_year: None,
            },
        )
        .is_err());
        drop(connection);
        drop(database);
    }
}
