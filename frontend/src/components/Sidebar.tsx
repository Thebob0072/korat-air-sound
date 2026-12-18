import { useState, useEffect } from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  PieChart, LayoutDashboard, ShoppingBag, Users, Receipt,
  Package, BarChart2, TrendingDown, Settings,
  Menu, X,
} from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { toast } from 'sonner';
import { getDashboard } from '@/lib/api';
import { cn } from '@/lib/utils';
import { useBusiness } from '@/context/BusinessContext';
import { useDesktopAuth } from '@/context/DesktopAuthContext';

const NAV_ITEMS = [
  { href: '/dashboard',   label: 'ภาพรวม',   icon: PieChart },
  { href: '/',            label: 'POS',       icon: LayoutDashboard },
  { href: '/orders',      label: 'ออเดอร์',  icon: ShoppingBag },
  { href: '/customers',   label: 'ลูกค้า',   icon: Users },
  { href: '/receivables', label: 'ลูกหนี้',  icon: Receipt },
  { href: '/products',    label: 'สินค้า',   icon: Package },
  { href: '/reports',     label: 'สรุปยอด',  icon: BarChart2 },
  { href: '/expenses',    label: 'รายจ่าย',  icon: TrendingDown },
];

const PALETTE = ['#C084FC', '#60A5FA', '#34D399', '#FBBF24', '#F87171', '#A78BFA', '#FB923C'];

function avatarBg(name: string): string {
  if (name === 'Korat Air & Sound') return '#3B3A36';
  let h = 0;
  for (const c of name) h = (h << 5) - h + c.charCodeAt(0);
  return PALETTE[Math.abs(h) % PALETTE.length];
}

function BusinessAvatar({ name, size = 22 }: { name: string; size?: number }) {
  return (
    <div
      className="flex items-center justify-center shrink-0 text-white font-bold select-none"
      style={{
        width: size,
        height: size,
        background: avatarBg(name),
        borderRadius: 6,
        fontSize: Math.floor(size * 0.5),
        lineHeight: 1,
      }}
    >
      {name.charAt(0).toUpperCase()}
    </div>
  );
}

function LiveClock() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(id);
  }, []);
  return (
    <div className="px-3 py-3">
      <p className="font-mono text-[13px] font-semibold text-[#111110] tabular-nums leading-none">
        {now.toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
      </p>
      <p className="text-[10px] text-[#6B6865] mt-1">
        {now.toLocaleDateString('th-TH', { weekday: 'short', day: 'numeric', month: 'short' })}
      </p>
    </div>
  );
}

function BusinessIdentity() {
  const { selected } = useBusiness();
  return (
    <div className="flex items-center gap-2 px-4 pt-4 pb-3">
      {selected && <BusinessAvatar name={selected.name} size={24} />}
      <div className="min-w-0">
        <p className="text-[12px] font-bold text-[#111110] truncate">{selected?.name}</p>
        <p className="text-[10px] text-[#8A8784] tracking-wide">SINGLE BUSINESS</p>
      </div>
    </div>
  );
}

function NavItem({
  href,
  label,
  icon: Icon,
  badge,
  onClick,
}: {
  href: string;
  label: string;
  icon: React.ElementType;
  badge?: number;
  onClick?: () => void;
}) {
  const { pathname } = useLocation();
  const active = href === '/' ? pathname === '/' : pathname.startsWith(href);
  return (
    <Link
      to={href}
      onClick={onClick}
      className={cn(
        'flex items-center gap-2.5 mx-2 px-2 rounded-[6px] h-8 text-[13px] font-medium transition-colors duration-100',
        active
          ? 'bg-[#2D2C28] text-white'
          : 'text-[#1A1917] hover:bg-[#ECEAE6] hover:text-[#111110]',
      )}
    >
      <Icon
        className={cn('h-4 w-4 shrink-0', active ? 'text-white' : 'text-[#4A4845]')}
        strokeWidth={active ? 2 : 1.75}
      />
      <span className="flex-1">{label}</span>
      {badge != null && badge > 0 && (
        <span className={cn(
          'text-[10px] font-bold min-w-[18px] h-[18px] rounded-full flex items-center justify-center px-1 tabular-nums',
          active ? 'bg-white/20 text-white' : 'bg-amber-400 text-white',
        )}>
          {badge > 99 ? '99+' : badge}
        </span>
      )}
    </Link>
  );
}

function SidebarContent({ onClose }: { onClose?: () => void }) {
  const { user, permissions, logout } = useDesktopAuth();
  const { data: dash } = useQuery({
    queryKey: ['dashboard'],
    queryFn: getDashboard,
    staleTime: 60_000,
    retry: false,
    refetchInterval: 120_000,
  });
  const activeCount = dash?.active?.count ?? 0;
  const canOpenSecurity = permissions.includes('users.manage') || permissions.includes('backup.create');
  const navItems = canOpenSecurity
    ? [...NAV_ITEMS, { href: '/settings/security', label: 'ความปลอดภัย', icon: Settings }]
    : NAV_ITEMS;

  return (
    <div className="flex flex-col h-full overflow-hidden">
      <BusinessIdentity />
      <nav className="flex-1 flex flex-col gap-0.5 pt-1 overflow-y-auto">
        {navItems.map((item) => (
          <NavItem
            key={item.href}
            {...item}
            badge={item.href === '/orders' ? activeCount : undefined}
            onClick={onClose}
          />
        ))}
      </nav>
      <div className="border-t border-[#F0EDE8] mt-2">
        <LiveClock />
      </div>
      {user && (
        <div className="border-t border-[#E5E2DC] px-3 py-3">
          <p className="truncate text-xs font-semibold text-[#252421]">{user.fullName}</p>
          <p className="mt-0.5 text-[10px] text-[#77736D]">{user.roles.join(' · ')}</p>
          <button
            type="button"
            onClick={() => {
              logout().catch((error: unknown) => toast.error(String(error)));
              onClose?.();
            }}
            className="mt-2 text-xs font-medium text-[#8A2925] hover:underline"
          >
            ออกจากระบบ
          </button>
        </div>
      )}
    </div>
  );
}

export default function Sidebar() {
  const [drawerOpen, setDrawerOpen] = useState(false);
  const { selected } = useBusiness();

  return (
    <>
      {/* Sidebar — shows on md (768px) and up */}
      <aside className="no-print hidden md:flex flex-col w-60 sticky top-0 h-screen shrink-0 bg-[#FAFAF8]">
        <SidebarContent />
      </aside>

      {/* Mobile top bar — phones only (below md) */}
      <header className="no-print md:hidden fixed top-0 left-0 right-0 z-30 h-12 bg-[#FAFAF8] flex items-center px-3 gap-2.5">
        <button
          onClick={() => setDrawerOpen(true)}
          className="h-8 w-8 flex items-center justify-center rounded-[6px] hover:bg-[#F0EDE8] transition-colors"
          aria-label="เปิดเมนู"
        >
          <Menu className="h-5 w-5 text-[#111110]" />
        </button>
        {selected && <BusinessAvatar name={selected.name} size={22} />}
        <span className="text-[13px] font-medium text-[#111110] truncate flex-1">
          {selected?.name ?? ''}
        </span>
      </header>

      {/* Mobile overlay */}
      <div
        className={cn(
          'md:hidden fixed inset-0 z-40 bg-black/25 transition-opacity duration-200',
          drawerOpen ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none',
        )}
        onClick={() => setDrawerOpen(false)}
      />

      {/* Mobile drawer */}
      <div
        className={cn(
          'md:hidden fixed top-0 left-0 bottom-0 z-50 w-64 bg-[#FAFAF8] shadow-xl transition-transform duration-200 ease-out',
          drawerOpen ? 'translate-x-0' : '-translate-x-full',
        )}
      >
        <div className="flex items-center justify-between px-3 h-12 border-b border-[#F0EDE8] shrink-0">
          <span className="text-[13px] font-semibold text-[#111110]">เมนู</span>
          <button
            onClick={() => setDrawerOpen(false)}
            className="h-8 w-8 flex items-center justify-center rounded-[6px] hover:bg-[#F0EDE8] transition-colors"
          >
            <X className="h-4 w-4 text-[#4A4845]" />
          </button>
        </div>
        <div className="h-[calc(100%-3rem)]">
          <SidebarContent onClose={() => setDrawerOpen(false)} />
        </div>
      </div>
    </>
  );
}
