import { createContext, useContext, useState, useCallback } from 'react';
import {
  type Business,
  getPrimaryBusiness, PRIMARY_BUSINESS_ID, setSelectedId,
  updateBusiness as storageUpdate,
} from '@/lib/business';

interface BusinessContextValue {
  businesses: Business[];
  selected: Business | null;
  selectBusiness: (id: string) => void;
  createBusiness: (data: Omit<Business, 'id' | 'createdAt'>) => Business;
  editBusiness: (id: string, data: Partial<Omit<Business, 'id' | 'createdAt'>>) => void;
  removeBusiness: (id: string) => void;
}

const BusinessContext = createContext<BusinessContextValue | null>(null);

export function BusinessProvider({ children }: { children: React.ReactNode }) {
  const [businesses, setBusinesses] = useState<Business[]>(() => [getPrimaryBusiness()]);
  const [selectedId, setLocalSelectedId] = useState<string>(PRIMARY_BUSINESS_ID);

  const selected = businesses.find((b) => b.id === selectedId) ?? null;

  const reload = () => setBusinesses([getPrimaryBusiness()]);

  const selectBusiness = useCallback((id: string) => {
    if (id !== PRIMARY_BUSINESS_ID) {
      throw new Error('Korat Air & Sound ERP supports one business only');
    }
    setSelectedId(id);
    setLocalSelectedId(id);
  }, []);

  const createBusiness = useCallback((data: Omit<Business, 'id' | 'createdAt'>) => {
    void data;
    throw new Error('Korat Air & Sound ERP does not support creating additional businesses');
  }, []);

  const editBusiness = useCallback((id: string, data: Partial<Omit<Business, 'id' | 'createdAt'>>) => {
    if (id !== PRIMARY_BUSINESS_ID) {
      throw new Error('Korat Air & Sound ERP supports one business only');
    }
    storageUpdate(id, data);
    reload();
  }, []);

  const removeBusiness = useCallback((_id: string) => {
    throw new Error('Business records are retained; business deletion is not supported');
  }, []);

  return (
    <BusinessContext.Provider value={{ businesses, selected, selectBusiness, createBusiness, editBusiness, removeBusiness }}>
      {children}
    </BusinessContext.Provider>
  );
}

export function useBusiness() {
  const ctx = useContext(BusinessContext);
  if (!ctx) throw new Error('useBusiness must be used within BusinessProvider');
  return ctx;
}
