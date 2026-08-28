// PIN auth — PBKDF2 via Web Crypto API, no dependencies
// Phase 0: hash stored in localStorage per business
// Phase 1 (future): migrate hash to backend + issue session JWT

const STORE = (id: string) => `koratpos_pin_${id}`;
const SESSION = (id: string) => `koratpos_pin_session_${id}`;

async function derive(pin: string, salt: Uint8Array): Promise<ArrayBuffer> {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(pin),
    'PBKDF2',
    false,
    ['deriveBits'],
  );
  // Cast: TS5 Uint8Array<ArrayBufferLike> vs PBKDF2's expected BufferSource — fine at runtime
  return crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt: salt as unknown as ArrayBuffer, iterations: 100_000, hash: 'SHA-256' },
    key,
    256,
  );
}

function toHex(buf: Uint8Array): string {
  return Array.from(buf, (b) => b.toString(16).padStart(2, '0')).join('');
}
function fromHex(hex: string): Uint8Array {
  return new Uint8Array((hex.match(/.{2}/g) ?? []).map((b) => parseInt(b, 16)));
}

export async function setupPin(businessId: string, pin: string): Promise<void> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const hash = await derive(pin, salt);
  localStorage.setItem(
    STORE(businessId),
    JSON.stringify({ salt: toHex(salt), hash: toHex(new Uint8Array(hash)) }),
  );
}

export async function verifyPin(businessId: string, pin: string): Promise<boolean> {
  const raw = localStorage.getItem(STORE(businessId));
  if (!raw) return false;
  const { salt, hash: stored } = JSON.parse(raw) as { salt: string; hash: string };
  const hash = await derive(pin, fromHex(salt));
  return toHex(new Uint8Array(hash)) === stored;
}

export function hasPin(businessId: string): boolean {
  return !!localStorage.getItem(STORE(businessId));
}

export function removePin(businessId: string): void {
  localStorage.removeItem(STORE(businessId));
}

// Session = cleared when browser tab closes (sessionStorage)
export function setPinSession(businessId: string): void {
  sessionStorage.setItem(SESSION(businessId), '1');
}

export function hasPinSession(businessId: string): boolean {
  return !!sessionStorage.getItem(SESSION(businessId));
}
