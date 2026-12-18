import { useState, useCallback } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Loader2, Search, Car, Phone, UserRound, ChevronRight, AlertCircle, RefreshCw, X } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { createCustomer, getCustomerList } from '@/lib/api';
import { formatCurrency, formatDate } from '@/lib/utils';
import { Pagination, PageSizeSelector } from '@/components/ui/pagination';
import { type PageSize } from '@/hooks/usePagination';
import type { CreateCustomerDto, Customer } from '@/types';

// ── Main Page ─────────────────────────────────────────────────────────────────

export default function CustomersPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [search, setSearch]     = useState('');
  const [query,  setQuery]      = useState('');
  const [apiPage, setApiPage]   = useState(1);
  const [pageSize, setPageSize] = useState<PageSize>(20);
  const [createOpen, setCreateOpen] = useState(false);
  const [newName, setNewName] = useState('');
  const [newPhone, setNewPhone] = useState('');

  const createMutation = useMutation<Customer, unknown, CreateCustomerDto>({
    mutationFn: createCustomer,
    onSuccess: async () => {
      const createdName = newName.trim();
      setSearch(createdName);
      setQuery(createdName);
      setApiPage(1);
      setCreateOpen(false);
      setNewName('');
      setNewPhone('');
      await queryClient.invalidateQueries({ queryKey: ['customers'] });
    },
  });

  const { data, isPending, isError } = useQuery({
    queryKey: ['customers', 'list', query, apiPage, pageSize],
    queryFn: () => getCustomerList({ q: query, page: apiPage, pageSize }),
    placeholderData: (prev) => prev,
    retry: 1,
  });

  const customers = data?.customers ?? [];
  const total     = data?.total ?? 0;
  const totalPages = data?.totalPages ?? 1;

  const handleSearch = useCallback(() => {
    setQuery(search.trim());
    setApiPage(1);
  }, [search]);

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-[22px] font-black text-[#111110] tracking-tight">ลูกค้า</h1>
          <p className="text-[13px] text-[#9E9C99] mt-0.5">ข้อมูลลูกค้าและประวัติการใช้บริการ</p>
        </div>
        <button
          type="button"
          onClick={() => setCreateOpen(true)}
          className="h-10 px-4 bg-[#3B3A36] hover:opacity-90 text-white text-sm font-semibold rounded-xl transition-colors shrink-0"
        >
          เพิ่มลูกค้า
        </button>
      </div>

      {/* Toolbar: search + count + size */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex items-center gap-2 w-full max-w-md">
          <div className="relative flex-1 min-w-0">
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-[#878681] pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && handleSearch()}
              placeholder="ค้นหาชื่อหรือเบอร์โทร..."
              className="w-full h-11 pl-10 pr-3 text-sm font-medium text-[#2D2D2D] bg-white rounded-xl border border-[#E5E5E3] focus:outline-none focus:ring-2 focus:ring-[#3B3A36]/15 transition-all placeholder:text-[#C0BEBA] placeholder:font-normal"
            />
          </div>
          <button
            onClick={handleSearch}
            className="h-10 px-5 bg-[#3B3A36] hover:opacity-90 text-white text-sm font-semibold rounded-xl transition-colors shrink-0"
          >
            ค้นหา
          </button>
        </div>

        {!isPending && !isError && (
          <div className="flex items-center gap-2 ml-auto">
            <p className="text-sm text-[#878681]">
              <span className="font-semibold text-[#2D2D2D]">{total.toLocaleString()}</span> คน
            </p>
            <div className="hidden lg:block">
              <PageSizeSelector pageSize={pageSize} onPageSizeChange={(s) => { setPageSize(s); setApiPage(1); }} />
            </div>
          </div>
        )}
      </div>

      {/* Table */}
      {isPending ? (
        <div className="flex items-center justify-center py-16">
          <Loader2 className="h-6 w-6 animate-spin text-[#878681]" />
        </div>
      ) : isError ? (
        <div className="flex flex-col items-center justify-center py-20 gap-4">
          <div className="w-12 h-12 rounded-2xl bg-red-50 flex items-center justify-center">
            <AlertCircle className="h-6 w-6 text-red-400" strokeWidth={1.5} />
          </div>
          <div className="text-center">
            <p className="text-sm font-semibold text-[#2D2D2D]">เชื่อมต่อ backend ไม่ได้</p>
            <p className="text-xs text-[#9B9894] mt-1">ตรวจสอบว่า backend กำลังทำงานอยู่</p>
          </div>
          <button
            onClick={() => queryClient.refetchQueries({ queryKey: ['customers'] })}
            className="flex items-center gap-2 px-4 py-2 bg-[#3B3A36] hover:opacity-90 text-white text-sm font-medium rounded-xl transition-all"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            ลองใหม่
          </button>
        </div>
      ) : (
        <>
          {/* ── Mobile/tablet cards (hidden on lg+) ──────────────────────── */}
          <div className="lg:hidden bg-white rounded-[20px] border border-[#E5E5E3] overflow-hidden shadow-[0_2px_12px_rgb(0,0,0,0.04)]">
            {customers.length === 0 ? (
              <p className="py-16 text-center text-sm text-[#878681]">
                {query ? `ไม่พบลูกค้า "${query}"` : 'ยังไม่มีข้อมูลลูกค้า'}
              </p>
            ) : (
              <div className="divide-y divide-[#F0EDE8]">
                {customers.map((c) => (
                  <button
                    key={c.id}
                    onClick={() => navigate(`/customers/${c.id}`)}
                    className="w-full text-left px-4 py-3.5 active:bg-[#F7F5F2] transition-colors flex items-center gap-3"
                  >
                    <div className="h-10 w-10 rounded-xl bg-[#F0EDE8] flex items-center justify-center shrink-0">
                      <UserRound className="h-5 w-5 text-[#878681]" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-semibold text-[#2D2D2D] truncate">
                        {c.name ?? <span className="text-[#C0BEBA] italic font-normal text-xs">ไม่มีชื่อ</span>}
                      </p>
                      <div className="flex items-center gap-1.5 mt-0.5 flex-wrap">
                        {c.phone && (
                          <span className="text-xs text-[#878681] font-mono">{c.phone}</span>
                        )}
                        {c.phone && (c.vehicleCount > 0 || c.totalOrders > 0) && (
                          <span className="text-[#D8D5D0] text-xs">·</span>
                        )}
                        {c.vehicleCount > 0 && (
                          <span className="inline-flex items-center gap-0.5 text-xs text-[#878681]">
                            <Car className="h-3 w-3" />{c.vehicleCount}
                          </span>
                        )}
                        {c.totalOrders > 0 && (
                          <span className="text-xs text-[#878681]">{c.totalOrders} งาน</span>
                        )}
                        {c.totalRevenue > 0 && (
                          <span className="text-xs font-mono text-[#878681]">{formatCurrency(c.totalRevenue)}</span>
                        )}
                      </div>
                    </div>
                    <ChevronRight className="h-4 w-4 text-[#C0BEBA] shrink-0" />
                  </button>
                ))}
              </div>
            )}
            <div className="px-4 pb-4">
              <Pagination
                total={total}
                page={apiPage}
                pageSize={pageSize}
                totalPages={totalPages}
                onPageChange={(p) => setApiPage(p)}
                onPageSizeChange={(s) => { setPageSize(s); setApiPage(1); }}
              />
            </div>
          </div>

          {/* ── Desktop table (hidden below lg) ──────────────────────────── */}
          <div className="hidden lg:block bg-white rounded-[20px] border border-[#E5E5E3] overflow-hidden shadow-[0_2px_12px_rgb(0,0,0,0.04)]">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[620px] text-sm">
                <thead className="bg-[#FAF9F7]">
                  <tr className="border-b border-[#E5E5E3]">
                    <th className="text-left px-5 py-3.5 text-xs font-semibold text-[#9B9894] tracking-wide">ลูกค้า</th>
                    <th className="text-left px-5 py-3.5 text-xs font-semibold text-[#9B9894] tracking-wide">เบอร์โทร</th>
                    <th className="text-center px-4 py-3.5 text-xs font-semibold text-[#9B9894] tracking-wide">รถ</th>
                    <th className="text-center px-4 py-3.5 text-xs font-semibold text-[#9B9894] tracking-wide">งาน</th>
                    <th className="text-right px-5 py-3.5 text-xs font-semibold text-[#9B9894] tracking-wide">ยอดรวม</th>
                    <th className="text-right px-5 py-3.5 text-xs font-semibold text-[#9B9894] tracking-wide">ล่าสุด</th>
                  </tr>
                </thead>
                <tbody>
                  {customers.map((c) => (
                    <tr
                      key={c.id}
                      className="border-b border-[#F0EDE8] last:border-0 cursor-pointer hover:bg-[#F7F5F2] transition-colors"
                      onClick={() => navigate(`/customers/${c.id}`)}
                    >
                      <td className="px-5 py-4">
                        <div className="flex items-center gap-2.5">
                          <div className="h-8 w-8 rounded-xl bg-[#F0EDE8] flex items-center justify-center shrink-0">
                            <UserRound className="h-4 w-4 text-[#878681]" />
                          </div>
                          <span className="font-medium text-[#2D2D2D]">
                            {c.name ?? <span className="text-[#C0BEBA] text-xs italic">ไม่มีชื่อ</span>}
                          </span>
                        </div>
                      </td>
                      <td className="px-5 py-4">
                        {c.phone ? (
                          <div className="flex items-center gap-1.5 text-[#878681]">
                            <Phone className="h-3.5 w-3.5 shrink-0" />
                            <span className="font-mono text-sm">{c.phone}</span>
                          </div>
                        ) : (
                          <span className="text-[#C0BEBA] text-xs">—</span>
                        )}
                      </td>
                      <td className="px-4 py-4 text-center">
                        <span className="inline-flex items-center gap-1 text-sm text-[#2D2D2D]">
                          <Car className="h-3.5 w-3.5 text-[#878681]" />
                          {c.vehicleCount}
                        </span>
                      </td>
                      <td className="px-4 py-4 text-center">
                        <span className={`text-sm font-semibold ${c.totalOrders > 0 ? 'text-[#2D2D2D]' : 'text-[#C0BEBA]'}`}>
                          {c.totalOrders}
                        </span>
                      </td>
                      <td className="px-5 py-4 text-right font-mono font-semibold text-[#2D2D2D]">
                        {c.totalRevenue > 0 ? formatCurrency(c.totalRevenue) : <span className="text-[#C0BEBA]">—</span>}
                      </td>
                      <td className="px-5 py-4 text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          <span className="text-xs text-[#878681]">
                            {c.lastVisit ? formatDate(c.lastVisit).split(' ')[0] : <span className="text-[#C0BEBA]">—</span>}
                          </span>
                          <ChevronRight className="h-3.5 w-3.5 text-[#C0BEBA]" />
                        </div>
                      </td>
                    </tr>
                  ))}
                  {customers.length === 0 && (
                    <tr>
                      <td colSpan={6} className="py-16 text-center text-sm text-[#878681]">
                        {query ? `ไม่พบลูกค้า "${query}"` : 'ยังไม่มีข้อมูลลูกค้า'}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
            <div className="px-4 pb-4">
              <Pagination
                total={total}
                page={apiPage}
                pageSize={pageSize}
                totalPages={totalPages}
                onPageChange={(p) => setApiPage(p)}
                onPageSizeChange={(s) => { setPageSize(s); setApiPage(1); }}
              />
            </div>
          </div>
        </>
      )}

      {createOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget && !createMutation.isPending) {
              setCreateOpen(false);
            }
          }}
        >
          <form
            role="dialog"
            aria-modal="true"
            aria-labelledby="create-customer-title"
            onSubmit={(event) => {
              event.preventDefault();
              createMutation.mutate({
                name: newName.trim(),
                phone: newPhone.trim() || undefined,
              });
            }}
            className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl"
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-xs font-semibold uppercase tracking-widest text-[#9B9894]">ฐานข้อมูลกิจการ</p>
                <h2 id="create-customer-title" className="mt-1 text-lg font-bold text-[#2D2D2D]">เพิ่มลูกค้า</h2>
              </div>
              <button
                type="button"
                aria-label="ปิด"
                disabled={createMutation.isPending}
                onClick={() => setCreateOpen(false)}
                className="flex h-8 w-8 items-center justify-center rounded-full text-[#878681] hover:bg-[#F0EDE8]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {createMutation.isError && (
              <p role="alert" className="mt-4 rounded-lg border border-red-100 bg-red-50 px-3 py-2 text-sm text-red-700">
                {typeof createMutation.error === 'string'
                  ? createMutation.error
                  : createMutation.error instanceof Error
                    ? createMutation.error.message
                    : 'บันทึกลูกค้าไม่สำเร็จ'}
              </p>
            )}

            <div className="mt-5 space-y-4">
              <label className="block text-sm font-medium text-[#4A4845]" htmlFor="customer-name">
                ชื่อลูกค้า *
                <input
                  id="customer-name"
                  required
                  autoFocus
                  value={newName}
                  onChange={(event) => setNewName(event.target.value)}
                  className="mt-1.5 h-11 w-full rounded-xl border border-[#E5E5E3] px-3 text-sm text-[#2D2D2D] focus:outline-none focus:ring-2 focus:ring-[#3B3A36]/15"
                />
              </label>
              <label className="block text-sm font-medium text-[#4A4845]" htmlFor="customer-phone">
                เบอร์โทรศัพท์
                <input
                  id="customer-phone"
                  type="tel"
                  value={newPhone}
                  onChange={(event) => setNewPhone(event.target.value)}
                  className="mt-1.5 h-11 w-full rounded-xl border border-[#E5E5E3] px-3 text-sm text-[#2D2D2D] focus:outline-none focus:ring-2 focus:ring-[#3B3A36]/15"
                />
              </label>
            </div>

            <div className="mt-6 flex justify-end gap-2">
              <button
                type="button"
                disabled={createMutation.isPending}
                onClick={() => setCreateOpen(false)}
                className="h-10 rounded-xl border border-[#E5E5E3] px-4 text-sm font-medium text-[#4A4845] disabled:opacity-50"
              >
                ยกเลิก
              </button>
              <button
                type="submit"
                disabled={createMutation.isPending || !newName.trim()}
                className="h-10 rounded-xl bg-[#3B3A36] px-4 text-sm font-semibold text-white disabled:opacity-50"
              >
                {createMutation.isPending ? 'กำลังบันทึก...' : 'บันทึกลูกค้า'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
