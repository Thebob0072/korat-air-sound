import { Link } from 'react-router-dom';
import { Car, ArrowLeft } from 'lucide-react';

const TERMS_VERSION = '1.0';
const EFFECTIVE_DATE = '1 สิงหาคม 2569';

export default function TermsPage() {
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
          <span className="text-white/25 text-sm ml-auto">เวอร์ชัน {TERMS_VERSION} · มีผล {EFFECTIVE_DATE}</span>
        </div>
      </div>

      <div className="max-w-3xl mx-auto px-6 py-12 space-y-10 text-[15px] leading-relaxed">
        <div>
          <h1 className="text-3xl font-black text-white tracking-tight mb-2">ข้อตกลงการใช้งาน</h1>
          <p className="text-white/40 text-sm">Terms of Service — KoratPOS Platform</p>
        </div>

        <Section title="1. ข้อมูลทั่วไป">
          <p>KoratPOS ("บริการ", "แพลตฟอร์ม", "เรา") คือระบบจัดการร้านค้าและออกบิลออนไลน์ สำหรับธุรกิจประดับยนต์และบริการยานยนต์ ดำเนินการโดย Thebob Development ซอฟต์แวร์นี้ให้บริการในรูปแบบ SaaS (Software as a Service)</p>
          <p className="mt-3">การสมัครใช้งาน กดยืนยัน หรือเข้าถึงบริการถือเป็นการยอมรับข้อตกลงฉบับนี้ทุกประการ หากไม่ยอมรับ ให้หยุดใช้งานทันที</p>
        </Section>

        <Section title="2. การให้บริการ">
          <ul className="space-y-2 list-none">
            {[
              'ระบบ POS ออกบิลและใบเสร็จรับเงิน',
              'บริหารจัดการออเดอร์และสถานะงาน',
              'จัดการสินค้าและสต็อก',
              'ฐานข้อมูลลูกค้าและทะเบียนรถ',
              'รายงานยอดขายและกำไรขาดทุน',
              'พิมพ์ใบเสร็จผ่าน Bluetooth (58/80mm)',
            ].map((item) => (
              <li key={item} className="flex gap-2.5 text-white/70">
                <span className="text-[#E8C547] shrink-0 mt-0.5">›</span>
                {item}
              </li>
            ))}
          </ul>
          <p className="mt-4 text-white/50 text-sm">เราสงวนสิทธิ์ในการปรับปรุง เพิ่มเติม หรือยกเลิกฟีเจอร์ใดก็ได้ โดยจะแจ้งล่วงหน้าอย่างน้อย 7 วัน</p>
        </Section>

        <Section title="3. บัญชีผู้ใช้">
          <ul className="space-y-3 text-white/70">
            <li><span className="text-white font-semibold">ข้อมูลที่ถูกต้อง:</span> คุณต้องให้ข้อมูลที่ถูกต้องและเป็นปัจจุบันในการสมัคร</li>
            <li><span className="text-white font-semibold">รักษาความลับ:</span> รหัสผ่านและ PIN เป็นความลับส่วนตัว ห้ามแบ่งปันกับผู้อื่น</li>
            <li><span className="text-white font-semibold">ความรับผิดชอบ:</span> คุณรับผิดชอบทุกการกระทำภายใต้บัญชีของคุณ</li>
            <li><span className="text-white font-semibold">หนึ่งบัญชีต่อหนึ่งบุคคล:</span> ห้ามสร้างบัญชีหลายบัญชีด้วยตัวเองหรือในนามผู้อื่น</li>
          </ul>
        </Section>

        <Section title="4. ค่าบริการและการชำระเงิน">
          <p>ปัจจุบันมีแผนบริการดังนี้:</p>
          <div className="mt-4 grid gap-3">
            {[
              { plan: 'ฟรี', price: '0 บาท/เดือน', note: 'ฟีเจอร์พื้นฐาน ไม่จำกัดเวลา' },
              { plan: 'Pro', price: '499 บาท/เดือน', note: 'รายงานขั้นสูง + ทีมงาน' },
              { plan: 'Business', price: '999 บาท/เดือน', note: 'หลายสาขา + API' },
            ].map(({ plan, price, note }) => (
              <div key={plan} className="bg-white/[0.04] border border-white/[0.07] rounded-xl px-4 py-3">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-white">{plan}</span>
                  <span className="text-[#E8C547] font-mono text-sm">{price}</span>
                </div>
                <p className="text-white/40 text-xs mt-0.5">{note}</p>
              </div>
            ))}
          </div>
          <p className="mt-4 text-white/50 text-sm">การชำระเงินที่ดำเนินการแล้วไม่สามารถขอคืนได้ ยกเว้นกรณีที่บริการหยุดให้บริการโดยไม่มีเหตุสมควร ราคาอาจเปลี่ยนแปลงโดยแจ้งล่วงหน้า 30 วัน</p>
        </Section>

        <Section title="5. ข้อมูลและความเป็นส่วนตัว">
          <p>การเก็บและประมวลผลข้อมูลเป็นไปตาม <Link to="/privacy" className="text-[#E8C547] hover:underline">นโยบายความเป็นส่วนตัว</Link> ของเรา ซึ่งเป็นส่วนหนึ่งของข้อตกลงนี้</p>
          <p className="mt-3"><span className="text-white font-semibold">ข้อมูลธุรกิจ:</span> ข้อมูลลูกค้าและออเดอร์ที่คุณบันทึกเข้าระบบเป็นทรัพย์สินของคุณ เราประมวลผลในฐานะผู้ประมวลผลข้อมูล (Data Processor) ไม่ใช่เจ้าของข้อมูล</p>
        </Section>

        <Section title="6. ข้อห้ามการใช้งาน">
          <p className="text-white/60 text-sm mb-3">ห้ามใช้บริการเพื่อ:</p>
          <ul className="space-y-1.5 text-white/70 text-sm">
            {[
              'กิจกรรมที่ผิดกฎหมายหรือหลอกลวง',
              'ทำ reverse engineering หรือ copy ซอร์สโค้ด',
              'โจมตีระบบหรือเข้าถึงบัญชีผู้อื่นโดยไม่ได้รับอนุญาต',
              'ส่ง spam หรือ malware',
              'ขายต่อ หรือให้บริการต่อโดยไม่ได้รับอนุญาต',
            ].map((item) => (
              <li key={item} className="flex gap-2 items-start">
                <span className="text-red-400/70 shrink-0">✕</span>
                {item}
              </li>
            ))}
          </ul>
        </Section>

        <Section title="7. ทรัพย์สินทางปัญญา">
          <p>ซอร์สโค้ด ออกแบบ และเนื้อหาของ KoratPOS เป็นทรัพย์สินทางปัญญาของ Thebob Development สงวนสิทธิ์ทั้งหมด คุณได้รับสิทธิ์ใช้งานเพียงอย่างเดียว ไม่ใช่เจ้าของ</p>
        </Section>

        <Section title="8. การจำกัดความรับผิด">
          <p>บริการให้ "ตามสภาพ" (as-is) เราไม่รับประกันว่าจะไม่มีข้อผิดพลาดหรือหยุดชะงัก เราไม่รับผิดต่อ:</p>
          <ul className="mt-3 space-y-1.5 text-white/60 text-sm">
            {[
              'การสูญหายของข้อมูลจากเหตุสุดวิสัยหรือการโจมตีทางไซเบอร์',
              'ความเสียหายทางธุรกิจที่เกิดจากข้อมูลไม่ถูกต้องในระบบ',
              'การหยุดให้บริการชั่วคราวเพื่อการบำรุงรักษา',
            ].map((item) => (
              <li key={item} className="flex gap-2">
                <span className="text-white/30 shrink-0">—</span>
                {item}
              </li>
            ))}
          </ul>
          <p className="mt-3 text-white/50 text-sm">ความรับผิดสูงสุดของเราไม่เกินค่าบริการที่คุณชำระในช่วง 12 เดือนที่ผ่านมา</p>
        </Section>

        <Section title="9. การยกเลิก">
          <ul className="space-y-2 text-white/70">
            <li><span className="text-white font-semibold">โดยคุณ:</span> ยกเลิกได้ทุกเมื่อ ข้อมูลจะถูกเก็บรักษาไว้ 90 วัน หลังจากนั้นจะถูกลบ</li>
            <li><span className="text-white font-semibold">โดยเรา:</span> เราอาจระงับหรือยกเลิกบัญชีที่ละเมิดข้อตกลงนี้ โดยแจ้งล่วงหน้า 24 ชั่วโมง (ยกเว้นกรณีฉุกเฉิน)</li>
          </ul>
        </Section>

        <Section title="10. กฎหมายที่บังคับใช้">
          <p>ข้อตกลงนี้อยู่ภายใต้กฎหมายไทย รวมถึงพระราชบัญญัติคุ้มครองข้อมูลส่วนบุคคล พ.ศ. 2562 (PDPA) ข้อพิพาทอยู่ในเขตอำนาจศาลไทย</p>
        </Section>

        <Section title="11. การแก้ไขข้อตกลง">
          <p>เราอาจแก้ไขข้อตกลงนี้ได้ โดยจะแจ้งทางอีเมลที่ลงทะเบียนไว้อย่างน้อย 14 วัน การใช้งานต่อไปถือเป็นการยอมรับข้อตกลงเวอร์ชันใหม่</p>
        </Section>

        <Section title="12. ติดต่อ">
          <div className="bg-white/[0.04] border border-white/[0.07] rounded-xl px-5 py-4 space-y-1 text-white/60">
            <p><span className="text-white/80">บริษัท:</span> Thebob Development</p>
            <p><span className="text-white/80">อีเมล:</span> koratpos@gmail.com</p>
            <p><span className="text-white/80">ที่อยู่:</span> โคราช, ประเทศไทย</p>
          </div>
        </Section>

        <div className="border-t border-white/[0.07] pt-6 text-center text-white/25 text-xs">
          ข้อตกลงการใช้งาน KoratPOS เวอร์ชัน {TERMS_VERSION} · มีผลตั้งแต่ {EFFECTIVE_DATE}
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

export { TERMS_VERSION };
