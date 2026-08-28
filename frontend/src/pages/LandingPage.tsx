import { useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { Car, BarChart2, Users, Receipt, Package, PieChart, LayoutDashboard, Menu, X, Check, ArrowRight } from 'lucide-react';

// ── Product Mockup (unchanged — it's good) ────────────────────────────────────

function ProductMockup() {
  return (
    <div className="relative w-full">
      <div className="relative bg-[#141412] rounded-[18px] border border-white/[0.08] overflow-hidden shadow-[0_40px_100px_rgba(0,0,0,0.7)]">
        {/* Window chrome */}
        <div className="flex items-center gap-1.5 px-4 py-3 border-b border-white/[0.06] bg-[#0F0F0D]">
          <div className="w-2.5 h-2.5 rounded-full bg-[#FF5F57]" />
          <div className="w-2.5 h-2.5 rounded-full bg-[#FEBC2E]" />
          <div className="w-2.5 h-2.5 rounded-full bg-[#28C840]" />
          <div className="flex-1 mx-4 h-5 rounded-md bg-white/[0.04] flex items-center justify-center">
            <span className="text-[10px] text-white/20 font-mono select-none">audithebob.art</span>
          </div>
        </div>
        {/* App layout */}
        <div className="flex" style={{ height: 320 }}>
          {/* Sidebar */}
          <div className="w-44 border-r border-white/[0.06] bg-[#0F0F0D] flex flex-col py-3 shrink-0">
            <div className="flex items-center gap-2 px-3 py-2 mb-3">
              <div className="w-5 h-5 rounded-[5px] bg-[#E8C547] flex items-center justify-center shrink-0">
                <Car className="h-2.5 w-2.5 text-[#1A1814]" strokeWidth={2.5} />
              </div>
              <span className="text-[10px] font-bold text-white/60 truncate">Korat Air & Sound</span>
            </div>
            {[
              { label: 'ภาพรวม',  Icon: PieChart,       active: false, badge: 0 },
              { label: 'POS',     Icon: LayoutDashboard, active: true,  badge: 0 },
              { label: 'ออเดอร์', Icon: Package,         active: false, badge: 4 },
              { label: 'ลูกค้า',  Icon: Users,           active: false, badge: 0 },
              { label: 'สรุปยอด', Icon: BarChart2,       active: false, badge: 0 },
            ].map(({ label, Icon, active, badge }) => (
              <div key={label} className={`flex items-center gap-2 mx-2 px-2 py-1.5 rounded-md text-[11px] mb-0.5 ${active ? 'bg-[#2D2C28] text-white' : 'text-white/30'}`}>
                <Icon className="h-3 w-3 shrink-0" strokeWidth={active ? 2 : 1.5} />
                <span className="flex-1">{label}</span>
                {badge > 0 && <span className="text-[8px] font-bold bg-amber-400 text-white px-1.5 rounded-full">{badge}</span>}
              </div>
            ))}
          </div>

          {/* POS */}
          <div className="flex-1 flex overflow-hidden">
            <div className="flex-1 flex flex-col bg-[#141412]">
              <div className="px-3 py-2.5 border-b border-white/[0.06]">
                <div className="h-7 rounded-lg bg-white/[0.05] border border-white/[0.07] flex items-center px-3 gap-2">
                  <span className="text-[10px] text-[#E8C547]/70 font-mono font-bold">5กก 1234</span>
                  <span className="text-[10px] text-white/30">· สมชาย ใจดี</span>
                  <div className="ml-auto w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                </div>
              </div>
              <div className="flex gap-1.5 px-3 py-2">
                {['ทั้งหมด','ค่าแรง','ฟิล์ม','แอร์'].map((t, i) => (
                  <div key={t} className={`px-2.5 py-1 rounded-full text-[9px] font-medium ${i === 0 ? 'bg-[#2D2C28] text-white' : 'bg-white/[0.04] text-white/30'}`}>{t}</div>
                ))}
              </div>
              <div className="grid grid-cols-3 gap-2 px-3">
                {[['ติดตั้งฟิล์ม','2,500'],['ซ่อมแอร์','1,200'],['น้ำยาแอร์','350'],['เปลี่ยนผ้าเบรก','800'],['ค่าแรง','500'],['ฟิล์มกันรอย','990']].map(([name, price]) => (
                  <div key={name} className="bg-white/[0.03] rounded-xl p-2.5 border border-white/[0.05] hover:border-white/[0.12] transition-colors cursor-pointer">
                    <p className="text-[9px] text-white/40 leading-tight mb-1">{name}</p>
                    <p className="font-mono text-[10px] font-bold text-white/60">฿{price}</p>
                  </div>
                ))}
              </div>
            </div>
            {/* Bill panel */}
            <div className="w-40 border-l border-white/[0.06] bg-[#0F0F0D] flex flex-col shrink-0">
              <div className="bg-[#2D2C28] px-3 py-2.5">
                <p className="text-[9px] text-white/35 font-mono">บิล #KS-2840</p>
                <p className="text-[11px] font-bold text-white mt-0.5">สมชาย ใจดี</p>
              </div>
              <div className="flex-1 px-2.5 py-2 space-y-1.5">
                {[['ติดตั้งฟิล์ม','2,500'],['น้ำยาแอร์ R134a','350'],['ค่าแรง','300']].map(([name,price]) => (
                  <div key={name} className="bg-white/[0.04] rounded-lg px-2 py-1.5">
                    <p className="text-[8.5px] text-white/40 truncate">{name}</p>
                    <p className="font-mono text-[10px] font-bold text-white/60">฿{price}</p>
                  </div>
                ))}
              </div>
              <div className="border-t border-white/[0.06] px-2.5 py-2.5 space-y-2">
                <div className="flex justify-between items-center">
                  <span className="text-[9px] text-white/25">รวม</span>
                  <span className="font-mono text-[13px] font-black text-[#E8C547]">฿3,150</span>
                </div>
                <div className="bg-[#3B3A36] hover:bg-[#4A4845] rounded-xl py-2 text-center cursor-pointer transition-colors">
                  <p className="text-[9px] font-bold text-white">ชำระเงิน</p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

// ── Navbar ─────────────────────────────────────────────────────────────────────

function Navbar() {
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  return (
    <nav className="fixed top-0 inset-x-0 z-50 h-14 flex items-center px-6 sm:px-8 bg-[#0C0C0A]/90 backdrop-blur-xl border-b border-white/[0.06]">
      <div className="flex items-center gap-2 flex-1">
        <div className="w-7 h-7 rounded-[8px] bg-[#E8C547] flex items-center justify-center shrink-0">
          <Car className="h-3.5 w-3.5 text-[#1A1814]" strokeWidth={2.5} />
        </div>
        <span className="font-black text-white text-[15px] tracking-tight">Korat<span className="text-[#E8C547]">POS</span></span>
      </div>
      <div className="hidden md:flex items-center gap-7">
        {[['#how', 'วิธีทำงาน'], ['#pricing', 'ราคา']].map(([href, label]) => (
          <a key={href} href={href} className="text-sm text-white/35 hover:text-white/70 transition-colors">{label}</a>
        ))}
      </div>
      <div className="flex items-center gap-2 ml-6">
        <button onClick={() => navigate('/select')} className="hidden sm:block text-sm text-white/35 hover:text-white/60 transition-colors px-2">
          เข้าสู่ระบบ
        </button>
        <button onClick={() => navigate('/signup')} className="h-9 px-5 bg-[#E8C547] hover:bg-[#F0CE52] text-[#1A1814] text-[13px] font-bold rounded-xl transition-colors">
          เริ่มใช้ฟรี
        </button>
        <button onClick={() => setOpen(v => !v)} className="md:hidden h-9 w-9 flex items-center justify-center rounded-xl hover:bg-white/[0.06] transition-colors">
          {open ? <X className="h-4 w-4 text-white" /> : <Menu className="h-4 w-4 text-white" />}
        </button>
      </div>
      {open && (
        <div className="absolute top-full inset-x-0 bg-[#0C0C0A] border-b border-white/[0.06] py-1 md:hidden">
          {[['#how','วิธีทำงาน'],['#pricing','ราคา'],['/select','เข้าสู่ระบบ']].map(([href, label]) => (
            <a key={href} href={href} onClick={() => setOpen(false)}
              className="block px-6 py-3.5 text-sm text-white/50 hover:text-white border-b border-white/[0.04] last:border-0">{label}</a>
          ))}
        </div>
      )}
    </nav>
  );
}

// ── Page ───────────────────────────────────────────────────────────────────────

export default function LandingPage() {
  const navigate = useNavigate();

  return (
    <div className="min-h-screen bg-[#0C0C0A] text-white overflow-x-hidden">
      <Navbar />

      {/* ── HERO — split layout ──────────────────────────────────────────────── */}
      <section className="min-h-screen pt-14 flex items-center">
        <div className="w-full max-w-7xl mx-auto px-6 sm:px-10 grid grid-cols-1 lg:grid-cols-[2fr_3fr] gap-12 lg:gap-20 items-center py-20 lg:py-0">

          {/* Left: copy */}
          <div>
            <p className="text-[11px] font-semibold text-[#E8C547]/70 tracking-[0.2em] uppercase mb-8">
              ร้านแอร์รถยนต์ · ฟิล์ม · ประดับยนต์
            </p>
            <h1 className="font-black leading-[1.0] tracking-tight mb-8" style={{ fontSize: 'clamp(3rem,7vw,5.5rem)' }}>
              ค้นทะเบียน
              <br />
              <span className="text-[#E8C547]">บิลออก</span>
              <br />
              ทันที
            </h1>
            <p className="text-white/40 leading-relaxed mb-10 max-w-[340px]" style={{ fontSize: 'clamp(0.9rem,2vw,1.05rem)' }}>
              พิมพ์ทะเบียนรถ — ชื่อลูกค้า ประวัติรถ และราคาเดิมขึ้นเอง
              ไม่ต้องพิมพ์ซ้ำ ออกบิลได้ทันที ใช้ได้จากมือถือ
            </p>
            <div className="flex flex-col sm:flex-row gap-3">
              <button
                onClick={() => navigate('/signup')}
                className="h-12 px-8 bg-[#E8C547] hover:bg-[#F0CE52] text-[#1A1814] font-bold rounded-xl transition-colors text-sm flex items-center gap-2"
              >
                เริ่มใช้ฟรี <ArrowRight className="h-4 w-4" />
              </button>
              <button
                onClick={() => navigate('/select')}
                className="h-12 px-7 border border-white/[0.1] text-white/50 hover:text-white hover:border-white/20 rounded-xl transition-all text-sm"
              >
                มีบัญชีแล้ว →
              </button>
            </div>
            <p className="text-[11px] text-white/20 mt-5">ไม่ต้องใช้บัตรเครดิต · ยกเลิกได้ทุกเมื่อ</p>
          </div>

          {/* Right: mockup */}
          <ProductMockup />
        </div>
      </section>

      {/* ── QUOTE ────────────────────────────────────────────────────────────── */}
      <section className="border-y border-white/[0.06] py-14 px-6">
        <div className="max-w-2xl mx-auto text-center">
          <p className="text-white/55 leading-relaxed" style={{ fontSize: 'clamp(1rem,2.5vw,1.2rem)' }}>
            "ก่อนใช้ KoratPOS ต้องพิมพ์ชื่อลูกค้าทุกครั้ง
            ตอนนี้ค้นทะเบียนปุ๊บ ข้อมูลออกเลย ประหยัดเวลาต่อบิลไปมาก"
          </p>
          <div className="flex items-center justify-center gap-2.5 mt-6">
            <div className="w-7 h-7 rounded-full bg-[#3B3A36] flex items-center justify-center text-[11px] font-bold text-white/60 shrink-0">ส</div>
            <div className="text-left">
              <p className="text-[12px] font-semibold text-white/50">สมชาย</p>
              <p className="text-[11px] text-white/25">ร้านประดับยนต์ โคราช</p>
            </div>
          </div>
        </div>
      </section>

      {/* ── HOW IT WORKS ─────────────────────────────────────────────────────── */}
      <section id="how" className="py-24 px-6 max-w-5xl mx-auto">
        <div className="mb-14">
          <p className="text-[11px] font-semibold text-[#E8C547]/70 tracking-[0.2em] uppercase mb-4">วิธีทำงาน</p>
          <h2 className="font-black tracking-tight" style={{ fontSize: 'clamp(1.8rem,4vw,3rem)' }}>
            เปิดบิลได้ใน 3 ขั้นตอน
          </h2>
        </div>

        <div className="space-y-px">
          {[
            {
              n: '01',
              title: 'ค้นทะเบียนรถ',
              desc: 'พิมพ์เลขทะเบียน — ระบบดึงชื่อลูกค้า ประวัติงาน และราคาครั้งล่าสุดขึ้นเองอัตโนมัติ',
              detail: (
                <div className="bg-[#141412] rounded-xl border border-white/[0.07] px-4 py-3 font-mono text-[12px]">
                  <span className="text-white/25">ค้นหา </span>
                  <span className="text-[#E8C547]">5กก 1234</span>
                  <span className="text-white/25"> → </span>
                  <span className="text-emerald-400">สมชาย ใจดี · Honda Civic · ประวัติ 12 ครั้ง</span>
                </div>
              ),
            },
            {
              n: '02',
              title: 'เลือกบริการ',
              desc: 'เพิ่มค่าแรง อะไหล่ หรือบริการจากรายการที่ตั้งไว้ ราคาขึ้นเองทันที แก้ไขได้ทุกอย่าง',
              detail: (
                <div className="flex gap-2 flex-wrap">
                  {[['ติดตั้งฟิล์ม','฿2,500'],['น้ำยาแอร์','฿350'],['ค่าแรง','฿300']].map(([name, price]) => (
                    <div key={name} className="bg-[#141412] border border-white/[0.07] rounded-lg px-3 py-2 flex items-center gap-2">
                      <span className="text-[11px] text-white/50">{name}</span>
                      <span className="font-mono text-[11px] text-[#E8C547] font-bold">{price}</span>
                    </div>
                  ))}
                  <div className="bg-[#E8C547]/10 border border-[#E8C547]/20 rounded-lg px-3 py-2">
                    <span className="font-mono text-[11px] text-[#E8C547] font-bold">รวม ฿3,150</span>
                  </div>
                </div>
              ),
            },
            {
              n: '03',
              title: 'พิมพ์บิล',
              desc: 'กดพิมพ์ — บิลความร้อน 58mm ออกทันที คมชัดด้วยเทคโนโลยี Canvas rendering ใบเสร็จบันทึกอัตโนมัติ',
              detail: (
                <div className="bg-[#141412] rounded-xl border border-white/[0.07] px-4 py-3 flex items-center gap-3">
                  <div className="w-8 h-8 rounded-lg bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center shrink-0">
                    <Receipt className="h-4 w-4 text-emerald-400" />
                  </div>
                  <div>
                    <p className="text-[11px] text-white/60 font-medium">บิล #KS-2840 · ชำระแล้ว</p>
                    <p className="text-[10px] text-white/25 mt-0.5">สมชาย ใจดี · ฿3,150 · กดพิมพ์แล้ว</p>
                  </div>
                  <span className="ml-auto text-[10px] text-emerald-400 font-semibold">✓ เสร็จ</span>
                </div>
              ),
            },
          ].map(({ n, title, desc, detail }, i) => (
            <div key={n} className={`grid grid-cols-1 lg:grid-cols-[280px_1fr] gap-6 lg:gap-16 py-10 ${i < 2 ? 'border-b border-white/[0.06]' : ''}`}>
              <div>
                <span className="font-mono text-[11px] text-white/20 font-semibold">{n}</span>
                <h3 className="text-[18px] font-black text-white mt-1 mb-2">{title}</h3>
                <p className="text-[13px] text-white/35 leading-relaxed">{desc}</p>
              </div>
              <div className="flex items-center">{detail}</div>
            </div>
          ))}
        </div>
      </section>

      {/* ── PRICING ──────────────────────────────────────────────────────────── */}
      <section id="pricing" className="border-t border-white/[0.06] py-24 px-6">
        <div className="max-w-3xl mx-auto">
          <div className="mb-14">
            <p className="text-[11px] font-semibold text-[#E8C547]/70 tracking-[0.2em] uppercase mb-4">ราคา</p>
            <h2 className="font-black tracking-tight" style={{ fontSize: 'clamp(1.8rem,4vw,3rem)' }}>
              เริ่มฟรี ขยายตามร้าน
            </h2>
            <p className="text-white/30 mt-3 text-sm">ทดลองทุกฟีเจอร์ฟรี 30 วัน ไม่ต้องใช้บัตรเครดิต</p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 divide-y sm:divide-y-0 sm:divide-x divide-white/[0.07] border border-white/[0.07] rounded-2xl overflow-hidden">
            {[
              {
                name: 'ฟรี', price: '฿0', period: '',
                sub: 'เริ่มต้น ไม่จำกัดเวลา',
                features: ['1 ธุรกิจ', 'บิลไม่จำกัด', 'รายงานพื้นฐาน', 'พิมพ์บิล 58mm', 'ลูกค้า CRM'],
                cta: 'เริ่มใช้ฟรี', primary: false,
              },
              {
                name: 'Pro', price: '฿299', period: '/เดือน',
                sub: 'สำหรับร้านที่เติบโต',
                features: ['ทุกอย่างในแผนฟรี', 'หลายธุรกิจ', 'ลูกหนี้เครดิต', 'รายงาน P&L', 'ทีมงานหลายคน', 'Priority support'],
                cta: 'ทดลอง 30 วัน', primary: true,
              },
            ].map((plan) => (
              <div key={plan.name} className="p-8 flex flex-col">
                <div className="mb-6">
                  <p className="text-[11px] text-white/30 mb-1">{plan.sub}</p>
                  <p className="text-lg font-black text-white">{plan.name}</p>
                  <div className="flex items-baseline gap-1 mt-1">
                    <span className="font-mono font-black text-[2.5rem] leading-none text-white">{plan.price}</span>
                    {plan.period && <span className="text-sm text-white/30">{plan.period}</span>}
                  </div>
                </div>
                <ul className="space-y-2.5 flex-1 mb-8">
                  {plan.features.map((f) => (
                    <li key={f} className="flex items-center gap-2.5 text-[13px] text-white/50">
                      <Check className="h-3.5 w-3.5 text-[#E8C547]/60 shrink-0" />
                      {f}
                    </li>
                  ))}
                </ul>
                <button
                  onClick={() => navigate('/signup')}
                  className={`w-full h-11 rounded-xl text-sm font-bold transition-all ${
                    plan.primary
                      ? 'bg-[#E8C547] hover:bg-[#F0CE52] text-[#1A1814]'
                      : 'bg-white/[0.05] hover:bg-white/[0.09] border border-white/[0.1] text-white/60 hover:text-white'
                  }`}
                >
                  {plan.cta}
                </button>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ── FINAL CTA ────────────────────────────────────────────────────────── */}
      <section className="border-t border-white/[0.06] py-28 px-6 text-center">
        <h2 className="font-black tracking-tight mb-6" style={{ fontSize: 'clamp(2rem,5vw,3.5rem)' }}>
          พร้อมใช้วันนี้ไหม?
        </h2>
        <button
          onClick={() => navigate('/signup')}
          className="h-14 px-12 bg-[#E8C547] hover:bg-[#F0CE52] text-[#1A1814] font-black text-[15px] rounded-2xl transition-colors inline-flex items-center gap-3"
        >
          เริ่มใช้ฟรี <ArrowRight className="h-5 w-5" />
        </button>
        <p className="text-[12px] text-white/20 mt-5">ไม่ต้องใช้บัตรเครดิต · ยกเลิกได้ทุกเมื่อ · ข้อมูลเป็นของคุณ</p>
      </section>

      {/* ── FOOTER ───────────────────────────────────────────────────────────── */}
      <footer className="border-t border-white/[0.06] py-8 px-6">
        <div className="max-w-5xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            <div className="w-6 h-6 rounded-[7px] bg-[#E8C547] flex items-center justify-center shrink-0">
              <Car className="h-3 w-3 text-[#1A1814]" strokeWidth={2.5} />
            </div>
            <span className="font-black text-white text-sm">Korat<span className="text-[#E8C547]">POS</span></span>
          </div>
          <div className="flex gap-6">
            <Link to="/privacy" className="text-[12px] text-white/22 hover:text-white/45 transition-colors">นโยบายความเป็นส่วนตัว</Link>
            <Link to="/terms" className="text-[12px] text-white/22 hover:text-white/45 transition-colors">ข้อตกลงการใช้งาน</Link>
          </div>
          <p className="text-[12px] text-white/18">© 2026 KoratPOS</p>
        </div>
      </footer>
    </div>
  );
}
