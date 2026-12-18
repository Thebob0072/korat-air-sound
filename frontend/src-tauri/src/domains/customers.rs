use crate::auth;
use crate::domains::{
    CreateCustomerInput, Customer, CustomerDetail, CustomerDetailVehicle, CustomerListResponse,
    CustomerListVehicle, CustomerOrderSummary, CustomerSummary, CustomerVehicle,
    UpdateCustomerInput,
};
use rusqlite::{params, Connection, OptionalExtension};

fn map_error(error: rusqlite::Error) -> String {
    error.to_string()
}

fn trim_optional(value: Option<String>) -> Option<String> {
    value.and_then(|value| {
        let value = value.trim().to_string();
        (!value.is_empty()).then_some(value)
    })
}

fn decimal_string(hundredths: i64) -> String {
    format!("{}.{:02}", hundredths / 100, hundredths.abs() % 100)
}

fn load_customer_vehicles(
    connection: &Connection,
    customer_id: &str,
) -> Result<Vec<CustomerVehicle>, String> {
    let mut statement = connection
        .prepare(
            "SELECT id, customer_id, license_plate, province, brand, model, model_year
             FROM vehicles WHERE customer_id = ?1 ORDER BY license_plate",
        )
        .map_err(map_error)?;
    let rows = statement
        .query_map([customer_id], |row| {
            Ok(CustomerVehicle {
                id: row.get(0)?,
                customer_id: row.get(1)?,
                license_plate: row.get(2)?,
                province: row.get(3)?,
                brand: row.get(4)?,
                model: row.get(5)?,
                model_year: row.get(6)?,
            })
        })
        .map_err(map_error)?;
    rows.collect::<Result<Vec<_>, _>>().map_err(map_error)
}

fn load_customer(connection: &Connection, customer_id: &str) -> Result<Option<Customer>, String> {
    let customer = connection
        .query_row(
            "SELECT id, customer_code, customer_type, name, tax_id, phone, email,
                    billing_address, tax_address, tax_branch_code, created_at
             FROM customers WHERE id = ?1",
            [customer_id],
            |row| {
                Ok((
                    row.get::<_, String>(0)?,
                    row.get::<_, String>(1)?,
                    row.get::<_, String>(2)?,
                    row.get::<_, Option<String>>(3)?,
                    row.get::<_, Option<String>>(4)?,
                    row.get::<_, Option<String>>(5)?,
                    row.get::<_, Option<String>>(6)?,
                    row.get::<_, Option<String>>(7)?,
                    row.get::<_, Option<String>>(8)?,
                    row.get::<_, Option<String>>(9)?,
                    row.get::<_, String>(10)?,
                ))
            },
        )
        .optional()
        .map_err(map_error)?;
    let Some((
        id,
        customer_code,
        customer_type,
        name,
        tax_id,
        phone,
        email,
        billing_address,
        tax_address,
        tax_branch_code,
        created_at,
    )) = customer
    else {
        return Ok(None);
    };

    Ok(Some(Customer {
        vehicles: load_customer_vehicles(connection, &id)?,
        id,
        customer_code,
        customer_type,
        name,
        tax_id,
        phone,
        email,
        billing_address,
        tax_address,
        tax_branch_code,
        created_at,
    }))
}

pub fn search(connection: &Connection, query: &str) -> Result<Vec<Customer>, String> {
    let query = query.trim();
    if query.is_empty() {
        return Ok(Vec::new());
    }
    let pattern = format!("%{query}%");
    let ids = {
        let mut statement = connection
            .prepare(
                "SELECT id FROM customers
                 WHERE name LIKE ?1 OR phone LIKE ?1
                 ORDER BY created_at DESC LIMIT 10",
            )
            .map_err(map_error)?;
        let rows = statement
            .query_map([pattern], |row| row.get::<_, String>(0))
            .map_err(map_error)?;
        rows.collect::<Result<Vec<_>, _>>().map_err(map_error)?
    };
    ids.iter()
        .map(|id| {
            load_customer(connection, id)?
                .ok_or_else(|| "customer disappeared during search".to_string())
        })
        .collect()
}

pub fn get(connection: &Connection, customer_id: &str) -> Result<Option<Customer>, String> {
    load_customer(connection, customer_id)
}

pub fn list(
    connection: &Connection,
    query: Option<&str>,
    page: i64,
    page_size: i64,
) -> Result<CustomerListResponse, String> {
    let page = page.max(1);
    let page_size = page_size.clamp(1, 100);
    let query = query.unwrap_or_default().trim();
    let pattern = format!("%{query}%");
    let total: i64 = connection
        .query_row(
            "SELECT COUNT(*) FROM customers
             WHERE ?1 = '' OR name LIKE ?2 OR phone LIKE ?2",
            params![query, pattern],
            |row| row.get(0),
        )
        .map_err(map_error)?;
    let customers = {
        let mut statement = connection
            .prepare(
                "SELECT id, name, phone, created_at
                 FROM customers
                 WHERE ?1 = '' OR name LIKE ?2 OR phone LIKE ?2
                 ORDER BY created_at DESC LIMIT ?3 OFFSET ?4",
            )
            .map_err(map_error)?;
        let rows = statement
            .query_map(
                params![query, pattern, page_size, (page - 1) * page_size],
                |row| {
                    Ok((
                        row.get::<_, String>(0)?,
                        row.get::<_, Option<String>>(1)?,
                        row.get::<_, Option<String>>(2)?,
                        row.get::<_, String>(3)?,
                    ))
                },
            )
            .map_err(map_error)?;
        rows.collect::<Result<Vec<_>, _>>().map_err(map_error)?
    };

    let mut summaries = Vec::with_capacity(customers.len());
    for (id, name, phone, created_at) in customers {
        let (paid_orders, revenue_sat, last_visit): (i64, i64, Option<String>) = connection
            .query_row(
                "SELECT COUNT(*), COALESCE(SUM(o.total_sat), 0), MAX(o.created_at)
                 FROM orders o
                 JOIN vehicles v ON v.id = o.vehicle_id
                 WHERE v.customer_id = ?1 AND o.status = 'Paid'",
                [&id],
                |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?)),
            )
            .map_err(map_error)?;
        let vehicle_ids = {
            let mut statement = connection
                .prepare(
                    "SELECT id, license_plate, brand, model
                     FROM vehicles WHERE customer_id = ?1 ORDER BY license_plate",
                )
                .map_err(map_error)?;
            let rows = statement
                .query_map([&id], |row| {
                    Ok((
                        row.get::<_, String>(0)?,
                        row.get::<_, String>(1)?,
                        row.get::<_, Option<String>>(2)?,
                        row.get::<_, Option<String>>(3)?,
                    ))
                })
                .map_err(map_error)?;
            rows.collect::<Result<Vec<_>, _>>().map_err(map_error)?
        };
        let mut vehicles = Vec::with_capacity(vehicle_ids.len());
        for (vehicle_id, license_plate, brand, model) in vehicle_ids {
            let mut statement = connection
                .prepare(
                    "SELECT id, order_number, total_sat, created_at, status
                     FROM orders
                     WHERE vehicle_id = ?1 AND status = 'Paid'
                     ORDER BY created_at DESC",
                )
                .map_err(map_error)?;
            let rows = statement
                .query_map([&vehicle_id], |row| {
                    let total_sat: i64 = row.get(2)?;
                    Ok(CustomerOrderSummary {
                        id: row.get(0)?,
                        order_number: row.get(1)?,
                        total_amount: decimal_string(total_sat),
                        created_at: row.get(3)?,
                        status: row.get(4)?,
                    })
                })
                .map_err(map_error)?;
            vehicles.push(CustomerListVehicle {
                id: vehicle_id,
                license_plate,
                brand,
                model,
                orders: rows.collect::<Result<Vec<_>, _>>().map_err(map_error)?,
            });
        }
        summaries.push(CustomerSummary {
            id,
            name,
            phone,
            created_at,
            total_revenue: revenue_sat as f64 / 100.0,
            total_orders: paid_orders,
            vehicle_count: vehicles.len() as i64,
            last_visit,
            vehicles,
        });
    }

    Ok(CustomerListResponse {
        customers: summaries,
        total,
        page,
        page_size,
        total_pages: if total == 0 {
            0
        } else {
            (total + page_size - 1) / page_size
        },
    })
}

pub fn detail(
    connection: &Connection,
    customer_id: &str,
) -> Result<Option<CustomerDetail>, String> {
    let customer = connection
        .query_row(
            "SELECT id, name, phone, created_at FROM customers WHERE id = ?1",
            [customer_id],
            |row| {
                Ok((
                    row.get::<_, String>(0)?,
                    row.get::<_, Option<String>>(1)?,
                    row.get::<_, Option<String>>(2)?,
                    row.get::<_, String>(3)?,
                ))
            },
        )
        .optional()
        .map_err(map_error)?;
    let Some((id, name, phone, created_at)) = customer else {
        return Ok(None);
    };
    let vehicle_rows = {
        let mut statement = connection
            .prepare(
                "SELECT id, license_plate, brand, model
                 FROM vehicles WHERE customer_id = ?1 ORDER BY license_plate",
            )
            .map_err(map_error)?;
        let rows = statement
            .query_map([&id], |row| {
                Ok((
                    row.get::<_, String>(0)?,
                    row.get::<_, String>(1)?,
                    row.get::<_, Option<String>>(2)?,
                    row.get::<_, Option<String>>(3)?,
                ))
            })
            .map_err(map_error)?;
        rows.collect::<Result<Vec<_>, _>>().map_err(map_error)?
    };
    let mut vehicles = Vec::with_capacity(vehicle_rows.len());
    for (vehicle_id, license_plate, brand, model) in vehicle_rows {
        vehicles.push(CustomerDetailVehicle {
            orders: crate::domains::vehicles::load_orders(connection, &vehicle_id)?,
            id: vehicle_id,
            license_plate,
            brand,
            model,
        });
    }
    Ok(Some(CustomerDetail {
        id,
        name,
        phone,
        created_at,
        vehicles,
    }))
}

pub fn create(
    connection: &mut Connection,
    actor_id: &str,
    input: CreateCustomerInput,
) -> Result<Customer, String> {
    let name = trim_optional(input.name);
    let phone = trim_optional(input.phone);
    if name.is_none() && phone.is_none() {
        return Err("customer name or phone is required".to_string());
    }
    let id = uuid::Uuid::new_v4().to_string();
    let customer_code = format!(
        "CUS-{}",
        uuid::Uuid::new_v4().simple().to_string()[..8].to_uppercase()
    );
    let now = chrono::Utc::now().to_rfc3339();
    let transaction = connection.transaction().map_err(map_error)?;
    transaction
        .execute(
            "INSERT INTO customers
             (id, customer_code, customer_type, name, phone, created_at, updated_at)
             VALUES (?1, ?2, 'individual', ?3, ?4, ?5, ?5)",
            params![id, customer_code, name, phone, now],
        )
        .map_err(map_error)?;
    auth::audit(
        &transaction,
        Some(actor_id),
        "customer_created",
        "customer",
        Some(&id),
        None,
        None,
        None,
    )?;
    transaction.commit().map_err(map_error)?;
    load_customer(connection, &id)?
        .ok_or_else(|| "created customer could not be loaded".to_string())
}

pub fn update(
    connection: &mut Connection,
    actor_id: &str,
    customer_id: &str,
    input: UpdateCustomerInput,
) -> Result<Customer, String> {
    let name = trim_optional(input.name);
    let phone = trim_optional(input.phone);
    if name.is_none() && phone.is_none() {
        return Err("customer name or phone is required".to_string());
    }
    let now = chrono::Utc::now().to_rfc3339();
    let transaction = connection.transaction().map_err(map_error)?;
    let changed = transaction
        .execute(
            "UPDATE customers
             SET name = COALESCE(?1, name), phone = COALESCE(?2, phone), updated_at = ?3
             WHERE id = ?4",
            params![name, phone, now, customer_id],
        )
        .map_err(map_error)?;
    if changed == 0 {
        return Err("customer not found".to_string());
    }
    auth::audit(
        &transaction,
        Some(actor_id),
        "customer_updated",
        "customer",
        Some(customer_id),
        None,
        None,
        None,
    )?;
    transaction.commit().map_err(map_error)?;
    load_customer(connection, customer_id)?
        .ok_or_else(|| "updated customer could not be loaded".to_string())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::database::{open_and_migrate, test_support::IsolatedTestDatabase};
    use serde_json::json;

    #[test]
    fn customer_dto_uses_camel_case_and_preserves_optional_legacy_fields() {
        let customer = Customer {
            id: "customer-1".to_string(),
            customer_code: "CUS-1".to_string(),
            customer_type: "individual".to_string(),
            name: None,
            tax_id: None,
            phone: Some("555-0100".to_string()),
            email: None,
            billing_address: None,
            tax_address: None,
            tax_branch_code: None,
            created_at: "2026-01-01".to_string(),
            vehicles: Vec::new(),
        };
        let value = serde_json::to_value(customer).unwrap();
        assert_eq!(value["customerCode"], "CUS-1");
        assert_eq!(value["createdAt"], "2026-01-01");
        assert!(value["customer_code"].is_null());
        assert!(value["name"].is_null());
        assert_eq!(value["vehicles"], json!([]));
    }

    #[test]
    fn customer_create_allows_phone_only_and_rejects_empty_identity() {
        let database = IsolatedTestDatabase::new("customer-create").unwrap();
        let mut connection = open_and_migrate(database.path()).unwrap();
        connection
            .execute(
                "INSERT INTO users
                 (id, username, password_hash, full_name, created_at, updated_at)
                 VALUES ('00000000-0000-4000-8000-000000000001', 'customer-test', 'test', 'Customer Test', '2026-01-01', '2026-01-01')",
                [],
            )
            .unwrap();
        let customer = create(
            &mut connection,
            "00000000-0000-4000-8000-000000000001",
            CreateCustomerInput {
                name: None,
                phone: Some(" 555-0100 ".to_string()),
            },
        )
        .unwrap();
        assert_eq!(customer.name, None);
        assert_eq!(customer.phone.as_deref(), Some("555-0100"));
        let updated = update(
            &mut connection,
            "00000000-0000-4000-8000-000000000001",
            &customer.id,
            UpdateCustomerInput {
                name: Some("Phone Customer".to_string()),
                phone: None,
            },
        )
        .unwrap();
        assert_eq!(updated.name.as_deref(), Some("Phone Customer"));
        assert_eq!(updated.phone.as_deref(), Some("555-0100"));
        assert!(create(
            &mut connection,
            "00000000-0000-4000-8000-000000000001",
            CreateCustomerInput {
                name: Some(" ".to_string()),
                phone: None,
            },
        )
        .is_err());
        assert!(create(
            &mut connection,
            "00000000-0000-4000-8000-000000000001",
            CreateCustomerInput {
                name: Some("Duplicate".to_string()),
                phone: Some("555 0100".to_string()),
            },
        )
        .is_err());
        drop(connection);
        drop(database);
    }

    #[test]
    fn customer_list_and_detail_include_paid_totals_and_order_history() {
        let database = IsolatedTestDatabase::new("customer-history").unwrap();
        let mut connection = open_and_migrate(database.path()).unwrap();
        let actor_id = "00000000-0000-4000-8000-000000000001";
        connection
            .execute(
                "INSERT INTO users
                 (id, username, password_hash, full_name, created_at, updated_at)
                 VALUES (?1, 'customer-history-test', 'test', 'Customer Test', '2026-01-01', '2026-01-01')",
                [actor_id],
            )
            .unwrap();
        let customer = create(
            &mut connection,
            actor_id,
            CreateCustomerInput {
                name: Some("History Customer".to_string()),
                phone: None,
            },
        )
        .unwrap();
        let vehicle = crate::domains::vehicles::create(
            &mut connection,
            actor_id,
            crate::domains::CreateVehicleInput {
                customer_id: Some(customer.id.clone()),
                license_plate: "HIS-123".to_string(),
                province: Some("Nakhon Ratchasima".to_string()),
                brand: None,
                model: None,
                model_year: None,
            },
        )
        .unwrap();
        connection
            .execute(
                "INSERT INTO orders
                 (id, order_number, vehicle_id, status, subtotal_sat, discount_sat,
                  total_sat, created_by, created_at, updated_at)
                 VALUES ('order-1', 'ORD-1', ?1, 'Paid', 12345, 0, 12345, ?2, '2026-01-02', '2026-01-02')",
                params![vehicle.id, actor_id],
            )
            .unwrap();

        let page = list(&connection, Some("History"), 1, 20).unwrap();
        assert_eq!(page.total, 1);
        assert_eq!(page.customers[0].total_revenue, 123.45);
        assert_eq!(page.customers[0].total_orders, 1);
        assert_eq!(
            page.customers[0].vehicles[0].orders[0].total_amount,
            "123.45"
        );

        let detail = detail(&connection, &customer.id).unwrap().unwrap();
        assert_eq!(detail.vehicles[0].orders[0].order_number, "ORD-1");
        drop(connection);
        drop(database);
    }
}
