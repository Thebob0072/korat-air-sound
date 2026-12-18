import { useMemo, useState } from 'react';
import {
  ArrowRight,
  Bell,
  Check,
  CheckCircle2,
  ChevronRight,
  CircleAlert,
  Clock3,
  CreditCard,
  LayoutDashboard,
  Plus,
  RotateCcw,
  Search,
  ShoppingBag,
  Users,
  Wrench,
  X,
} from 'lucide-react';
import '@/styles/design-preview.css';

type Direction = 'dispatch' | 'ledger';
type JobStatus = 'ตรวจเช็ก' | 'กำลังดำเนินการ' | 'รออะไหล่' | 'รอส่งมอบ' | 'ส่งมอบแล้ว';
type JobFilter = 'ทั้งหมด' | 'กำลังทำ' | 'รออะไหล่' | 'รอส่งมอบ';

interface WorkshopJob {
  id: string;
  plate: string;
  customer: string;
  vehicle: string;
  concern: string;
  technician: string;
  status: JobStatus;
  estimate: number;
  bay: string;
}

interface Activity {
  time: string;
  text: string;
  detail: string;
}

const INITIAL_JOBS: WorkshopJob[] = [
  { id: 'RO-0619-018', plate: 'กข 1234', customer: 'ลูกค้าตัวอย่าง 01', vehicle: 'Toyota Yaris · 2021', concern: 'ตรวจเช็กระบบแอร์ / ลมไม่เย็น', technician: 'ช่างตัวอย่าง A', status: 'กำลังดำเนินการ', estimate: 1850, bay: 'ช่อง 02' },
  { id: 'RO-0619-017', plate: 'ขค 5678', customer: 'ลูกค้าตัวอย่าง 02', vehicle: 'Honda City · 2020', concern: 'ติดฟิล์มกรองแสง รอบคัน', technician: 'ช่างตัวอย่าง B', status: 'รออะไหล่', estimate: 4200, bay: 'รออะไหล่' },
  { id: 'RO-0619-016', plate: 'งจ 2468', customer: 'ลูกค้าตัวอย่าง 03', vehicle: 'Isuzu D-Max · 2022', concern: 'เปลี่ยนลำโพงคู่หน้า', technician: 'ช่างตัวอย่าง A', status: 'รอส่งมอบ', estimate: 2600, bay: 'จุดตรวจรับ' },
  { id: 'RO-0619-015', plate: 'กท 9001', customer: 'ลูกค้าตัวอย่าง 04', vehicle: 'Mazda 2 · 2019', concern: 'ติดตั้งกล้องติดรถยนต์', technician: 'ยังไม่มอบหมาย', status: 'ตรวจเช็ก', estimate: 800, bay: 'รอตรวจ' },
];

const INITIAL_ACTIVITY: Activity[] = [
  { time: '10:42', text: 'เริ่มดำเนินงาน', detail: 'RO-0619-018 · ช่อง 02' },
  { time: '10:18', text: 'รับรถเข้าตรวจเช็ก', detail: 'RO-0619-015 · กท 9001' },
  { time: '09:56', text: 'บันทึกรับชำระ', detail: 'บิลตัวอย่าง · ฿2,450' },
];

const FILTERS: JobFilter[] = ['ทั้งหมด', 'กำลังทำ', 'รออะไหล่', 'รอส่งมอบ'];
const CURRENCY = new Intl.NumberFormat('th-TH', { style: 'currency', currency: 'THB', maximumFractionDigits: 0 });
const NEXT_STATUS: Partial<Record<JobStatus, JobStatus>> = {
  'ตรวจเช็ก': 'กำลังดำเนินการ',
  'กำลังดำเนินการ': 'รออะไหล่',
  'รออะไหล่': 'รอส่งมอบ',
  'รอส่งมอบ': 'ส่งมอบแล้ว',
};

function formatMoney(value: number) {
  return CURRENCY.format(value);
}

function statusKey(status: JobStatus) {
  if (status === 'กำลังดำเนินการ') return 'active';
  if (status === 'รออะไหล่') return 'parts';
  if (status === 'รอส่งมอบ') return 'ready';
  if (status === 'ส่งมอบแล้ว') return 'done';
  return 'check';
}

function matchesFilter(job: WorkshopJob, filter: JobFilter) {
  if (filter === 'ทั้งหมด') return job.status !== 'ส่งมอบแล้ว';
  if (filter === 'กำลังทำ') return job.status === 'กำลังดำเนินการ' || job.status === 'ตรวจเช็ก';
  if (filter === 'รออะไหล่') return job.status === 'รออะไหล่';
  return job.status === 'รอส่งมอบ';
}

function ExploreBar({
  direction,
  onChange,
}: {
  direction: Direction;
  onChange: (value: Direction) => void;
}) {
  return (
    <div className="kx-explorebar">
      <div className="kx-explore-intro">
        <span className="kx-explore-mark">K</span>
        <span><strong>Design exploration</strong><small>Dashboard · ยังไม่ใช่ Design System ที่อนุมัติแล้ว</small></span>
      </div>
      <div className="kx-direction-switch" role="group" aria-label="เปรียบเทียบแนวทาง Dashboard">
        <button className={direction === 'dispatch' ? 'is-selected' : ''} onClick={() => onChange('dispatch')}>
          <span>A</span> Service Bay Dispatch
        </button>
        <button className={direction === 'ledger' ? 'is-selected' : ''} onClick={() => onChange('ledger')}>
          <span>B</span> Operations Ledger
        </button>
      </div>
      <span className="kx-not-approved">ต้นแบบเพื่อรับความเห็น</span>
    </div>
  );
}

function StatusLabel({ status }: { status: JobStatus }) {
  return <span className={`kx-status kx-status-${statusKey(status)}`}><i />{status}</span>;
}

function LicensePlate({ plate }: { plate: string }) {
  return <span className="kx-plate"><small>TH</small><strong>{plate}</strong></span>;
}

function JobRow({
  job,
  selected,
  onSelect,
}: {
  job: WorkshopJob;
  selected: boolean;
  onSelect: () => void;
}) {
  return (
    <button className={`kx-job-row${selected ? ' is-selected' : ''}`} onClick={onSelect}>
      <LicensePlate plate={job.plate} />
      <span className="kx-job-main">
        <span className="kx-job-number">{job.id}</span>
        <strong>{job.concern}</strong>
        <small>{job.customer} <i>·</i> {job.vehicle}</small>
      </span>
      <span className="kx-job-tech"><small>ผู้รับผิดชอบ</small><strong>{job.technician}</strong></span>
      <span className="kx-job-status"><StatusLabel status={job.status} /><small>{job.bay}</small></span>
      <span className="kx-job-amount">{formatMoney(job.estimate)}</span>
      <ChevronRight className="kx-job-chevron" size={15} />
    </button>
  );
}

function DispatchView({
  jobs,
  activity,
  selectedJob,
  filter,
  search,
  onFilter,
  onSearch,
  onSelectJob,
  onAdvanceJob,
  onOpenNotice,
  onReset,
}: {
  jobs: WorkshopJob[];
  activity: Activity[];
  selectedJob: WorkshopJob | null;
  filter: JobFilter;
  search: string;
  onFilter: (filter: JobFilter) => void;
  onSearch: (value: string) => void;
  onSelectJob: (job: WorkshopJob | null) => void;
  onAdvanceJob: (job: WorkshopJob) => void;
  onOpenNotice: (message: string) => void;
  onReset: () => void;
}) {
  const visibleJobs = jobs.filter((job) => {
    const query = search.trim().toLocaleLowerCase('th');
    const matchesSearch = !query || [job.plate, job.customer, job.vehicle, job.concern, job.id]
      .some((value) => value.toLocaleLowerCase('th').includes(query));
    return matchesFilter(job, filter) && matchesSearch;
  });
  const active = jobs.filter((job) => job.status === 'กำลังดำเนินการ' || job.status === 'ตรวจเช็ก').length;
  const waiting = jobs.filter((job) => job.status === 'รออะไหล่').length;
  const ready = jobs.filter((job) => job.status === 'รอส่งมอบ').length;

  return (
    <div className="kx-workspace kx-dispatch">
      <header className="kx-appbar">
        <div className="kx-wordmark">
          <span className="kx-emblem"><span>K</span><i /></span>
          <span><strong>KORAT AIR &amp; SOUND</strong><small>PRECISION WORKSHOP MANAGEMENT</small></span>
        </div>
        <div className="kx-appbar-center"><span className="kx-workshop-id">WORKSHOP <strong>01</strong></span><span className="kx-appbar-divider" /><span>สำนักงานใหญ่ · นครราชสีมา</span></div>
        <div className="kx-appbar-right"><span className="kx-live"><i /> DEMO DATA</span><button aria-label="การแจ้งเตือน" className="kx-bell"><Bell size={17} /></button><span className="kx-user-chip">ท</span></div>
      </header>

      <div className="kx-dispatch-layout">
        <aside className="kx-rail" aria-label="ส่วนงาน">
          <button className="kx-rail-item is-current" aria-label="ภาพรวมวันนี้" title="ภาพรวมวันนี้"><LayoutDashboard size={18} /><small>01</small></button>
          <button className="kx-rail-item" aria-label="งานซ่อม" title="งานซ่อม" onClick={() => onOpenNotice('ต้นแบบนี้จำกัดไว้ที่ Dashboard — หน้างานซ่อมเป็นลำดับถัดไป')}><Wrench size={18} /></button>
          <button className="kx-rail-item" aria-label="ลูกค้า" title="ลูกค้า" onClick={() => onOpenNotice('หน้าลูกค้ายังอยู่นอกขอบเขต Prototype รอบนี้')}><Users size={18} /></button>
          <button className="kx-rail-item" aria-label="จุดขาย" title="จุดขาย" onClick={() => onOpenNotice('หน้า POS ยังอยู่นอกขอบเขต Prototype รอบนี้')}><ShoppingBag size={18} /></button>
          <span className="kx-rail-spacer" />
          <span className="kx-rail-footer">KAS<br />01</span>
        </aside>

        <main className="kx-dashboard">
          <div className="kx-dashboard-head">
            <div className="kx-title-lockup">
              <p className="kx-kicker"><span>DAILY SERVICE CONTROL</span><i /> วันศุกร์ · 19 มิถุนายน 2569</p>
              <h1>ศูนย์งานวันนี้<span>.</span></h1>
              <p>ภาพรวมงานในอู่ — คิวงาน สถานะ และรายการที่ต้องส่งต่อ</p>
            </div>
            <button className="kx-primary-action" onClick={() => onOpenNotice('ปุ่มรับรถเป็นตัวอย่างการจัดวาง — ขั้นตอนเปิดใบรับรถยังไม่อยู่ใน Prototype Dashboard')}>
              <Plus size={16} /> รับรถเข้าซ่อม
            </button>
          </div>

          <section className="kx-revenue-line" aria-label="ยอดขายวันนี้ ตัวอย่าง">
            <div className="kx-revenue-label"><span className="kx-red-index">01</span><span>ยอดขายวันนี้ <small>ข้อมูลตัวอย่าง</small></span></div>
            <strong>{formatMoney(12450)}</strong>
            <div className="kx-revenue-meta"><span>8 รายการ</span><i /><span>อัปเดต 10:45 น.</span></div>
            <span className="kx-revenue-note">ยอดรับชำระ <b>10,000</b> <span>·</span> รอชำระ <b>2,450</b></span>
          </section>

          <div className="kx-operations-grid">
            <section className="kx-queue">
              <div className="kx-section-title">
                <div><p className="kx-index-label">WORKSHOP QUEUE <span>02—05</span></p><h2>คิวงานในอู่ <b>{jobs.filter((job) => job.status !== 'ส่งมอบแล้ว').length}</b></h2></div>
                <button className="kx-quiet-action" onClick={onReset}><RotateCcw size={13} /> รีเซ็ตข้อมูล</button>
              </div>
              <div className="kx-queue-tools">
                <div className="kx-filters" role="group" aria-label="กรองคิวงาน">
                  {FILTERS.map((item) => <button key={item} className={filter === item ? 'is-active' : ''} onClick={() => onFilter(item)}>{item}{item === 'ทั้งหมด' && <b>{jobs.filter((job) => job.status !== 'ส่งมอบแล้ว').length}</b>}</button>)}
                </div>
                <label className="kx-search"><Search size={15} /><input value={search} onChange={(event) => onSearch(event.target.value)} placeholder="ทะเบียน / ลูกค้า" /></label>
              </div>
              <div className="kx-queue-head"><span>รถ / รายละเอียดงาน</span><span>ผู้รับผิดชอบ</span><span>สถานะ / จุดจอด</span><span className="kx-right">ประมาณการ</span><span /></div>
              <div className="kx-job-list">
                {visibleJobs.map((job) => <JobRow key={job.id} job={job} selected={selectedJob?.id === job.id} onSelect={() => onSelectJob(selectedJob?.id === job.id ? null : job)} />)}
                {visibleJobs.length === 0 && <div className="kx-no-jobs"><Search size={18} /><strong>ไม่พบงานในคิวนี้</strong><span>ลองเปลี่ยนตัวกรองหรือคำค้น</span></div>}
              </div>
              <div className="kx-queue-foot"><span>แสดง {visibleJobs.length} จาก {jobs.filter((job) => job.status !== 'ส่งมอบแล้ว').length} งานที่ยังเปิดอยู่</span><span>ข้อมูลสมมติ · ไม่ได้อ่านจากระบบจริง</span></div>
            </section>

            <aside className="kx-ops-aside">
              {selectedJob ? (
                <JobDetail job={selectedJob} onClose={() => onSelectJob(null)} onAdvance={() => onAdvanceJob(selectedJob)} />
              ) : (
                <AttentionPanel active={active} waiting={waiting} ready={ready} onFilter={onFilter} />
              )}

              <section className="kx-activity">
                <div className="kx-aside-heading"><h2>บันทึกหน้างาน</h2><span>LIVE PREVIEW</span></div>
                <div className="kx-timeline">
                  {activity.slice(0, 4).map((item, index) => (
                    <div className="kx-timeline-item" key={`${item.time}-${item.text}`}>
                      <span className={`kx-timeline-mark${index === 0 ? ' is-new' : ''}`} />
                      <time>{item.time}</time>
                      <span><strong>{item.text}</strong><small>{item.detail}</small></span>
                    </div>
                  ))}
                </div>
              </section>

              <div className="kx-quick-actions">
                <p>ทางลัด</p>
                <button onClick={() => onOpenNotice('แสดงเฉพาะตัวอย่าง Dashboard — เมนูลูกค้ายังไม่เชื่อมระบบ')}><Users size={15} /> ค้นหาลูกค้า <ArrowRight size={13} /></button>
                <button onClick={() => onOpenNotice('แสดงเฉพาะตัวอย่าง Dashboard — POS ยังไม่เชื่อมระบบ')}><CreditCard size={15} /> เปิดจุดขาย <ArrowRight size={13} /></button>
              </div>
            </aside>
          </div>

          <footer className="kx-footline"><span><b>KAS</b> / OPERATIONS DESIGN STUDY</span><span>ต้นแบบข้อมูลจำลอง · ไม่บันทึกลง SQLite หรือ API</span></footer>
        </main>
      </div>
    </div>
  );
}

function AttentionPanel({
  active,
  waiting,
  ready,
  onFilter,
}: {
  active: number;
  waiting: number;
  ready: number;
  onFilter: (filter: JobFilter) => void;
}) {
  return (
    <section className="kx-attention">
      <div className="kx-aside-heading"><div><p className="kx-index-label">SHIFT STATUS</p><h2>จุดที่ต้องจัดการ</h2></div><span className="kx-attention-total">{waiting + ready}</span></div>
      <button className="kx-attention-row" onClick={() => onFilter('รออะไหล่')}>
        <span className="kx-attention-code">A</span><span><strong>รออะไหล่</strong><small>ตรวจสอบกำหนดส่งและแจ้งลูกค้า</small></span><b>{waiting}</b>
      </button>
      <button className="kx-attention-row" onClick={() => onFilter('รอส่งมอบ')}>
        <span className="kx-attention-code">B</span><span><strong>พร้อมส่งมอบ</strong><small>ตรวจเช็กงานและเตรียมรับชำระ</small></span><b>{ready}</b>
      </button>
      <div className="kx-bay-occupancy">
        <div><span>ช่องงานที่กำลังใช้งาน</span><strong>{active} <small>/ 4 ช่อง</small></strong></div>
        <div className="kx-bay-track"><i style={{ width: `${Math.min(100, active * 25)}%` }} /></div>
        <span>คิวตรวจเช็กอีก {Math.max(0, active - 1)} คัน</span>
      </div>
    </section>
  );
}

function JobDetail({
  job,
  onClose,
  onAdvance,
}: {
  job: WorkshopJob;
  onClose: () => void;
  onAdvance: () => void;
}) {
  const nextStatus = NEXT_STATUS[job.status];
  return (
    <section className="kx-job-detail">
      <div className="kx-aside-heading"><div><p className="kx-index-label">JOB INSPECTION</p><h2>รายละเอียดงาน</h2></div><button className="kx-close-detail" aria-label="ปิดรายละเอียด" onClick={onClose}><X size={15} /></button></div>
      <div className="kx-detail-plate"><LicensePlate plate={job.plate} /><StatusLabel status={job.status} /></div>
      <p className="kx-detail-customer">{job.customer}</p>
      <p className="kx-detail-vehicle">{job.vehicle} <span>·</span> {job.bay}</p>
      <div className="kx-detail-rule" />
      <dl className="kx-detail-list">
        <div><dt>ใบงาน</dt><dd>{job.id}</dd></div>
        <div><dt>อาการ / บริการ</dt><dd>{job.concern}</dd></div>
        <div><dt>ผู้รับผิดชอบ</dt><dd>{job.technician}</dd></div>
        <div><dt>ประมาณการ</dt><dd>{formatMoney(job.estimate)}</dd></div>
      </dl>
      {nextStatus ? (
        <button className="kx-advance-button" onClick={onAdvance}>เปลี่ยนเป็น “{nextStatus}” <ArrowRight size={14} /></button>
      ) : <p className="kx-complete-note"><CheckCircle2 size={15} /> ส่งมอบงานแล้ว</p>}
      <p className="kx-detail-disclaimer">การเปลี่ยนสถานะมีผลเฉพาะข้อมูลจำลองบนหน้านี้</p>
    </section>
  );
}

function LedgerView({
  jobs,
  activity,
  onOpenNotice,
  onReset,
}: {
  jobs: WorkshopJob[];
  activity: Activity[];
  onOpenNotice: (message: string) => void;
  onReset: () => void;
}) {
  const openJobs = jobs.filter((job) => job.status !== 'ส่งมอบแล้ว');
  const readyJobs = openJobs.filter((job) => job.status === 'รอส่งมอบ');
  const waitingJobs = openJobs.filter((job) => job.status === 'รออะไหล่');
  const activeJobs = openJobs.filter((job) => job.status === 'กำลังดำเนินการ' || job.status === 'ตรวจเช็ก');

  return (
    <div className="kx-workspace kx-ledger">
      <header className="kx-ledger-header">
        <div className="kx-ledger-brand"><span className="kx-emblem"><span>K</span><i /></span><span><strong>KORAT AIR &amp; SOUND</strong><small>PRECISION WORKSHOP MANAGEMENT</small></span></div>
        <div className="kx-ledger-tools"><span className="kx-live"><i /> DEMO DATA</span><button aria-label="การแจ้งเตือน"><Bell size={17} /></button><span className="kx-user-chip">ท</span></div>
      </header>

      <main className="kx-ledger-main">
        <div className="kx-ledger-masthead">
          <div className="kx-ledger-date"><span>FRIDAY</span><strong>19</strong><small>JUNE · 2026</small></div>
          <div className="kx-ledger-title"><p className="kx-kicker">DAILY OPERATIONS · NAKHON RATCHASIMA</p><h1>สมุดงานประจำวัน<span>.</span></h1><p>ภาพรวมกะงานและการส่งต่องานในศูนย์บริการ</p></div>
          <button className="kx-ledger-action" onClick={() => onOpenNotice('Prototype นี้จำกัดไว้ที่ Dashboard — ขั้นตอนรับรถยังไม่เชื่อมระบบ')}><Plus size={15} /> เปิดใบรับรถ</button>
        </div>

        <section className="kx-ledger-sales">
          <div><span className="kx-index-label">ยอดขายสุทธิวันนี้ <em>ข้อมูลตัวอย่าง</em></span><strong>{formatMoney(12450)}</strong><small>8 รายการ <i>·</i> ยอดรับชำระ {formatMoney(10000)} <i>·</i> รอชำระ {formatMoney(2450)}</small></div>
          <div className="kx-ledger-sales-side"><span>คิวงานที่ยังเปิด</span><strong>{openJobs.length.toString().padStart(2, '0')} <small>JOBS</small></strong><button onClick={onReset}><RotateCcw size={13} /> คืนค่าข้อมูลทดลอง</button></div>
        </section>

        <div className="kx-ledger-grid">
          <section className="kx-ledger-journal">
            <div className="kx-ledger-section-head"><div><span className="kx-index-label">SERVICE REGISTER / 01</span><h2>ทะเบียนงานวันนี้</h2></div><span>ล่าสุดก่อน</span></div>
            <div className="kx-ledger-columns"><span>ทะเบียน · ใบงาน</span><span>รายการและผู้รับผิดชอบ</span><span>สถานะ</span><span className="kx-right">ยอดประมาณ</span></div>
            {openJobs.map((job, index) => (
              <div className="kx-ledger-entry" key={job.id}>
                <span className="kx-ledger-entry-index">{String(index + 1).padStart(2, '0')}</span>
                <span className="kx-ledger-vehicle"><LicensePlate plate={job.plate} /><small>{job.id}</small></span>
                <span className="kx-ledger-task"><strong>{job.concern}</strong><small>{job.customer} · {job.technician}</small></span>
                <StatusLabel status={job.status} />
                <strong className="kx-ledger-amount">{formatMoney(job.estimate)}</strong>
              </div>
            ))}
            {openJobs.length === 0 && <p className="kx-ledger-empty">ไม่มีงานค้างในรายการ</p>}
          </section>

          <aside className="kx-ledger-side">
            <section className="kx-ledger-flow">
              <div className="kx-ledger-section-head"><div><span className="kx-index-label">SHOP FLOOR / 02</span><h2>สถานะพื้นที่ทำงาน</h2></div></div>
              <div className="kx-flow-line"><span className="kx-flow-point is-active" /><span><small>กำลังดำเนินการ</small><strong>{activeJobs.length} <i>คัน</i></strong></span><span className="kx-flow-bar" /></div>
              <div className="kx-flow-line"><span className="kx-flow-point is-waiting" /><span><small>รออะไหล่</small><strong>{waitingJobs.length} <i>คัน</i></strong></span><span className="kx-flow-bar" /></div>
              <div className="kx-flow-line"><span className="kx-flow-point is-ready" /><span><small>รอส่งมอบ</small><strong>{readyJobs.length} <i>คัน</i></strong></span></div>
              <div className="kx-handover-note"><CircleAlert size={14} /><span><strong>{readyJobs.length ? 'มีงานรอตรวจรับ' : 'ไม่มีงานรอส่งมอบ'}</strong><small>{readyJobs.length ? 'ตรวจสอบก่อนเรียกลูกค้า' : 'รายการทั้งหมดได้รับการติดตาม'}</small></span></div>
            </section>

            <section className="kx-ledger-activity">
              <div className="kx-ledger-section-head"><div><span className="kx-index-label">SHIFT NOTES / 03</span><h2>บันทึกกะงาน</h2></div><Clock3 size={15} /></div>
              {activity.slice(0, 3).map((item) => <div className="kx-ledger-note" key={`${item.time}-${item.text}`}><time>{item.time}</time><span><strong>{item.text}</strong><small>{item.detail}</small></span></div>)}
            </section>
          </aside>
        </div>

        <div className="kx-ledger-quick">
          <span>ทางลัดประจำวัน</span>
          <button onClick={() => onOpenNotice('งานรับรถยังไม่ได้เชื่อมระบบใน Prototype Dashboard')}><Wrench size={14} /> รับรถเข้าซ่อม</button>
          <button onClick={() => onOpenNotice('POS ยังไม่ได้เชื่อมระบบใน Prototype Dashboard')}><ShoppingBag size={14} /> เปิดจุดขาย</button>
          <button onClick={() => onOpenNotice('ค้นหาลูกค้ายังไม่ได้เชื่อมระบบใน Prototype Dashboard')}><Users size={14} /> ค้นหาลูกค้า</button>
        </div>
        <footer className="kx-footline"><span><b>KAS</b> / OPERATIONS DESIGN STUDY</span><span>แนว B · Layout แบบสมุดงาน ไม่ใช่ Dashboard Card</span></footer>
      </main>
    </div>
  );
}

export default function DesignPreviewPage() {
  const [direction, setDirection] = useState<Direction>('dispatch');
  const [jobs, setJobs] = useState(INITIAL_JOBS);
  const [activity, setActivity] = useState(INITIAL_ACTIVITY);
  const [selectedJobId, setSelectedJobId] = useState<string | null>(null);
  const [filter, setFilter] = useState<JobFilter>('ทั้งหมด');
  const [search, setSearch] = useState('');
  const [notice, setNotice] = useState('');

  const selectedJob = useMemo(
    () => jobs.find((job) => job.id === selectedJobId) ?? null,
    [jobs, selectedJobId],
  );

  function advanceJob(job: WorkshopJob) {
    const nextStatus = NEXT_STATUS[job.status];
    if (!nextStatus) return;
    setJobs((current) => current.map((item) => item.id === job.id ? { ...item, status: nextStatus } : item));
    const time = new Intl.DateTimeFormat('th-TH', { hour: '2-digit', minute: '2-digit' }).format(new Date());
    setActivity((current) => [{ time, text: `เปลี่ยนสถานะเป็น ${nextStatus}`, detail: `${job.id} · ${job.plate}` }, ...current].slice(0, 4));
  }

  function reset() {
    setJobs(INITIAL_JOBS);
    setActivity(INITIAL_ACTIVITY);
    setSelectedJobId(null);
    setFilter('ทั้งหมด');
    setSearch('');
    setNotice('คืนค่าข้อมูลตัวอย่างแล้ว');
  }

  function showNotice(message: string) {
    setNotice(message);
    window.setTimeout(() => setNotice(''), 3500);
  }

  const sharedProps = {
    jobs,
    activity,
    selectedJob,
    filter,
    search,
    onFilter: setFilter,
    onSearch: setSearch,
    onSelectJob: (job: WorkshopJob | null) => setSelectedJobId(job?.id ?? null),
    onAdvanceJob: advanceJob,
    onOpenNotice: showNotice,
    onReset: reset,
  };

  return (
    <div className="kx-exploration">
      <ExploreBar direction={direction} onChange={setDirection} />
      {direction === 'dispatch' ? <DispatchView {...sharedProps} /> : <LedgerView jobs={jobs} activity={activity} onOpenNotice={showNotice} onReset={reset} />}
      {notice && <div className="kx-toast" role="status"><Check size={15} />{notice}<button onClick={() => setNotice('')} aria-label="ปิดข้อความ"><X size={14} /></button></div>}
    </div>
  );
}

