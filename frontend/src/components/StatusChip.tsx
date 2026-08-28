import { cn } from '@/lib/utils';
import type { OrderStatus } from '@/types';

type Cfg = {
  label: string;
  dot: string;
  text: string;
  bg: string;
  border: string;
  pulse?: boolean;
  settle?: boolean;  // Paid: no box, just text + ✓✓
  strike?: boolean;  // Cancelled: strikethrough
};

const STATUS: Record<OrderStatus, Cfg> = {
  Draft: {
    label: 'แบบร่าง',
    dot:    'bg-[#B0ADA8]',
    text:   'text-[#9B9894]',
    bg:     '',
    border: 'border border-dashed border-[#C0BEBA]',
  },
  Quoted: {
    label: 'ใบเสนอราคา',
    dot:    'bg-amber-400',
    text:   'text-amber-800',
    bg:     'bg-amber-50',
    border: 'border border-amber-200',
  },
  InProgress: {
    label: 'กำลังซ่อม',
    dot:    'bg-sky-400',
    text:   'text-sky-700',
    bg:     'bg-sky-50',
    border: 'border border-sky-200',
    pulse:  true,
  },
  WaitingForParts: {
    label: 'รออะไหล่',
    dot:    'bg-orange-400',
    text:   'text-orange-700',
    bg:     'bg-orange-50',
    border: 'border border-orange-200',
  },
  Ready: {
    label: 'รอส่งมอบ',
    dot:    'bg-emerald-500',
    text:   'text-emerald-700',
    bg:     'bg-emerald-50',
    border: 'border border-emerald-200',
  },
  InvoicePending: {
    label: 'วางบิล',
    dot:    'bg-blue-400',
    text:   'text-blue-700',
    bg:     'bg-blue-50',
    border: 'border border-blue-200',
  },
  Paid: {
    label:  'ชำระแล้ว',
    dot:    'bg-emerald-600',
    text:   'text-emerald-700 font-semibold',
    bg:     '',
    border: '',
    settle: true,
  },
  Cancelled: {
    label:  'ยกเลิก',
    dot:    'bg-[#9CA3AF]',
    text:   'text-[#9B9894]',
    bg:     '',
    border: '',
    strike: true,
  },
};

export function StatusChip({
  status,
  size = 'md',
  className,
}: {
  status: OrderStatus;
  size?: 'sm' | 'md';
  className?: string;
}) {
  const c = STATUS[status];
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-lg font-medium whitespace-nowrap',
        size === 'sm' ? 'text-[10px] px-1.5 py-0.5' : 'text-xs px-2.5 py-1',
        c.text,
        !c.settle && !c.strike && c.bg,
        !c.settle && !c.strike && c.border,
        c.strike && 'opacity-55',
        className,
      )}
    >
      {c.settle ? (
        <span className="opacity-60 text-[9px] tracking-tighter">✓✓</span>
      ) : (
        <span
          className={cn(
            'rounded-full shrink-0',
            size === 'sm' ? 'w-1.5 h-1.5' : 'w-2 h-2',
            c.dot,
            c.pulse && 'animate-pulse',
          )}
        />
      )}
      <span className={c.strike ? 'line-through' : ''}>{c.label}</span>
    </span>
  );
}
