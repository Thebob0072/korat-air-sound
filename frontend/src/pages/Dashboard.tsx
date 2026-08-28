import { useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Loader2, TrendingUp, CreditCard, Wrench, Clock,
  AlertCircle, CheckCircle2, ArrowRight, Car, Users, RefreshCw,
} from 'lucide-react';
import { getDashboard } from '@/lib/api';
import { formatCurrency, formatDate } from '@/lib/utils';
import { cn } from '@/lib/utils';
import type { Order } from '@/types';

// ── helpers ───────────────────────────────────────────────────────────────────

const STATUS_TH: Record<string, string> = {
  InProgress: 'กำลังทำ', WaitingForParts: 'รออะไหล่', Ready: 'รอส่งมอบ',
  InvoicePending: 'วางบิล', Paid: 'ชำระแล้ว',
};
const STATUS_DOT: Record<string, string> = {
  InProgress: 'bg-sky-400', WaitingForParts: 'bg-amber-400', Ready: 'bg-emerald-500',
  InvoicePending: 'bg-blue-400', Paid: 'bg-emerald-500',
};

function dueDays(iso: string | null | undefined) {
  if (!iso) return null;
  return Math.ceil((new Date(iso).getTime() - Date.now()) / 86_400_000);
}

// ── KPI card ──────────────────────────────────────────────────────────────────

function KpiCard({
  label, amount, sub, highlight = false, warn = false,
}: {
  label: string; amount: string; sub: string; highlight?: boolean; warn?: boolean;
}) {
  return (
    <div className={cn(
      'relative bg-white rounded-2xl border p-5 overflow-hidden',
      warn     ? 'border-red-200 bg-red-50/40' : 'border-[#E8E6E3]',
    )}>
      {highlight && (
        <span className="absolute top-0 left-0 h-full w-1 bg-[#E8C547] rounded-l-2xl" />
      )}
      <p className={cn(
        'text-[11px] font-semibold uppercase tracking-widest mb-3',
        warn ? 'text-red-400' : highlight ? 'text-[#B89A28]' : 'text-[#9E9C99]',
      )}>
        {label}
      </p>
      <p className={cn(
        'font-mono font-black text-[1.5rem] leading-none tabular-nums',
        warn ? 'text-red-600' : 'text-[#111110]',
      )}>
        {amount}
      </p>
      <p className={cn(
        'text-[12px] mt-2',
        warn ? 'text-red-400' : 'text-[#9E9C99]',
      )}>
        {sub}
      </p>
    </div>
  );
}

// ── Order row ─────────────────────────────────────────────────────────────────

function OrderRow({ order, onClick }: { order: Order; onClick: () => void }) {
  const plate    = order.vehicle?.licensePlate ?? '—';
  const customer = order.vehicle?.customer;
  const status   = order.status;
  const days     = dueDays(order.dueDate);
  const overdue  = status === 'InvoicePending' && days !== null && days < 0;

  return (
    <button
      onClick={onClick}
      className="w-full flex items-center gap-3 px-4 py-3 hover:bg-[#F7F5F2] transition-colors text-left border-b border-[#F7F5F2] last:border-0"
    >
      <span className={cn('h-2 w-2 rounded-full shrink-0', STATUS_DOT[status] ?? 'bg-[#C0BEBA]')} />
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="font-mono text-sm font-bold text-[#111110] tracking-wide">{plate}</span>
          <span className="text-xs text-[#9E9C99]">{STATUS_TH[status] ?? status}</span>
          {overdue && (
            <span className="text-[10px] font-bold text-red-600 bg-red-50 px-1.5 py-0.5 rounded-full">เกินกำหนด</span>
          )}
          {status === 'InvoicePending' && days !== null && days >= 0 && days <= 7 && (
            <span className="text-[10px] font-semibold text-amber-600 bg-amber-50 px-1.5 py-0.5 rounded-full">ครบใน {days}ว</span>
          )}
        </div>
        <p className="text-xs text-[#9E9C99] mt-0.5 truncate">
          {customer?.name ?? customer?.phone ?? <span className="italic text-[#C0BEBA]">ไม่ระบุ</span>}
          {' · '}{formatDate(order.updatedAt ?? order.createdAt).split(' ')[0]}
        </p>
      </div>
      <span className="font-mono text-sm font-semibold text-[#111110] shrink-0">
        {formatCurrency(order.totalAmount)}
      </span>
    </button>
  );
}

// ── Section card ──────────────────────────────────────────────────────────────

function Section({
  title, count, linkLabel = 'ดูทั้งหมด', children, empty, onLinkClick,
}: {
  title: string; count?: number; linkLabel?: string;
  children: React.ReactNode; empty?: boolean; onLinkClick?: () => void;
}) {
  return (
    <div className="bg-white rounded-2xl border border-[#E8E6E3] overflow-hidden">
      <div className="flex items-center justify-between px-5 py-3.5 border-b border-[#F0EDE8]">
        <div className="flex items-center gap-2">
          <h2 className="text-[13px] font-bold text-[#111110]">{title}</h2>
          {count !== undefined && count > 0 && (
            <span className="text-[11px] font-bold text-[#6B6865] bg-[#F0EDE8] px-2 py-0.5 rounded-full tabular-nums">{count}</span>
          )}
        </div>
        {onLinkClick && !empty && (
          <button
            onClick={onLinkClick}
            className="flex items-center gap-1 text-[12px] text-[#9E9C99] hover:text-[#111110] transition-colors font-medium"
          >
            {linkLabel} <ArrowRight className="h-3 w-3" />
          </button>
        )}
      </div>
      {children}
    </div>
  );
}

// ── Empty state ───────────────────────────────────────────────────────────────

function Empty({ icon: Icon, label }: { icon: React.ElementType; label: string }) {
  return (
    <div className="flex flex-col items-center gap-2 py-10 text-[#C0BEBA]">
      <Icon className="h-7 w-7" strokeWidth={1} />
      <p className="text-sm text-[#9E9C99]">{label}</p>
    </div>
  );
}

// ── Main component ────────────────────────────────────────────────────────────

export default function Dashboard() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const { data, isPending, isError } = useQuery({
    queryKey: ['dashboard'],
    queryFn: getDashboard,
    refetchInterval: 60_000,
    retry: 1,
  });

  const today = new Date().toLocaleDateString('th-TH', {
    weekday: 'long', day: 'numeric', month: 'long', year: 'numeric',
  });

  if (isPending) {
    return (
      <div className="flex items-center justify-center py-24">
        <Loader2 className="h-8 w-8 animate-spin text-[#C0BEBA]" />
      </div>
    );
  }

  if (isError || !data) {
    return (
      <div className="space-y-6">
        <PageHeader title="ภาพรวม" sub={today} />
        <div className="flex flex-col items-center justify-center py-20 gap-4">
          <div className="w-12 h-12 rounded-2xl bg-[#F7F5F2] flex items-center justify-center">
            <AlertCircle className="h-6 w-6 text-[#C0BEBA]" strokeWidth={1.5} />
          </div>
          <div className="text-center">
            <p className="text-sm font-semibold text-[#111110]">เชื่อมต่อ backend ไม่ได้</p>
            <p className="text-xs text-[#9E9C99] mt-1">ตรวจสอบว่า backend กำลังทำงานอยู่</p>
          </div>
          <button
            onClick={() => queryClient.refetchQueries({ queryKey: ['dashboard'] })}
            className="flex items-center gap-2 px-4 h-9 bg-[#3B3A36] hover:opacity-90 text-white text-sm font-medium rounded-xl transition-colors"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            ลองใหม่
          </button>
        </div>
      </div>
    );
  }

  const { revenue, active, credit, recentPaid, newCustomersMonth } = data;
  const overdueOrders = credit.orders.filter(
    (o) => dueDays(o.dueDate) !== null && dueDays(o.dueDate)! < 0,
  );

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex items-start justify-between gap-4">
        <PageHeader title="ภาพรวม" sub={today} />
        <button
          onClick={() => navigate('/')}
          className="h-9 px-4 bg-[#3B3A36] hover:opacity-90 text-white text-sm font-semibold rounded-xl transition-colors flex items-center gap-2 shrink-0"
        >
          <Car className="h-4 w-4" />
          เปิดบิล
        </button>
      </div>

      {/* KPI row */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <KpiCard
          label="วันนี้"
          amount={formatCurrency(revenue.today.amount)}
          sub={`${revenue.today.orders} ออเดอร์`}
          highlight
        />
        <KpiCard
          label="เดือนนี้"
          amount={formatCurrency(revenue.thisMonth.amount)}
          sub={`${revenue.thisMonth.orders} ออเดอร์`}
        />
        <KpiCard
          label="งานกำลังทำ"
          amount={String(active.count)}
          sub="InProgress · รออะไหล่ · Ready"
        />
        <KpiCard
          label="ค้างชำระ"
          amount={formatCurrency(credit.total)}
          sub={`${credit.orders.length} ออเดอร์${credit.overdueCount > 0 ? ` · เกิน ${credit.overdueCount}` : ''}`}
          warn={credit.overdueCount > 0}
        />
      </div>

      {/* Secondary row */}
      <div className="grid grid-cols-3 gap-3">
        <MiniStat icon={TrendingUp} iconBg="bg-emerald-50" iconColor="text-emerald-600"
          label="ยอดปีนี้" value={formatCurrency(revenue.thisYear.amount)} />
        <MiniStat icon={Users} iconBg="bg-violet-50" iconColor="text-violet-500"
          label="ลูกค้าใหม่เดือนนี้" value={`${newCustomersMonth} คน`} />
        <MiniStat icon={CreditCard} iconBg={credit.overdueCount > 0 ? 'bg-red-50' : 'bg-amber-50'}
          iconColor={credit.overdueCount > 0 ? 'text-red-500' : 'text-amber-500'}
          label="เกินกำหนดชำระ" value={`${credit.overdueCount} ออเดอร์`}
          valueColor={credit.overdueCount > 0 ? 'text-red-600' : undefined}
        />
      </div>

      {/* Main grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">

        {/* Active orders */}
        <Section title="งานกำลังดำเนินการ" count={active.count}
          onLinkClick={() => navigate('/orders')} empty={active.count === 0}>
          {active.count === 0
            ? <Empty icon={CheckCircle2} label="ไม่มีงานค้างอยู่" />
            : active.orders.map((o) => (
              <OrderRow key={o.id} order={o} onClick={() => navigate(`/orders/${o.id}`)} />
            ))}
        </Section>

        {/* Credit */}
        <Section title="ลูกหนี้เครดิต" count={credit.orders.length}
          linkLabel="หน้าลูกหนี้" onLinkClick={() => navigate('/receivables')} empty={credit.orders.length === 0}>
          {credit.orders.length === 0
            ? <Empty icon={CheckCircle2} label="ไม่มีลูกหนี้คงค้าง" />
            : (
              <div>
                {overdueOrders.length > 0 && (
                  <div className="px-4 py-2 bg-red-50 border-b border-red-100 flex items-center gap-2">
                    <AlertCircle className="h-3.5 w-3.5 text-red-400" />
                    <span className="text-xs font-semibold text-red-500">เกินกำหนด {overdueOrders.length} ออเดอร์</span>
                  </div>
                )}
                {credit.orders.slice(0, 8).map((o) => (
                  <OrderRow key={o.id} order={o} onClick={() => navigate(`/orders/${o.id}`)} />
                ))}
                {credit.orders.length > 8 && (
                  <button onClick={() => navigate('/receivables')}
                    className="w-full py-3 text-xs text-[#9E9C99] hover:text-[#111110] hover:bg-[#F7F5F2] transition-colors flex items-center justify-center gap-1">
                    + อีก {credit.orders.length - 8} ออเดอร์ <ArrowRight className="h-3 w-3" />
                  </button>
                )}
              </div>
            )}
        </Section>

        {/* Recent paid */}
        <Section title="ชำระเงินล่าสุด" count={recentPaid.length}
          onLinkClick={() => navigate('/orders')} empty={recentPaid.length === 0}>
          {recentPaid.length === 0
            ? <Empty icon={Clock} label="ยังไม่มีออเดอร์ที่ชำระ" />
            : recentPaid.map((o) => (
              <OrderRow key={o.id} order={o} onClick={() => navigate(`/orders/${o.id}`)} />
            ))}
        </Section>

        {/* Quick actions */}
        <div className="bg-white rounded-2xl border border-[#E8E6E3] p-5">
          <h2 className="text-[13px] font-bold text-[#111110] mb-4">ทางลัด</h2>
          <div className="grid grid-cols-2 gap-2.5">
            {[
              { label: 'เปิดบิลใหม่',  icon: Car,        to: '/',            dark: true },
              { label: 'ดูออเดอร์',    icon: Wrench,     to: '/orders',      dark: false },
              { label: 'ลูกค้า',       icon: Users,      to: '/customers',   dark: false },
              { label: 'ลูกหนี้',      icon: CreditCard, to: '/receivables', warn: credit.overdueCount > 0 },
            ].map(({ label, icon: Icon, to, dark, warn }) => (
              <button
                key={to}
                onClick={() => navigate(to)}
                className={cn(
                  'rounded-2xl p-4 flex flex-col gap-2.5 items-start hover:opacity-90 active:scale-[0.98] transition-all',
                  warn  ? 'bg-red-500 text-white' :
                  dark  ? 'bg-[#3B3A36] text-white' :
                          'bg-[#F7F5F2] text-[#111110]',
                )}
              >
                <Icon className="h-5 w-5" />
                <span className="text-sm font-semibold leading-tight">{label}</span>
              </button>
            ))}
          </div>
        </div>

      </div>
    </div>
  );
}

// ── Shared sub-components ─────────────────────────────────────────────────────

function PageHeader({ title, sub }: { title: string; sub: string }) {
  return (
    <div>
      <h1 className="text-[22px] font-black text-[#111110] tracking-tight">{title}</h1>
      <p className="text-[13px] text-[#9E9C99] mt-0.5">{sub}</p>
    </div>
  );
}

function MiniStat({
  icon: Icon, iconBg, iconColor, label, value, valueColor,
}: {
  icon: React.ElementType; iconBg: string; iconColor: string;
  label: string; value: string; valueColor?: string;
}) {
  return (
    <div className="bg-white rounded-2xl border border-[#E8E6E3] px-4 py-3.5 flex items-center gap-3">
      <div className={cn('h-9 w-9 rounded-xl flex items-center justify-center shrink-0', iconBg)}>
        <Icon className={cn('h-4 w-4', iconColor)} />
      </div>
      <div className="min-w-0">
        <p className="text-[11px] text-[#9E9C99] font-medium truncate">{label}</p>
        <p className={cn('font-mono font-bold text-[#111110] text-sm truncate', valueColor)}>{value}</p>
      </div>
    </div>
  );
}
