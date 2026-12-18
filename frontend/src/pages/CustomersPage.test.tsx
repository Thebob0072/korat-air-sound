import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import CustomersPage from '@/pages/CustomersPage';
import type { CustomerListResponse, CustomerSummary } from '@/lib/api';
import type { Customer } from '@/types';

vi.mock('@/lib/api', () => ({
  createCustomer: vi.fn(),
  getCustomerList: vi.fn(),
}));

import { createCustomer, getCustomerList } from '@/lib/api';

const createdCustomer: Customer = {
  id: 'customer-1',
  name: 'ลูกค้าทดสอบ Desktop',
  phone: '0800000000',
  createdAt: '2026-06-05T00:00:00.000Z',
};

const customerSummary: CustomerSummary = {
  ...createdCustomer,
  totalRevenue: 0,
  totalOrders: 0,
  vehicleCount: 0,
  lastVisit: null,
  vehicles: [],
};

function customerResponse(customers: CustomerSummary[]): CustomerListResponse {
  return {
    customers,
    total: customers.length,
    page: 1,
    pageSize: 20,
    totalPages: 1,
  };
}

function renderPage() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>
        <CustomersPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('CustomersPage', () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it('creates a customer and shows the record after refreshing the list', async () => {
    const user = userEvent.setup();
    vi.mocked(getCustomerList).mockImplementation((params) =>
      Promise.resolve(customerResponse(params?.q ? [customerSummary] : [])),
    );
    vi.mocked(createCustomer).mockResolvedValue(createdCustomer);
    renderPage();

    await user.click(await screen.findByRole('button', { name: 'เพิ่มลูกค้า' }));
    await user.type(screen.getByLabelText('ชื่อลูกค้า *'), 'ลูกค้าทดสอบ Desktop');
    await user.type(screen.getByLabelText('เบอร์โทรศัพท์'), '0800000000');
    await user.click(screen.getByRole('button', { name: 'บันทึกลูกค้า' }));

    await waitFor(() => {
      expect(createCustomer).toHaveBeenCalledWith({
        name: 'ลูกค้าทดสอบ Desktop',
        phone: '0800000000',
      }, expect.any(Object));
    });
    await waitFor(() => {
      expect(screen.getAllByText('ลูกค้าทดสอบ Desktop')).toHaveLength(2);
    });
  });
});
