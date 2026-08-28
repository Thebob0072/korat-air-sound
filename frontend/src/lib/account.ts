const KEY_LIST    = 'koratpos_accounts_v1';
const KEY_CURRENT = 'koratpos_current_account';

const COLORS = ['#8B5CF6', '#3B82F6', '#10B981', '#F59E0B', '#EF4444', '#EC4899', '#14B8A6'];

function colorFor(seed: string): string {
  let h = 0;
  for (const c of seed) h = (h << 5) - h + c.charCodeAt(0);
  return COLORS[Math.abs(h) % COLORS.length];
}

export interface Account {
  id: string;
  email: string;
  displayName: string;
  color: string;
  createdAt: string;
}

function load(): Account[] {
  try { return JSON.parse(localStorage.getItem(KEY_LIST) ?? '[]'); }
  catch { return []; }
}
function save(list: Account[]): void {
  localStorage.setItem(KEY_LIST, JSON.stringify(list));
}

export function getAccounts(): Account[] { return load(); }

export function getCurrentAccountId(): string | null {
  return localStorage.getItem(KEY_CURRENT);
}

export function setCurrentAccountId(id: string | null): void {
  if (id) localStorage.setItem(KEY_CURRENT, id);
  else localStorage.removeItem(KEY_CURRENT);
}

/** สร้างหรือ login บัญชีที่มีอยู่แล้ว — return account + set เป็น current */
export function upsertAccount(data: { email: string; displayName?: string }): Account {
  const list = load();
  const existing = list.find((a) => a.email.toLowerCase() === data.email.toLowerCase());
  if (existing) {
    setCurrentAccountId(existing.id);
    return existing;
  }
  const account: Account = {
    id: crypto.randomUUID(),
    email: data.email,
    displayName: data.displayName ?? data.email.split('@')[0],
    color: colorFor(data.email),
    createdAt: new Date().toISOString(),
  };
  save([...list, account]);
  setCurrentAccountId(account.id);
  return account;
}

export function removeAccount(id: string): void {
  const list = load().filter((a) => a.id !== id);
  save(list);
  if (getCurrentAccountId() === id) setCurrentAccountId(list[0]?.id ?? null);
}
