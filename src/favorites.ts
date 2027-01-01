import { useCallback, useEffect, useState } from 'react';
import { getSupabaseIdle } from './supabase';

const KEY = 'fitai-favorites:';

function load(uid: string): string[] {
  try {
    const d = JSON.parse(localStorage.getItem(KEY + uid) || '[]');
    return Array.isArray(d) ? d.filter((x) => typeof x === 'string') : [];
  } catch { return []; }
}
function store(uid: string, list: string[]) {
  try { localStorage.setItem(KEY + uid, JSON.stringify(list)); } catch { /* ignore */ }
}

/** Favorites are cached per authenticated user and synced to that user's database rows. */
export function useFavorites() {
  const [uid, setUid] = useState<string | null>(null);
  const [favs, setFavs] = useState<string[]>([]);

  useEffect(() => {
    let alive = true;
    let unsubscribe: (() => void) | undefined;
    getSupabaseIdle().then((sb) => {
      if (!sb || !alive) return;
      sb.auth.getSession().then(({ data }) => {
        if (alive) {
          const user = data.session?.user;
          setUid(user && !user.is_anonymous ? user.id : null);
        }
      });
      const { data: { subscription } } = sb.auth.onAuthStateChange((_event, session) => {
        const user = session?.user;
        setUid(user && !user.is_anonymous ? user.id : null);
      });
      unsubscribe = () => subscription.unsubscribe();
    });
    return () => { alive = false; unsubscribe?.(); };
  }, []);

  useEffect(() => {
    if (!uid) { setFavs([]); return; }
    let alive = true;
    setFavs(load(uid));
    (async () => {
      const sb = await getSupabaseIdle();
      if (!sb || !alive) return;
      const { data, error } = await sb.from('favorites').select('tool');
      if (error || !data || !alive) return;
      const list = [...new Set(data.map((r) => String(r.tool)))];
      store(uid, list);
      setFavs(list);
    })().catch(() => { /* offline: keep this user's own local cache */ });
    return () => { alive = false; };
  }, [uid]);

  const toggle = useCallback((name: string) => {
    if (!uid) return;
    setFavs((prev) => {
      const saved = !prev.includes(name);
      const next = saved ? [...prev, name] : prev.filter((n) => n !== name);
      store(uid, next);
      void getSupabaseIdle().then(async (sb) => {
        if (!sb) return;
        if (saved) await sb.from('favorites').upsert({ user_id: uid, tool: name });
        else await sb.from('favorites').delete().eq('user_id', uid).eq('tool', name);
      });
      return next;
    });
  }, [uid]);

  return { favs, toggle };
}
