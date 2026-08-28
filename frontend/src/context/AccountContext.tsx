import { createContext, useContext, useState, useCallback } from 'react';
import {
  type Account,
  getAccounts, getCurrentAccountId, setCurrentAccountId,
  upsertAccount, removeAccount as storageRemove,
} from '@/lib/account';

interface AccountContextValue {
  accounts: Account[];
  current: Account | null;
  /** สมัคร/login — ถ้า email ซ้ำ = login บัญชีเดิม */
  signIn: (email: string, displayName?: string) => Account;
  switchAccount: (id: string) => void;
  /** ลบบัญชีออกจากอุปกรณ์นี้ — ไม่ได้ลบข้อมูลบน server */
  removeLocal: (id: string) => void;
}

const AccountContext = createContext<AccountContextValue | null>(null);

export function AccountProvider({ children }: { children: React.ReactNode }) {
  const [accounts,   setAccounts]   = useState<Account[]>(() => getAccounts());
  const [currentId,  setCurrentId]  = useState<string | null>(() => getCurrentAccountId());

  const current = accounts.find((a) => a.id === currentId) ?? null;

  const reload = () => {
    const list = getAccounts();
    setAccounts(list);
    return list;
  };

  const signIn = useCallback((email: string, displayName?: string): Account => {
    const account = upsertAccount({ email, displayName });
    reload();
    setCurrentId(account.id);
    return account;
  }, []);

  const switchAccount = useCallback((id: string) => {
    setCurrentAccountId(id);
    setCurrentId(id);
  }, []);

  const removeLocal = useCallback((id: string) => {
    storageRemove(id);
    const remaining = reload();
    const nextId = remaining[0]?.id ?? null;
    setCurrentAccountId(nextId);
    setCurrentId(nextId);
  }, []);

  return (
    <AccountContext.Provider value={{ accounts, current, signIn, switchAccount, removeLocal }}>
      {children}
    </AccountContext.Provider>
  );
}

export function useAccount() {
  const ctx = useContext(AccountContext);
  if (!ctx) throw new Error('useAccount must be inside AccountProvider');
  return ctx;
}
