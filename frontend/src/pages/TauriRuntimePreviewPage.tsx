import { FormEvent, useCallback, useEffect, useState } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { CheckCircle2, Database, RefreshCw, ShieldAlert, XCircle } from 'lucide-react';

interface RuntimeHealth {
  status: string;
  database: string;
  offline: boolean;
  runtime: string;
  databasePath: string;
}

interface RuntimeCustomer {
  id: string;
  customer_code: string;
  name: string;
  phone: string | null;
}

const isTauriRuntime =
  typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
const testCustomerPrefix = 'KAS Tauri Preview Test';

export default function TauriRuntimePreviewPage() {
  const [health, setHealth] = useState<RuntimeHealth | null>(null);
  const [customers, setCustomers] = useState<RuntimeCustomer[]>([]);
  const [query, setQuery] = useState(testCustomerPrefix);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const searchCustomers = useCallback(async (searchTerm: string) => {
    const result = await invoke<RuntimeCustomer[]>('search_customers', {
      query: searchTerm,
    });
    setCustomers(result);
    return result;
  }, []);

  const refreshRuntime = useCallback(async () => {
    if (!isTauriRuntime) return;
    try {
      const result = await invoke<RuntimeHealth>('app_health');
      setHealth(result);
      setError('');
      await searchCustomers(testCustomerPrefix);
    } catch (reason) {
      setError(String(reason));
    }
  }, [searchCustomers]);

  useEffect(() => {
    void refreshRuntime();
  }, [refreshRuntime]);

  const handleSearch = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setBusy(true);
    setMessage('');
    setError('');
    try {
      const result = await searchCustomers(query.trim());
      setMessage(`ค้นหาผ่าน · พบ ${result.length} รายการจาก SQLite`);
    } catch (reason) {
      setError(String(reason));
    } finally {
      setBusy(false);
    }
  };

  const handleCreate = async () => {
    setBusy(true);
    setMessage('');
    setError('');
    const name = `${testCustomerPrefix} ${new Date().toISOString()}`;
    try {
      const customer = await invoke<RuntimeCustomer>('create_customer', {
        input: {
          name,
          phone: `DEV-${Date.now()}`,
          customer_type: 'individual',
        },
      });
      setQuery(testCustomerPrefix);
      await searchCustomers(testCustomerPrefix);
      setMessage(`PASS · บันทึก ${customer.customer_code} ลง SQLite แล้ว`);
      await refreshRuntime();
    } catch (reason) {
      setError(String(reason));
    } finally {
      setBusy(false);
    }
  };

  const handleReset = async () => {
    if (!window.confirm('ลบเฉพาะลูกค้าทดสอบ KAS Tauri Preview Test จากฐานข้อมูล Development ใช่หรือไม่?')) {
      return;
    }

    setBusy(true);
    setMessage('');
    setError('');
    try {
      const deleted = await invoke<number>('reset_dev_preview_customers');
      const remaining = await searchCustomers(testCustomerPrefix);
      setMessage(
        remaining.length === 0
          ? `PASS · ล้างข้อมูลทดสอบ ${deleted} รายการแล้ว`
          : `ล้าง ${deleted} รายการแล้ว แต่ยังพบข้อมูลทดสอบ ${remaining.length} รายการ`,
      );
    } catch (reason) {
      setError(String(reason));
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="min-h-screen bg-[#F7F7F5] px-5 py-10 text-[#222222] sm:px-8">
      <div className="mx-auto max-w-4xl space-y-8">
        <header className="space-y-2 border-b border-[#EAEAE7] pb-6">
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#A83232]">
            Korat Air & Sound · Runtime Verification
          </p>
          <h1 className="text-3xl font-semibold tracking-tight">Tauri Desktop Preview</h1>
          <p className="max-w-2xl text-sm leading-6 text-[#777777]">
            หน้าทดสอบนี้ตรวจการเรียก Rust commands และ SQLite จริง แยกจากหน้าดู UI และไม่ใช้ข้อมูลลูกค้าร้าน
          </p>
        </header>

        <section
          aria-label="สถานะ Runtime"
          className="space-y-4 rounded-lg border border-[#EAEAE7] bg-white p-5"
        >
          <div className="flex items-center gap-3">
            {isTauriRuntime ? (
              <CheckCircle2 className="h-5 w-5 text-emerald-700" />
            ) : (
              <XCircle className="h-5 w-5 text-red-700" />
            )}
            <div>
              <h2 className="font-semibold">
                {isTauriRuntime ? 'Tauri Desktop Runtime' : 'Web Preview — ไม่ใช่ Tauri'}
              </h2>
              <p className="text-sm text-[#777777]">
                {isTauriRuntime
                  ? 'กำลังทำงานใน WebView ของ Windows Desktop Application'
                  : 'เปิดหน้านี้ผ่าน tauri dev เพื่อทดสอบ Rust และ SQLite'}
              </p>
            </div>
          </div>

          {health && (
            <div className="grid gap-3 border-t border-[#EAEAE7] pt-4 text-sm sm:grid-cols-2">
              <div><span className="text-[#777777]">Runtime: </span>{health.runtime}</div>
              <div><span className="text-[#777777]">Backend: </span>{health.database} · offline</div>
              <div className="sm:col-span-2">
                <span className="text-[#777777]">SQLite file: </span>
                <code className="break-all text-xs">{health.databasePath || '(in-memory)'}</code>
              </div>
            </div>
          )}
        </section>

        {isTauriRuntime && (
          <>
            <section className="space-y-5 rounded-lg border border-[#EAEAE7] bg-white p-5">
              <div className="flex items-center gap-3">
                <Database className="h-5 w-5 text-[#A83232]" />
                <div>
                  <h2 className="font-semibold">ทดสอบบันทึกลูกค้าจำลอง</h2>
                  <p className="text-sm text-[#777777]">
                    ปุ่มนี้เรียก create_customer → Rust → SQLite โดยตรง
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap gap-3">
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleCreate}
                  className="rounded-md bg-[#A83232] px-4 py-2.5 text-sm font-medium text-white hover:bg-[#8F2929] disabled:opacity-50"
                >
                  เพิ่มลูกค้าทดสอบใน SQLite
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void refreshRuntime()}
                  className="inline-flex items-center gap-2 rounded-md border border-[#EAEAE7] px-4 py-2.5 text-sm font-medium hover:bg-[#F7F7F5] disabled:opacity-50"
                >
                  <RefreshCw className="h-4 w-4" />
                  ตรวจสถานะ / โหลดข้อมูลใหม่
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleReset()}
                  className="rounded-md border border-[#EAEAE7] px-4 py-2.5 text-sm font-medium text-[#777777] hover:bg-[#F7F7F5] disabled:opacity-50"
                >
                  Reset เฉพาะข้อมูลทดสอบ
                </button>
              </div>
              <p className="text-xs text-[#777777]">
                ข้อมูลทดสอบใช้ prefix “{testCustomerPrefix}” และบันทึกในโฟลเดอร์ชั่วคราวของ Development เท่านั้น
              </p>
            </section>

            <section className="space-y-4 rounded-lg border border-[#EAEAE7] bg-white p-5">
              <div>
                <h2 className="font-semibold">ค้นหาและตรวจข้อมูลที่บันทึก</h2>
                <p className="text-sm text-[#777777]">ใช้ search_customers จาก Rust เพื่ออ่านกลับจาก SQLite</p>
              </div>
              <form onSubmit={handleSearch} className="flex flex-col gap-3 sm:flex-row">
                <input
                  aria-label="คำค้นหาลูกค้า"
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  className="min-w-0 flex-1 rounded-md border border-[#EAEAE7] px-3 py-2.5 text-sm outline-none focus:border-[#A83232]"
                />
                <button
                  type="submit"
                  disabled={busy}
                  className="rounded-md border border-[#222222] px-4 py-2.5 text-sm font-medium hover:bg-[#F7F7F5] disabled:opacity-50"
                >
                  ค้นหาใน SQLite
                </button>
              </form>

              {message && <p role="status" className="text-sm font-medium text-emerald-800">{message}</p>}
              {error && (
                <p role="alert" className="flex items-start gap-2 text-sm text-red-800">
                  <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
                  {error}
                </p>
              )}

              <ul className="divide-y divide-[#EAEAE7] border-y border-[#EAEAE7]">
                {customers.map((customer) => (
                  <li key={customer.id} className="flex flex-wrap justify-between gap-2 py-3 text-sm">
                    <span className="font-medium">{customer.name}</span>
                    <span className="text-[#777777]">
                      {customer.customer_code} · {customer.phone ?? 'ไม่มีเบอร์'}
                    </span>
                  </li>
                ))}
                {customers.length === 0 && (
                  <li className="py-4 text-sm text-[#777777]">ไม่พบข้อมูลทดสอบตามคำค้นหา</li>
                )}
              </ul>
            </section>
          </>
        )}

        <p className="text-xs text-[#777777]">
          หน้านี้เปิดได้เฉพาะ Development build และไม่แทนหน้าจัดการลูกค้าจริงของ ERP
        </p>
      </div>
    </main>
  );
}
