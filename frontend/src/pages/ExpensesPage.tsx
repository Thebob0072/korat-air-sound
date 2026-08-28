import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Plus, Trash2, X, Loader2, AlertCircle, TrendingDown, TrendingUp, Minus } from 'lucide-react';
import { getExpenses, createExpense, deleteExpense, getPnlSummary } from '@/lib/api';
import type { ExpenseCategory, CreateExpenseDto } from '@/lib/api';
import { formatCurrency } from '@/lib/utils';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';

// ── Constants ──────────────────────────────────────────────────────────────────

const CAT_LABELS: Record<ExpenseCategory, string> = {
  SUPPLIES:  'วัสดุสิ้นเปลือง',
  INVENTORY: 'สต็อก / อะไหล่',
  RENT:      'ค่าเช่า',
  SALARY:    'เงินเดือน / ค่าแรง',
  UTILITIES: 'ค่าน้ำ ค่าไฟ',
  EQUIPMENT: 'เครื่องมือ',
  INSURANCE: 'ประกัน',
  MARKETING: 'โฆษณา',
  TAX:       'ภาษี',
  OTHER:     'อื่นๆ',
};

const CAT_COLOR: Record<ExpenseCategory, string> = {
  SUPPLIES:  'bg-amber-100 text-amber-700 border-amber-200',
  INVENTORY: 'bg-blue-100 text-blue-700 border-blue-200',
  RENT:      'bg-purple-100 text-purple-700 border-purple-200',
  SALARY:    'bg-emerald-100 text-emerald-700 border-emerald-200',
  UTILITIES: 'bg-cyan-100 text-cyan-700 border-cyan-200',
  EQUIPMENT: 'bg-orange-100 text-orange-700 border-orange-200',
  INSURANCE: 'bg-indigo-100 text-indigo-700 border-indigo-200',
  MARKETING: 'bg-pink-100 text-pink-700 border-pink-200',
  TAX:       'bg-red-100 text-red-700 border-red-200',
  OTHER:     'bg-stone-100 text-stone-600 border-stone-200',
};

const ALL_CATS = Object.keys(CAT_LABELS) as ExpenseCategory[];

// ── Helpers ────────────────────────────────────────────────────────────────────

function toYMD(d: Date) {
  return d.toISOString().slice(0, 10);
}

function monthRange() {
  const now = new Date();
  const from = new Date(now.getFullYear(), now.getMonth(), 1);
  const to = new Date(now.getFullYear(), now.getMonth() + 1, 0);
  return { from: toYMD(from), to: toYMD(to) };
}

function formatDate(iso: string) {
  const d = new Date(iso);
  return d.toLocaleDateString('th-TH', { day: 'numeric', month: 'short', year: '2-digit' });
}

// ── Add Expense Form (slide-in panel) ─────────────────────────────────────────

interface AddExpenseFormProps {
  onClose: () => void;
}

function AddExpenseForm({ onClose }: AddExpenseFormProps) {
  const qc = useQueryClient();
  const [form, setForm] = useState<CreateExpenseDto>({
    category: 'OTHER',
    description: '',
    amount: 0,
    date: toYMD(new Date()),
    note: '',
  });

  const mut = useMutation({
    mutationFn: createExpense,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['expenses'] });
      qc.invalidateQueries({ queryKey: ['pnl'] });
      toast.success('บันทึกรายจ่ายแล้ว');
      onClose();
    },
    onError: () => toast.error('บันทึกไม่สำเร็จ'),
  });

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!form.description.trim() || !form.amount || form.amount <= 0) return;
    mut.mutate({ ...form, note: form.note || undefined });
  }

  return (
    <div className="bg-white rounded-2xl border border-[#E8E6E3] shadow-sm">
      <div className="flex items-center justify-between px-5 py-4 border-b border-[#F0EDE8]">
        <h3 className="font-bold text-[#111110] text-[15px]">เพิ่มรายจ่าย</h3>
        <button onClick={onClose} className="text-[#8A8784] hover:text-[#111110] transition-colors">
          <X className="h-4 w-4" />
        </button>
      </div>
      <form onSubmit={handleSubmit} className="p-5 space-y-4">
        {/* Category */}
        <div>
          <label className="block text-[12px] font-semibold text-[#4A4845] mb-2">ประเภท</label>
          <div className="flex flex-wrap gap-1.5">
            {ALL_CATS.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setForm((f) => ({ ...f, category: cat }))}
                className={cn(
                  'px-2.5 py-1 rounded-lg text-[11px] font-medium border transition-all',
                  form.category === cat
                    ? CAT_COLOR[cat] + ' ring-1 ring-offset-1 ring-current'
                    : 'bg-[#F7F5F2] text-[#4A4845] border-transparent hover:border-[#E0DDD9]',
                )}
              >
                {CAT_LABELS[cat]}
              </button>
            ))}
          </div>
        </div>

        {/* Description */}
        <div>
          <label className="block text-[12px] font-semibold text-[#4A4845] mb-1.5">รายละเอียด *</label>
          <input
            type="text"
            value={form.description}
            onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
            placeholder="เช่น ค่าน้ำมัน, ซื้อน้ำยาแอร์..."
            required
            className="w-full h-10 px-3 rounded-xl border border-[#E0DDD9] text-[14px] text-[#111110] placeholder:text-[#B0ADA9] focus:outline-none focus:ring-2 focus:ring-amber-300/50 focus:border-amber-300 transition-all"
          />
        </div>

        {/* Amount + Date */}
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-[12px] font-semibold text-[#4A4845] mb-1.5">จำนวน (บาท) *</label>
            <input
              type="number"
              min={0.01}
              step={0.01}
              value={form.amount || ''}
              onChange={(e) => setForm((f) => ({ ...f, amount: parseFloat(e.target.value) || 0 }))}
              placeholder="0.00"
              required
              className="w-full h-10 px-3 rounded-xl border border-[#E0DDD9] text-[14px] text-[#111110] placeholder:text-[#B0ADA9] focus:outline-none focus:ring-2 focus:ring-amber-300/50 focus:border-amber-300 transition-all"
            />
          </div>
          <div>
            <label className="block text-[12px] font-semibold text-[#4A4845] mb-1.5">วันที่</label>
            <input
              type="date"
              value={form.date}
              onChange={(e) => setForm((f) => ({ ...f, date: e.target.value }))}
              className="w-full h-10 px-3 rounded-xl border border-[#E0DDD9] text-[14px] text-[#111110] focus:outline-none focus:ring-2 focus:ring-amber-300/50 focus:border-amber-300 transition-all"
            />
          </div>
        </div>

        {/* Note */}
        <div>
          <label className="block text-[12px] font-semibold text-[#4A4845] mb-1.5">หมายเหตุ</label>
          <input
            type="text"
            value={form.note}
            onChange={(e) => setForm((f) => ({ ...f, note: e.target.value }))}
            placeholder="เพิ่มเติม (ไม่บังคับ)"
            className="w-full h-10 px-3 rounded-xl border border-[#E0DDD9] text-[14px] text-[#111110] placeholder:text-[#B0ADA9] focus:outline-none focus:ring-2 focus:ring-amber-300/50 focus:border-amber-300 transition-all"
          />
        </div>

        <div className="flex gap-2 pt-1">
          <button type="button" onClick={onClose} className="flex-1 h-10 rounded-xl border border-[#E0DDD9] text-sm font-medium text-[#4A4845] hover:bg-[#F7F5F2] transition-colors">
            ยกเลิก
          </button>
          <button
            type="submit"
            disabled={mut.isPending || !form.description.trim() || form.amount <= 0}
            className="flex-1 h-10 rounded-xl bg-[#3B3A36] text-white text-sm font-bold hover:opacity-90 disabled:opacity-40 transition-colors flex items-center justify-center gap-2"
          >
            {mut.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
            บันทึก
          </button>
        </div>
      </form>
    </div>
  );
}

// ── P&L Summary Cards ──────────────────────────────────────────────────────────

function PnlCards({ from, to }: { from: string; to: string }) {
  const { data, isLoading, isError } = useQuery({
    queryKey: ['pnl', from, to],
    queryFn: () => getPnlSummary({ from, to }),
    staleTime: 60_000,
  });

  if (isLoading) return (
    <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
      {[...Array(4)].map((_, i) => (
        <div key={i} className="h-24 bg-white rounded-2xl border border-[#E8E6E3] animate-pulse" />
      ))}
    </div>
  );
  if (isError || !data) return null;

  const { revenue, cogs, grossProfit, expenses, netProfit } = data;
  const isProfit = netProfit.amount >= 0;

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <StatCard
          label="รายรับ (บิลชำระ)"
          value={revenue.amount}
          sub={`${revenue.orders} บิล`}
          color="text-[#111110]"
          icon={<TrendingUp className="h-4 w-4 text-emerald-500" />}
        />
        <StatCard
          label="ต้นทุนสินค้า (COGS)"
          value={cogs.amount}
          sub="จากออเดอร์ที่ชำระ"
          color="text-[#111110]"
          icon={<Minus className="h-4 w-4 text-stone-400" />}
        />
        <StatCard
          label="กำไรขั้นต้น"
          value={grossProfit.amount}
          sub={`อัตรา ${grossProfit.margin.toFixed(1)}%`}
          color={grossProfit.amount >= 0 ? 'text-emerald-600' : 'text-red-500'}
          icon={grossProfit.amount >= 0
            ? <TrendingUp className="h-4 w-4 text-emerald-500" />
            : <TrendingDown className="h-4 w-4 text-red-400" />}
        />
        <StatCard
          label="กำไรสุทธิ"
          value={netProfit.amount}
          sub={`อัตรา ${netProfit.margin.toFixed(1)}%`}
          color={isProfit ? 'text-emerald-600' : 'text-red-500'}
          icon={isProfit
            ? <TrendingUp className="h-4 w-4 text-emerald-500" />
            : <TrendingDown className="h-4 w-4 text-red-400" />}
          highlight={!isProfit}
        />
      </div>

      {/* Formula row */}
      <div className="bg-white rounded-xl border border-[#E8E6E3] px-4 py-3">
        <div className="flex items-center gap-2 text-[12px] text-[#8A8784] flex-wrap">
          <span className="font-mono text-[#111110] font-semibold">{formatCurrency(revenue.amount)}</span>
          <span>(รายรับ)</span>
          <span>−</span>
          <span className="font-mono text-[#111110] font-semibold">{formatCurrency(cogs.amount)}</span>
          <span>(ต้นทุน)</span>
          <span>=</span>
          <span className={cn('font-mono font-semibold', grossProfit.amount >= 0 ? 'text-emerald-600' : 'text-red-500')}>{formatCurrency(grossProfit.amount)}</span>
          <span>(กำไรขั้นต้น)</span>
          <span>−</span>
          <span className="font-mono text-[#111110] font-semibold">{formatCurrency(expenses.total)}</span>
          <span>(รายจ่าย)</span>
          <span>=</span>
          <span className={cn('font-mono font-bold text-[14px]', isProfit ? 'text-emerald-600' : 'text-red-500')}>
            {isProfit ? '+' : ''}{formatCurrency(netProfit.amount)}
          </span>
        </div>
      </div>

      {/* Expenses by category mini bar */}
      {data.expenses.byCategory.length > 0 && (
        <div className="bg-white rounded-xl border border-[#E8E6E3] px-4 py-3">
          <p className="text-[11px] font-semibold text-[#8A8784] mb-2">รายจ่ายตามประเภท</p>
          <div className="space-y-1.5">
            {data.expenses.byCategory.map(({ category, amount }) => {
              const pct = expenses.total > 0 ? (amount / expenses.total) * 100 : 0;
              const cat = category as ExpenseCategory;
              return (
                <div key={category} className="flex items-center gap-2">
                  <span className={cn('px-1.5 py-0.5 rounded text-[10px] font-medium border', CAT_COLOR[cat])}>
                    {CAT_LABELS[cat]}
                  </span>
                  <div className="flex-1 h-1.5 bg-[#F0EDE8] rounded-full overflow-hidden">
                    <div
                      className="h-full bg-[#3B3A36] rounded-full transition-all"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                  <span className="text-[11px] font-mono text-[#4A4845] shrink-0 w-20 text-right">{formatCurrency(amount)}</span>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

function StatCard({
  label, value, sub, color, icon, highlight,
}: {
  label: string;
  value: number;
  sub: string;
  color: string;
  icon: React.ReactNode;
  highlight?: boolean;
}) {
  return (
    <div className={cn(
      'bg-white rounded-2xl border px-4 py-3',
      highlight ? 'border-red-200 bg-red-50/40' : 'border-[#E8E6E3]',
    )}>
      <div className="flex items-center justify-between mb-1.5">
        <span className="text-[11px] text-[#8A8784] font-medium leading-tight">{label}</span>
        {icon}
      </div>
      <p className={cn('text-[17px] font-black tracking-tight tabular-nums', color)}>
        {formatCurrency(value)}
      </p>
      <p className="text-[10px] text-[#B0ADA9] mt-0.5">{sub}</p>
    </div>
  );
}

// ── Expense List ───────────────────────────────────────────────────────────────

function ExpenseList({ from, to }: { from: string; to: string }) {
  const qc = useQueryClient();

  const { data, isLoading, isError } = useQuery({
    queryKey: ['expenses', from, to],
    queryFn: () => getExpenses({ from, to }),
    staleTime: 30_000,
  });

  const delMut = useMutation({
    mutationFn: deleteExpense,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['expenses'] });
      qc.invalidateQueries({ queryKey: ['pnl'] });
      toast.success('ลบรายจ่ายแล้ว');
    },
    onError: () => toast.error('ลบไม่สำเร็จ'),
  });

  if (isLoading) return (
    <div className="space-y-2">
      {[...Array(3)].map((_, i) => (
        <div key={i} className="h-16 bg-white rounded-xl border border-[#E8E6E3] animate-pulse" />
      ))}
    </div>
  );

  if (isError) return (
    <div className="flex items-center gap-2 text-sm text-red-500 py-4">
      <AlertCircle className="h-4 w-4" />
      โหลดข้อมูลไม่สำเร็จ
    </div>
  );

  if (!data || data.length === 0) return (
    <div className="bg-white rounded-2xl border border-[#E8E6E3] py-12 text-center">
      <TrendingDown className="h-8 w-8 text-[#D0CEC9] mx-auto mb-2" />
      <p className="text-sm text-[#8A8784]">ยังไม่มีรายจ่ายในช่วงนี้</p>
    </div>
  );

  return (
    <div className="bg-white rounded-2xl border border-[#E8E6E3] overflow-hidden">
      <div className="hidden md:grid grid-cols-[1fr_auto_auto_auto_48px] gap-4 px-4 py-2.5 border-b border-[#F0EDE8] text-[11px] font-semibold text-[#8A8784]">
        <span>รายละเอียด</span>
        <span>ประเภท</span>
        <span className="text-right">วันที่</span>
        <span className="text-right">จำนวน</span>
        <span />
      </div>
      <div className="divide-y divide-[#F7F5F2]">
        {data.map((exp) => {
          const cat = exp.category as ExpenseCategory;
          return (
            <div key={exp.id} className="flex items-start md:grid md:grid-cols-[1fr_auto_auto_auto_48px] md:items-center gap-3 md:gap-4 px-4 py-3">
              {/* Mobile layout wraps; desktop uses grid */}
              <div className="flex-1 min-w-0">
                <p className="text-[13px] font-medium text-[#111110] truncate">{exp.description}</p>
                {exp.note && <p className="text-[11px] text-[#8A8784] truncate mt-0.5">{exp.note}</p>}
                {/* Mobile: show category + date inline */}
                <div className="md:hidden flex items-center gap-2 mt-1">
                  <span className={cn('px-1.5 py-0.5 rounded text-[10px] font-medium border', CAT_COLOR[cat])}>
                    {CAT_LABELS[cat]}
                  </span>
                  <span className="text-[10px] text-[#8A8784]">{formatDate(exp.date)}</span>
                </div>
              </div>
              <span className={cn('hidden md:inline-flex px-2 py-0.5 rounded-lg text-[11px] font-medium border shrink-0', CAT_COLOR[cat])}>
                {CAT_LABELS[cat]}
              </span>
              <span className="hidden md:block text-[12px] text-[#8A8784] text-right shrink-0">{formatDate(exp.date)}</span>
              <span className="text-[13px] font-mono font-semibold text-[#111110] shrink-0 text-right">
                {formatCurrency(Number(exp.amount))}
              </span>
              <button
                onClick={() => {
                  if (confirm(`ลบ "${exp.description}" ?`)) delMut.mutate(exp.id);
                }}
                disabled={delMut.isPending}
                className="h-8 w-8 shrink-0 flex items-center justify-center rounded-lg text-[#C0BDB9] hover:text-red-500 hover:bg-red-50 transition-colors disabled:opacity-40"
                title="ลบรายจ่าย"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ── Page ───────────────────────────────────────────────────────────────────────

export default function ExpensesPage() {
  const [range, setRange] = useState(monthRange);
  const [showForm, setShowForm] = useState(false);

  const PRESETS = [
    { label: 'เดือนนี้', ...monthRange() },
    {
      label: 'เดือนที่แล้ว',
      from: (() => { const d = new Date(); d.setMonth(d.getMonth() - 1); return toYMD(new Date(d.getFullYear(), d.getMonth(), 1)); })(),
      to: (() => { const d = new Date(); d.setDate(0); return toYMD(d); })(),
    },
    {
      label: 'ปีนี้',
      from: toYMD(new Date(new Date().getFullYear(), 0, 1)),
      to: toYMD(new Date()),
    },
  ];

  return (
    <div className="space-y-5">
      {/* Page header */}
      <div className="flex items-start justify-between gap-3">
        <div>
          <h1 className="text-[1.4rem] font-black text-[#111110] tracking-tight">รายจ่าย</h1>
          <p className="text-sm text-[#8A8784] mt-0.5">บันทึกรายจ่ายและดูกำไร-ขาดทุน</p>
        </div>
        <button
          onClick={() => setShowForm((v) => !v)}
          className="flex items-center gap-1.5 h-9 px-4 rounded-xl bg-[#3B3A36] text-white text-sm font-semibold hover:opacity-90 transition-colors shrink-0"
        >
          <Plus className="h-4 w-4" />
          เพิ่มรายจ่าย
        </button>
      </div>

      {/* Date range controls */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex gap-1 bg-white border border-[#E8E6E3] rounded-xl p-1">
          {PRESETS.map((p) => (
            <button
              key={p.label}
              onClick={() => setRange({ from: p.from, to: p.to })}
              className={cn(
                'px-3 h-7 rounded-lg text-[12px] font-medium transition-colors',
                range.from === p.from && range.to === p.to
                  ? 'bg-[#3B3A36] text-white'
                  : 'text-[#4A4845] hover:bg-[#F7F5F2]',
              )}
            >
              {p.label}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-1.5 text-[12px] text-[#8A8784]">
          <input
            type="date"
            value={range.from}
            onChange={(e) => setRange((r) => ({ ...r, from: e.target.value }))}
            className="h-8 px-2 rounded-lg border border-[#E8E6E3] text-[12px] text-[#111110] focus:outline-none focus:ring-2 focus:ring-amber-300/40"
          />
          <span>—</span>
          <input
            type="date"
            value={range.to}
            onChange={(e) => setRange((r) => ({ ...r, to: e.target.value }))}
            className="h-8 px-2 rounded-lg border border-[#E8E6E3] text-[12px] text-[#111110] focus:outline-none focus:ring-2 focus:ring-amber-300/40"
          />
        </div>
      </div>

      {/* Add form */}
      {showForm && <AddExpenseForm onClose={() => setShowForm(false)} />}

      {/* P&L summary */}
      <PnlCards from={range.from} to={range.to} />

      {/* Expense list */}
      <div>
        <h2 className="text-[13px] font-bold text-[#4A4845] mb-2">รายการรายจ่าย</h2>
        <ExpenseList from={range.from} to={range.to} />
      </div>
    </div>
  );
}
