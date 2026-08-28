import { Link } from 'react-router-dom';
import { Car, ArrowLeft } from 'lucide-react';

const PRIVACY_VERSION = '1.0';
const EFFECTIVE_DATE = '1 สิงหาคม 2569';

export default function PrivacyPage() {
  return (
    <div className="min-h-screen bg-[#0C0C0A] text-white/80">
      {/* Header */}
      <div className="sticky top-0 z-10 bg-[#0C0C0A]/95 backdrop-blur border-b border-white/[0.06]">
        <div className="max-w-3xl mx-auto px-6 h-14 flex items-center gap-4">
          <Link to="/signup" className="text-white/40 hover:text-white/70 transition-colors">
            <ArrowLeft className="h-5 w-5" />
          </Link>
          <div className="flex items-center gap-2">
            <div className="w-6 h-6 rounded-[7px] bg-[#E8C547] flex items-center justify-center shrink-0">
              <Car className="h-3 w-3 text-[#1A1814]" strokeWidth={2.5} />
            </div>
            <span className="font-black text-white text-[14px]">Korat<span className="text-[#E8C547]">POS</span></span>
          </div>
          <span className="text-white/25 text-sm ml-auto">เวอร์ชัน {PRIVACY_VERSION} · มีผล {EFFECTIVE_DATE}</span>
        </div>
      </div>

      <div className="max-w-3xl mx-auto px-6 py-12 space-y-10 text-[15px] leading-relaxed">
        <div>
          <h1 className="text-3xl font-black text-white tracking-tight mb-2">นโยบายความเป็นส่วนตัว</h1>
          <p className="text-white/40 text-sm">Privacy Policy — KoratPOS Platform · ตามพระราชบัญญัติคุ้มครองข้อมูลส่วนบุคคล พ.ศ. 2562</p>
        </div>

        {/* PDPA Highlight */}
        <div className="bg-[#E8C547]/[0.08] border border-[#E8C547]/20 rounded-2xl px-5 py-4">
          <p className="text-[#E8C547] text-sm font-semibold mb-1">สิทธิ์ของคุณภายใต้ พ.ร.บ. PDPA</p>
          <div className="grid grid-cols-3 gap-x-4 gap-y-1 mt-2 text-[12px] text-white/50">
            {[
              'รับทราบ', 'เข้าถึง', 'โอนย้าย',
              'คัดค้าน', 'แก้ไข', 'ลบ/ทำลาย',
              'จำกัดการใช้', 'ถอนความยินยอม', 'ร้องเรียน',
            ].map((r) => (
              <span key={r} className="flex items-center gap-1.5">
                <span className="w-1 h-1 rounded-full bg-[#E8C547]/50 shrink-0" />
                {r}
              </span>
            ))}
          </div>
        </div>

        <Section title="1. ผู้ควบคุมข้อมูลส่วนบุคคล (Data Controller)">
          <div className="bg-white/[0.04] border border-white/[0.07] rounded-xl px-5 py-4 space-y-1 text-white/60">
            <p><span className="text-white/80">ชื่อ:</span> Thebob Development (KoratPOS)</p>
            <p><span className="text-white/80">อีเมล DPO:</span> privacy@koratpos.com</p>
            <p><span className="text-white/80">ที่อยู่:</span> โคราช, ประเทศไทย</p>
          </div>
          <p className="mt-3 text-white/50 text-sm">ในฐานะ Data Processor เราประมวลผลข้อมูลลูกค้าร้านค้า (เช่น ทะเบียนรถ ชื่อลูกค้า) ในนามของผู้ใช้งาน KoratPOS ซึ่งเป็น Data Controller สำหรับข้อมูลเหล่านั้น</p>
        </Section>

        <Section title="2. ข้อมูลที่เราเก็บรวบรวม">
          <div className="space-y-4">
            <DataGroup
              title="ข้อมูลบัญชีผู้ใช้"
              items={[
                { item: 'ชื่อ-นามสกุล', basis: 'สัญญา', required: true },
                { item: 'อีเมล', basis: 'สัญญา', required: true },
                { item: 'เบอร์โทรศัพท์', basis: 'ผลประโยชน์อันชอบธรรม', required: false },
                { item: 'รหัสผ่าน (แฮชด้วย bcrypt/Argon2id)', basis: 'สัญญา', required: true },
              ]}
            />
            <DataGroup
              title="ข้อมูลธุรกิจ"
              items={[
                { item: 'ชื่อร้าน / ที่อยู่ / เลขประจำตัวผู้เสียภาษี', basis: 'สัญญา', required: false },
                { item: 'โลโก้ร้าน', basis: 'สัญญา', required: false },
              ]}
            />
            <DataGroup
              title="ข้อมูลลูกค้าของร้านค้า"
              items={[
                { item: 'ชื่อลูกค้า / เบอร์โทร', basis: 'ผลประโยชน์อันชอบธรรม (ออกบิล)', required: false },
                { item: 'ทะเบียนรถ / ยี่ห้อ / รุ่น', basis: 'ผลประโยชน์อันชอบธรรม (ออกบิล)', required: false },
              ]}
            />
            <DataGroup
              title="ข้อมูลการใช้งาน"
              items={[
                { item: 'IP Address', basis: 'ผลประโยชน์อันชอบธรรม (ความปลอดภัย)', required: false },
                { item: 'Log การเข้าสู่ระบบ / ล็อกเอาต์', basis: 'ผลประโยชน์อันชอบธรรม (ความปลอดภัย)', required: false },
                { item: 'บันทึกความยินยอม (timestamp + เวอร์ชัน)', basis: 'หน้าที่ตามกฎหมาย (PDPA)', required: true },
              ]}
            />
          </div>
          <p className="mt-4 text-white/40 text-sm">* เราไม่เก็บข้อมูลส่วนบุคคลที่มีความละเอียดอ่อน (เชื้อชาติ ศาสนา ชีวภาพ สุขภาพ เพศ ประวัติอาชญากรรม ฯลฯ) โดยไม่มีฐานกฎหมายที่ชัดเจน</p>
        </Section>

        <Section title="3. วัตถุประสงค์และฐานทางกฎหมาย">
          <table className="w-full text-[13px]">
            <thead>
              <tr className="border-b border-white/[0.07] text-white/40">
                <th className="text-left py-2 font-medium">วัตถุประสงค์</th>
                <th className="text-left py-2 font-medium">ฐานกฎหมาย</th>
              </tr>
            </thead>
            <tbody className="text-white/60 divide-y divide-white/[0.04]">
              {[
                ['ให้บริการ POS / ออกบิล', 'สัญญา (Art. 24(3))'],
                ['ยืนยันตัวตน / ความปลอดภัย', 'ผลประโยชน์อันชอบธรรม (Art. 24(5))'],
                ['ปฏิบัติตามกฎหมาย (ภาษี บัญชี)', 'หน้าที่ตามกฎหมาย (Art. 24(4))'],
                ['ส่งโปรโมชัน / ข่าวสาร', 'ความยินยอม (Art. 19) — opt-in เท่านั้น'],
                ['วิเคราะห์และพัฒนาบริการ', 'ผลประโยชน์อันชอบธรรม (Art. 24(5))'],
              ].map(([purpose, basis]) => (
                <tr key={purpose}>
                  <td className="py-2 pr-4">{purpose}</td>
                  <td className="py-2 text-white/40">{basis}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Section>

        <Section title="4. ระยะเวลาการเก็บข้อมูล">
          <div className="space-y-2">
            {[
              { type: 'ข้อมูลออเดอร์ / ใบเสร็จ', period: '5 ปี', note: 'ตามกฎหมายภาษีและบัญชี' },
              { type: 'บัญชีผู้ใช้งาน', period: '90 วันหลังยกเลิก', note: 'จากนั้นลบถาวร' },
              { type: 'บันทึก Log ระบบ', period: '90 วัน', note: 'เพื่อตรวจสอบความปลอดภัย' },
              { type: 'บันทึกความยินยอม (PDPA)', period: '3 ปี', note: 'นับจากวันถอนหรือหมดอายุสัญญา' },
              { type: 'ข้อมูลที่ร้องขอให้ลบ', period: '30 วัน', note: 'สำหรับการดำเนินการลบให้เสร็จสิ้น' },
            ].map(({ type, period, note }) => (
              <div key={type} className="flex items-start gap-4 py-2 border-b border-white/[0.05] last:border-0">
                <div className="flex-1 text-white/70">{type}</div>
                <div className="text-right shrink-0">
                  <p className="text-[#E8C547] text-sm font-mono">{period}</p>
                  <p className="text-white/35 text-xs">{note}</p>
                </div>
              </div>
            ))}
          </div>
        </Section>

        <Section title="5. การเปิดเผยข้อมูลให้บุคคลที่สาม">
          <p className="mb-3">เราไม่ขายข้อมูลส่วนบุคคล เราอาจเปิดเผยให้กับ:</p>
          <ul className="space-y-2 text-white/65 text-sm">
            {[
              { who: 'Google Cloud Platform', why: 'โครงสร้างพื้นฐาน (Cloud Run, Cloud SQL) — ไทย/เอเชีย', region: 'asia-southeast1' },
              { who: 'หน่วยงานรัฐ', why: 'เมื่อมีหมายศาลหรือคำสั่งตามกฎหมาย', region: 'ไทย' },
            ].map(({ who, why, region }) => (
              <li key={who} className="bg-white/[0.03] rounded-xl px-4 py-3 flex justify-between items-start gap-4">
                <div>
                  <p className="text-white/80 font-medium">{who}</p>
                  <p className="text-white/40 text-xs mt-0.5">{why}</p>
                </div>
                <span className="text-xs text-white/30 shrink-0">{region}</span>
              </li>
            ))}
          </ul>
          <p className="mt-3 text-white/40 text-sm">ผู้ให้บริการทุกรายมี DPA (Data Processing Agreement) กับเรา และมีมาตรการป้องกันข้อมูลที่เพียงพอ</p>
        </Section>

        <Section title="6. มาตรการรักษาความปลอดภัย">
          <div className="grid grid-cols-2 gap-3">
            {[
              { icon: '🔐', title: 'การเข้ารหัส', desc: 'TLS 1.3 ระหว่างส่ง, AES-256 ที่เก็บ' },
              { icon: '🔑', title: 'รหัสผ่าน', desc: 'Argon2id หรือ bcrypt cost=12 ไม่เก็บ plaintext' },
              { icon: '🛡️', title: 'Access Control', desc: 'RBAC + JWT access token อายุ 15 นาที' },
              { icon: '📋', title: 'Audit Log', desc: 'บันทึกการเข้าถึงข้อมูลที่สำคัญ' },
              { icon: '🔒', title: 'Lockout', desc: 'ผิด 5 ครั้งล็อก 15 นาที อัตโนมัติ' },
              { icon: '🌐', title: 'การส่งข้อมูลข้ามพรมแดน', desc: 'เก็บในไทย/เอเชียตะวันออกเฉียงใต้เท่านั้น' },
            ].map(({ icon, title, desc }) => (
              <div key={title} className="bg-white/[0.04] border border-white/[0.06] rounded-xl px-3 py-3">
                <div className="flex items-center gap-2 mb-1">
                  <span>{icon}</span>
                  <span className="text-sm font-semibold text-white/80">{title}</span>
                </div>
                <p className="text-xs text-white/40 leading-relaxed">{desc}</p>
              </div>
            ))}
          </div>
        </Section>

        <Section title="7. สิทธิ์ของเจ้าของข้อมูล (Data Subject Rights)">
          <p className="text-white/55 text-sm mb-4">ภายใต้มาตรา 30-43 ของ พ.ร.บ. PDPA คุณมีสิทธิ์:</p>
          <div className="space-y-2">
            {[
              { right: 'รับทราบ (Right to be Informed)', desc: 'ทราบว่าเราเก็บข้อมูลอะไรบ้าง' },
              { right: 'เข้าถึง (Right of Access)', desc: 'ขอสำเนาข้อมูลของคุณ' },
              { right: 'โอนย้าย (Right to Data Portability)', desc: 'ขอรับข้อมูลในรูปแบบ JSON/CSV' },
              { right: 'คัดค้าน (Right to Object)', desc: 'คัดค้านการประมวลผลบางวัตถุประสงค์' },
              { right: 'แก้ไข (Right to Rectification)', desc: 'ขอแก้ไขข้อมูลที่ไม่ถูกต้อง' },
              { right: 'ลบ/ทำลาย (Right to Erasure)', desc: 'ขอลบข้อมูลเมื่อไม่จำเป็นอีกต่อไป' },
              { right: 'จำกัดการใช้ (Right to Restriction)', desc: 'ขอระงับการประมวลผลชั่วคราว' },
              { right: 'ถอนความยินยอม (Right to Withdraw)', desc: 'ถอน consent ได้ทุกเมื่อ (ไม่กระทบการใช้บริการหลัก)' },
              { right: 'ร้องเรียน (Right to Complain)', desc: 'ร้องเรียนต่อสำนักงาน PDPC' },
            ].map(({ right, desc }) => (
              <div key={right} className="flex gap-3 py-2 border-b border-white/[0.05] last:border-0">
                <span className="text-[#E8C547] shrink-0 text-sm mt-0.5">›</span>
                <div>
                  <p className="text-white/75 text-sm font-medium">{right}</p>
                  <p className="text-white/40 text-xs mt-0.5">{desc}</p>
                </div>
              </div>
            ))}
          </div>
          <div className="mt-4 bg-white/[0.04] rounded-xl px-4 py-3 text-sm text-white/50">
            <span className="text-white/70">วิธียื่นคำร้อง:</span> ส่งอีเมลมาที่ privacy@koratpos.com เราจะตอบกลับภายใน <span className="text-[#E8C547]">30 วัน</span>
          </div>
        </Section>

        <Section title="8. คุกกี้และ Local Storage">
          <p>เราใช้:</p>
          <ul className="mt-3 space-y-2 text-white/65 text-sm">
            {[
              { item: 'localStorage', use: 'บันทึกข้อมูลธุรกิจที่เลือก + บัญชีท้องถิ่น', type: 'จำเป็น' },
              { item: 'sessionStorage', use: 'สถานะ PIN session (ล้างทันทีเมื่อปิดแท็บ)', type: 'จำเป็น' },
              { item: 'HTTP Cookie', use: 'Refresh token สำหรับ session (httpOnly, SameSite=Strict)', type: 'จำเป็น' },
            ].map(({ item, use, type }) => (
              <li key={item} className="bg-white/[0.03] rounded-xl px-4 py-2.5 flex justify-between items-start gap-3">
                <div>
                  <code className="text-[#E8C547] text-xs">{item}</code>
                  <p className="text-white/45 text-xs mt-0.5">{use}</p>
                </div>
                <span className="text-xs bg-emerald-500/15 text-emerald-400 px-2 py-0.5 rounded-full shrink-0">{type}</span>
              </li>
            ))}
          </ul>
          <p className="mt-3 text-white/40 text-sm">เราไม่ใช้ Tracking/Analytics cookies จากบุคคลที่สาม</p>
        </Section>

        <Section title="9. การเปลี่ยนแปลงนโยบาย">
          <p>เราจะแจ้งการเปลี่ยนแปลงที่สำคัญทางอีเมลล่วงหน้าอย่างน้อย 30 วัน และบันทึก version ใหม่ในหน้านี้ นโยบายเวอร์ชันก่อนหน้าจะพร้อมให้ดาวน์โหลด หากมีการเปลี่ยนแปลงที่ต้องการ consent ใหม่ ระบบจะแจ้งให้คุณกดยืนยันอีกครั้ง</p>
        </Section>

        <Section title="10. ติดต่อเจ้าหน้าที่คุ้มครองข้อมูล (DPO)">
          <div className="bg-white/[0.04] border border-white/[0.07] rounded-xl px-5 py-4 space-y-2 text-white/60">
            <p><span className="text-white/80">อีเมล DPO:</span> privacy@koratpos.com</p>
            <p><span className="text-white/80">สำนักงาน PDPC:</span> <span className="text-white/40">www.pdpc.or.th / โทร 02-142-1033</span></p>
          </div>
        </Section>

        <div className="border-t border-white/[0.07] pt-6 text-center text-white/25 text-xs">
          นโยบายความเป็นส่วนตัว KoratPOS เวอร์ชัน {PRIVACY_VERSION} · มีผลตั้งแต่ {EFFECTIVE_DATE} · ตาม พ.ร.บ.คุ้มครองข้อมูลส่วนบุคคล พ.ศ. 2562
        </div>
      </div>
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="space-y-3">
      <h2 className="text-[17px] font-bold text-white">{title}</h2>
      <div className="text-white/65">{children}</div>
    </section>
  );
}

function DataGroup({ title, items }: {
  title: string;
  items: { item: string; basis: string; required: boolean }[];
}) {
  return (
    <div>
      <p className="text-sm font-semibold text-white/75 mb-1.5">{title}</p>
      <div className="space-y-1">
        {items.map(({ item, basis, required }) => (
          <div key={item} className="flex items-start gap-3 text-sm py-1.5 border-b border-white/[0.04] last:border-0">
            <span className="shrink-0 mt-0.5">{required ? '🔴' : '🔵'}</span>
            <span className="flex-1 text-white/65">{item}</span>
            <span className="text-white/30 text-xs shrink-0 text-right max-w-[140px]">{basis}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

export { PRIVACY_VERSION };
