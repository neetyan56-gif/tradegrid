import { useEffect, useState } from 'react';
import type { Catalog } from '@tradegrid/shared';
import { api } from './session';
export function useCatalog(wanted = true) {
  const [catalog, setCatalog] = useState<Catalog | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    if (!wanted) return;
    let active = true;
    api<Catalog>('/catalog').then(c => { if (active) setCatalog(c); }, e => { if (active) setError((e as Error).message); });
    return () => { active = false; };
  }, [wanted]);
  return { catalog, error };
}
export const priceLabel = (cents: number | null) => (cents === null ? 'Custom' : `$${cents / 100}`);
