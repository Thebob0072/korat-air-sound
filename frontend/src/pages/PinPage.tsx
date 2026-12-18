import { useState, useCallback, useRef, useEffect } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Delete } from 'lucide-react';
import { hasPin, verifyPin, setupPin, setPinSession } from '@/lib/pin';
import { useBusiness } from '@/context/BusinessContext';

type Phase = 'enter' | 'creating' | 'confirming';

export default function PinPage() {
  const navigate     = useNavigate();
  const [params]     = useSearchParams();
  const { selected } = useBusiness();

  const to      = params.get('to') ?? '/';

  const businessId   = selected?.id ?? '';
  const businessName = selected?.name ?? '';

  const pinExists = hasPin(businessId);
  const isSetup = params.get('setup') === '1' && !pinExists;
  const initialPhase: Phase = isSetup || !pinExists ? 'creating' : 'enter';

  const [digits,  setDigits]  = useState<string[]>([]);
  const [phase,   setPhase]   = useState<Phase>(initialPhase);
  const [tempPin, setTempPin] = useState('');
  const [error,   setError]   = useState('');
  const [busy,    setBusy]    = useState(false);

  const dotsRef = useRef<HTMLDivElement>(null);

  // Redirect if somehow no business selected
  useEffect(() => {
    if (!selected) navigate('/select', { replace: true });
  }, [selected, navigate]);

  const shake = useCallback(() => {
    const el = dotsRef.current;
    if (!el) return;
    el.classList.remove('pin-shake');
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        el.classList.add('pin-shake');
      });
    });
    setTimeout(() => el.classList.remove('pin-shake'), 400);
  }, []);

  const doError = useCallback((msg: string) => {
    setError(msg);
    shake();
    setTimeout(() => setDigits([]), 400);
  }, [shake]);

  const handleCommit = useCallback(async (pin: string) => {
    setBusy(true);
    try {
      if (phase === 'enter') {
        const ok = await verifyPin(businessId, pin);
        if (ok) {
          setPinSession(businessId);
          navigate(to, { replace: true });
        } else {
          doError('รหัสไม่ถูกต้อง');
        }
      } else if (phase === 'creating') {
        setTempPin(pin);
        setDigits([]);
        setPhase('confirming');
        setError('');
      } else {
        if (pin === tempPin) {
          await setupPin(businessId, pin);
          setPinSession(businessId);
          navigate(to, { replace: true });
        } else {
          setTempPin('');
          setPhase('creating');
          doError('รหัสไม่ตรงกัน กรอกใหม่');
        }
      }
    } finally {
      setBusy(false);
    }
  }, [phase, businessId, tempPin, navigate, to, doError]);

  const press = useCallback((d: string) => {
    if (busy) return;
    setError('');
    setDigits((prev) => {
      if (prev.length >= 6) return prev;
      const next = [...prev, d];
      if (next.length === 6) {
        // defer so digit renders before async work
        setTimeout(() => handleCommit(next.join('')), 60);
      }
      return next;
    });
  }, [busy, handleCommit]);

  const erase = useCallback(() => {
    setDigits((p) => p.slice(0, -1));
    setError('');
  }, []);

  const KEYS = ['1','2','3','4','5','6','7','8','9','⌫','0',''];

  const subtitle: Record<Phase, string> = {
    enter:      'ใส่รหัส PIN 6 หลัก',
    creating:   'ตั้งรหัส PIN ใหม่',
    confirming: 'ยืนยันรหัส PIN อีกครั้ง',
  };

  return (
    <div className="min-h-screen bg-[#0C0C0A] flex flex-col items-center justify-center p-6 select-none">
      <style>{`
        @keyframes pin-shake {
          0%,100% { transform: translateX(0); }
          15%      { transform: translateX(-9px); }
          35%      { transform: translateX(9px); }
          55%      { transform: translateX(-5px); }
          75%      { transform: translateX(5px); }
        }
        .pin-shake { animation: pin-shake 0.38s ease-out; }
      `}</style>

      {/* Business identity */}
      <div className="text-center mb-10">
        <div className="w-14 h-14 rounded-[18px] bg-[#1C1A16] border border-[#2E2C28] flex items-center justify-center mx-auto mb-4 shadow-lg">
          <span className="text-2xl font-black text-[#E8C547] leading-none">
            {businessName.charAt(0).toUpperCase()}
          </span>
        </div>
        <p className="text-[#FAFAF8] font-bold text-base tracking-tight">{businessName}</p>
        <p className="text-[#5A5854] text-sm mt-1">{subtitle[phase]}</p>
      </div>

      {/* Dots */}
      <div ref={dotsRef} className="flex flex-col items-center gap-3">
        <div className="flex gap-4">
          {Array.from({ length: 6 }).map((_, i) => {
            const filled = i < digits.length;
            return (
              <div
                key={i}
                className={[
                  'w-[14px] h-[14px] rounded-full transition-all duration-150',
                  filled
                    ? error
                      ? 'bg-red-400 scale-110'
                      : 'bg-[#FAFAF8] scale-110'
                    : 'border-2 border-[#373430]',
                ].join(' ')}
              />
            );
          })}
        </div>
        <div className="h-4 flex items-center">
          {error && (
            <span className="text-red-400 text-xs font-medium">{error}</span>
          )}
        </div>
      </div>

      {/* Numpad */}
      <div className="mt-6 grid grid-cols-3 gap-2.5 w-full max-w-[230px]">
        {KEYS.map((k, idx) => {
          if (k === '⌫') {
            return (
              <button
                key="del"
                onPointerDown={erase}
                className="h-[62px] rounded-[18px] bg-[#181614] active:bg-[#25221E] flex items-center justify-center text-[#706C67] transition-colors"
              >
                <Delete className="h-5 w-5" />
              </button>
            );
          }
          if (k === '') {
            return <div key={`empty-${idx}`} className="h-[62px]" />;
          }
          return (
            <button
              key={k}
              onPointerDown={() => press(k)}
              disabled={busy || digits.length >= 6}
              className="h-[62px] rounded-[18px] bg-[#181614] hover:bg-[#1E1C18] active:bg-[#25221E] active:scale-95 disabled:opacity-40 transition-all text-[#FAFAF8] text-[22px] font-semibold"
            >
              {k}
            </button>
          );
        })}
      </div>

      {/* Footer actions */}
      <div className="mt-8 flex flex-col items-center gap-2">
        {phase === 'creating' && (
          <button
            onClick={() => navigate(to, { replace: true })}
            className="text-[#4A4844] text-sm hover:text-[#706C67] transition-colors"
          >
            ข้ามสำหรับตอนนี้
          </button>
        )}
        {phase === 'confirming' && (
          <button
            onClick={() => { setPhase('creating'); setTempPin(''); setDigits([]); setError(''); }}
            className="text-[#4A4844] text-sm hover:text-[#706C67] transition-colors"
          >
            ← กลับ
          </button>
        )}
        {phase === 'enter' && pinExists && (
          <button
            onClick={() => navigate('/select')}
            className="text-[#4A4844] text-sm hover:text-[#706C67] transition-colors"
          >
            เปลี่ยนธุรกิจ
          </button>
        )}
      </div>
    </div>
  );
}
