pub mod customers;
pub mod vehicles;

use serde::{Deserialize, Serialize};

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Customer {
    pub id: String,
    pub customer_code: String,
    pub customer_type: String,
    pub name: Option<String>,
    pub tax_id: Option<String>,
    pub phone: Option<String>,
    pub email: Option<String>,
    pub billing_address: Option<String>,
    pub tax_address: Option<String>,
    pub tax_branch_code: Option<String>,
    pub created_at: String,
    pub vehicles: Vec<CustomerVehicle>,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CustomerVehicle {
    pub id: String,
    pub customer_id: Option<String>,
    pub license_plate: String,
    pub province: String,
    pub brand: Option<String>,
    pub model: Option<String>,
    pub model_year: Option<i64>,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CustomerListResponse {
    pub customers: Vec<CustomerSummary>,
    pub total: i64,
    pub page: i64,
    pub page_size: i64,
    pub total_pages: i64,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CustomerSummary {
    pub id: String,
    pub name: Option<String>,
    pub phone: Option<String>,
    pub created_at: String,
    pub total_revenue: f64,
    pub total_orders: i64,
    pub vehicle_count: i64,
    pub last_visit: Option<String>,
    pub vehicles: Vec<CustomerListVehicle>,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CustomerListVehicle {
    pub id: String,
    pub license_plate: String,
    pub brand: Option<String>,
    pub model: Option<String>,
    pub orders: Vec<CustomerOrderSummary>,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CustomerOrderSummary {
    pub id: String,
    pub order_number: String,
    pub total_amount: String,
    pub created_at: String,
    pub status: String,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CustomerDetail {
    pub id: String,
    pub name: Option<String>,
    pub phone: Option<String>,
    pub created_at: String,
    pub vehicles: Vec<CustomerDetailVehicle>,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CustomerDetailVehicle {
    pub id: String,
    pub license_plate: String,
    pub brand: Option<String>,
    pub model: Option<String>,
    pub orders: Vec<VehicleOrder>,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Vehicle {
    pub id: String,
    pub customer_id: Option<String>,
    pub license_plate: String,
    pub province: String,
    pub brand: Option<String>,
    pub model: Option<String>,
    pub model_year: Option<i64>,
    pub customer: Option<CustomerProfile>,
    pub orders: Vec<VehicleOrder>,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CustomerProfile {
    pub id: String,
    pub customer_code: String,
    pub name: Option<String>,
    pub phone: Option<String>,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct VehicleOrder {
    pub id: String,
    pub order_number: String,
    pub status: String,
    pub total_amount: String,
    pub due_date: Option<String>,
    pub created_at: String,
    pub order_items: Vec<VehicleOrderItem>,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct VehicleOrderItem {
    pub id: String,
    pub custom_label: Option<String>,
    pub quantity: String,
    pub unit_price: String,
    pub subtotal_price: String,
    pub product: Option<VehicleOrderProduct>,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct VehicleOrderProduct {
    pub name: String,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CreateCustomerInput {
    pub name: Option<String>,
    pub phone: Option<String>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateCustomerInput {
    pub name: Option<String>,
    pub phone: Option<String>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CreateVehicleInput {
    pub customer_id: Option<String>,
    pub license_plate: String,
    pub province: Option<String>,
    pub brand: Option<String>,
    pub model: Option<String>,
    pub model_year: Option<i64>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateVehicleInput {
    pub license_plate: String,
    pub province: Option<String>,
    pub customer_id: Option<String>,
    pub brand: Option<String>,
    pub model: Option<String>,
    pub model_year: Option<i64>,
}
