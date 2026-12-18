import axios from 'axios';
import { invoke } from '@tauri-apps/api/core';
import type {
  Customer,
  Vehicle,
  Product,
  Order,
  OrderItem,
  CreateCustomerDto,
  UpdateCustomerDto,
  CreateVehicleDto,
  UpdateVehicleDto,
  CreateProductDto,
  AddOrderItemDto,
} from '@/types';

const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL ?? '/api',
  headers: { 'Content-Type': 'application/json' },
});

export const isTauriRuntime = () =>
  typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;

export class DesktopHttpBlockedError extends Error {
  constructor(method: string, url: string) {
    super(`Desktop HTTP is disabled until a local Tauri command exists: ${method.toUpperCase()} ${url}`);
    this.name = 'DesktopHttpBlockedError';
  }
}

export const assertLegacyHttpAllowed = (method: string, url: string) => {
  if (isTauriRuntime()) {
    throw new DesktopHttpBlockedError(method, url);
  }
};

api.interceptors.request.use((config) => {
  assertLegacyHttpAllowed(config.method ?? 'GET', config.url ?? '/');
  return config;
});

// ─── Customers ────────────────────────────────────────────────────────────────

export const searchCustomers = (q: string) =>
  isTauriRuntime()
    ? invoke<Customer[]>('search_customers', { query: q })
    : api.get<Customer[]>(`/customers/search?q=${encodeURIComponent(q)}`).then((r) => r.data);

export const getCustomer = (id: string) =>
  isTauriRuntime()
    ? invoke<Customer>('get_customer', { customerId: id })
    : api.get<Customer>(`/customers/${id}`).then((r) => r.data);

export const createCustomer = (data: CreateCustomerDto) =>
  isTauriRuntime()
    ? invoke<Customer>('create_customer', { input: data })
    : api.post<Customer>('/customers', data).then((r) => r.data);

export const updateCustomer = (id: string, data: UpdateCustomerDto) =>
  isTauriRuntime()
    ? invoke<Customer>('update_customer', { customerId: id, input: data })
    : Promise.reject(new Error('Customer updates are only available in the desktop runtime'));

// ─── Vehicles ────────────────────────────────────────────────────────────────

export const searchVehicles = (q: string) =>
  isTauriRuntime()
    ? invoke<Vehicle[]>('search_vehicles', { query: q })
    : api.get<Vehicle[]>(`/vehicles/search?q=${encodeURIComponent(q)}`).then((r) => r.data);

export const getVehicle = (id: string) =>
  isTauriRuntime()
    ? invoke<Vehicle>('get_vehicle', { vehicleId: id })
    : api.get<Vehicle>(`/vehicles/${id}`).then((r) => r.data);

export const createVehicle = (data: CreateVehicleDto) =>
  isTauriRuntime()
    ? invoke<Vehicle>('create_vehicle', { input: data })
    : api.post<Vehicle>('/vehicles', data).then((r) => r.data);

export const updateVehicle = (id: string, data: UpdateVehicleDto) =>
  isTauriRuntime()
    ? invoke<Vehicle>('update_vehicle', { vehicleId: id, input: data })
    : Promise.reject(new Error('Vehicle updates are only available in the desktop runtime'));

export const linkVehicleCustomer = (vehicleId: string, customerId: string) =>
  isTauriRuntime()
    ? invoke<Vehicle>('link_vehicle_customer', { vehicleId, customerId })
    : api.patch<Vehicle>(`/vehicles/${vehicleId}/link`, { customerId }).then((r) => r.data);

// ─── Products ────────────────────────────────────────────────────────────────

export const getProducts = (params?: { category?: string; q?: string }) =>
  api.get<Product[]>('/products', { params }).then((r) => r.data);

export const createProduct = (data: CreateProductDto) =>
  api.post<Product>('/products', data).then((r) => r.data);

export const updateProduct = (id: string, data: Partial<CreateProductDto>) =>
  api.put<Product>(`/products/${id}`, data).then((r) => r.data);

export const deleteProduct = (id: string) => api.delete(`/products/${id}`);

// ─── Orders ──────────────────────────────────────────────────────────────────

export interface SubmitBillItem {
  productId?: string;
  customLabel?: string;
  quantity: number;
  unitPrice?: number; // only for customLabel items
  technicianId?: string | null;
  technicianName?: string | null;
  metadata?: Record<string, unknown> | null;
}

export interface SubmitBillDto {
  vehicleId: string;
  items: SubmitBillItem[];
  discount?: number;
  credit?: boolean;
}

/** Atomic POS bill submission — backend re-fetches all product prices from DB */
export const submitBill = (dto: SubmitBillDto) =>
  api.post<Order>('/orders/submit', dto).then((r) => r.data);

export const getOrders = (params?: { status?: string }) =>
  api.get<Order[]>('/orders', { params }).then((r) => r.data);

export const getOrder = (id: string) =>
  api.get<Order>(`/orders/${id}`).then((r) => r.data);

export const createOrder = (vehicleId: string) =>
  api.post<Order>('/orders', { vehicleId }).then((r) => r.data);

export const updateOrderStatus = (id: string, status: string) =>
  api.patch<Order>(`/orders/${id}/status`, { status }).then((r) => r.data);

export const addOrderItem = (orderId: string, item: AddOrderItemDto) =>
  api.post<OrderItem>(`/orders/${orderId}/items`, item).then((r) => r.data);

export const removeOrderItem = (orderId: string, itemId: string) =>
  api.delete(`/orders/${orderId}/items/${itemId}`);

export const processPayment = (orderId: string) =>
  api.post<Order>(`/orders/${orderId}/pay`).then((r) => r.data);

export const unpayOrder = (orderId: string) =>
  api.post<Order>(`/orders/${orderId}/unpay`).then((r) => r.data);

// ─── Reports ───────────────────────────────────────────────────────────────────────────────

export interface ReportSummary {
  today:     { revenue: number; orders: number };
  thisMonth: { revenue: number; orders: number };
  thisYear:  { revenue: number; orders: number };
  allTime:   { revenue: number; orders: number };
  daily:     Array<{ date: string;  revenue: number; orders: number }>;
  monthly:   Array<{ month: string; revenue: number; orders: number }>;
  byCategory: Array<{ category: string; revenue: number; orders: number }>;
}

export const getReportSummary = (params?: { days?: number; months?: number }) =>
  api.get<ReportSummary>('/reports/summary', { params }).then((r) => r.data);

// ─── Customer list ────────────────────────────────────────────────────────────────────

export interface CustomerSummary {
  id: string;
  name: string | null;
  phone: string | null;
  createdAt: string;
  totalRevenue: number;
  totalOrders: number;
  vehicleCount: number;
  lastVisit: string | null;
  vehicles: Array<{
    id: string;
    licensePlate: string;
    brand: string | null;
    model: string | null;
    orders: Array<{
      id: string;
      orderNumber: string;
      totalAmount: string;
      createdAt: string;
      status: string;
    }>;
  }>;
}

export interface CustomerListResponse {
  customers: CustomerSummary[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

export const getCustomerList = (params?: { q?: string; page?: number; pageSize?: number }) => {
  if (!isTauriRuntime()) {
    return api.get<CustomerListResponse>('/customers', { params }).then((r) => r.data);
  }

  const page = params?.page ?? 1;
  const pageSize = params?.pageSize ?? 20;
  return invoke<CustomerListResponse>('get_customer_list', {
    query: params?.q,
    page,
    pageSize,
  });
};

export interface CustomerDetail {
  id: string;
  name: string | null;
  phone: string | null;
  createdAt: string;
  vehicles: Array<{
    id: string;
    licensePlate: string;
    brand: string | null;
    model: string | null;
    orders: Array<{
      id: string;
      orderNumber: string;
      status: string;
      totalAmount: string;
      dueDate: string | null;
      createdAt: string;
      orderItems: Array<{ id: string; customLabel: string | null; quantity: string; unitPrice: string; subtotalPrice: string; product: { name: string } | null }>;
    }>;
  }>;
}

export const getCustomerDetail = (id: string) =>
  isTauriRuntime()
    ? invoke<CustomerDetail>('get_customer_detail', { customerId: id })
    : api.get<CustomerDetail>(`/customers/${id}`).then((r) => r.data);

// ─── Expenses + P&L ──────────────────────────────────────────────────────────

export type ExpenseCategory =
  | 'SUPPLIES' | 'INVENTORY' | 'RENT' | 'SALARY' | 'UTILITIES'
  | 'EQUIPMENT' | 'INSURANCE' | 'MARKETING' | 'TAX' | 'OTHER';

export interface Expense {
  id:          string;
  category:    ExpenseCategory;
  description: string;
  amount:      string | number;
  date:        string;
  note?:       string | null;
  createdAt:   string;
}

export interface CreateExpenseDto {
  category:    ExpenseCategory;
  description: string;
  amount:      number;
  date:        string;
  note?:       string;
}

export interface PnlSummary {
  period:      { from: string; to: string };
  revenue:     { amount: number; orders: number };
  cogs:        { amount: number };
  grossProfit: { amount: number; margin: number };
  expenses:    { total: number; byCategory: { category: ExpenseCategory; amount: number }[] };
  netProfit:   { amount: number; margin: number };
}

export const getExpenses = (params?: { from?: string; to?: string }) =>
  api.get<Expense[]>('/expenses', { params }).then((r) => r.data);

export const createExpense = (dto: CreateExpenseDto) =>
  api.post<Expense>('/expenses', dto).then((r) => r.data);

export const deleteExpense = (id: string) => api.delete(`/expenses/${id}`);

export const getPnlSummary = (params?: { from?: string; to?: string }) =>
  api.get<PnlSummary>('/expenses/summary', { params }).then((r) => r.data);

// ─── Dashboard ────────────────────────────────────────────────────────────────

export interface DashboardData {
  revenue: {
    today:     { amount: number; orders: number };
    thisMonth: { amount: number; orders: number };
    thisYear:  { amount: number; orders: number };
  };
  active:  { orders: Order[]; count: number };
  credit:  { orders: Order[]; total: number; overdueCount: number };
  recentPaid: Order[];
  newCustomersMonth: number;
}

export const getDashboard = () =>
  api.get<DashboardData>('/dashboard').then((r) => r.data);
