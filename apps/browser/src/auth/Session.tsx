import { useEffect, useState } from 'react';
import { api } from '../api/client';

export type Me = { subject: string; display_name: string; slug: string };

export function useSession(): { me: Me | null; loading: boolean } {
  const [me, setMe] = useState<Me | null>(null);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    api<Me>('/me')
      .then(setMe)
      .catch(() => setMe(null))
      .finally(() => setLoading(false));
  }, []);
  return { me, loading };
}
