import { useCallback, useEffect, useState } from 'react';
import { session } from './cloud';

const KEY = 'retint-favorites';
const OWNER = 'fitai-fav-owner'; // whose list is cached here, so one account never inherits another's

function load(): string[] {
  try {
    const d = JSON.parse(localStorage.getItem(KEY) || '[]');
    return Array.isArray(d) ? d.filter((x) => typeof x === 'string') : [];
  } catch { return []; }
}
function store(list: string[]) {
  try { localStorage.setItem(KEY, JSON.stringify(list)); } catch { /* ignore */ }
}

/** Favorites saved to the account (all devices), cached in the browser. */
export function useFavorites() {
  const [favs, setFavs] = useState<string[]>(load);

  useEffect(() => {
    (async () => {
      const s = await session();
      if (!s) return;
      const { data, error } = await s.sb.from('favorites').select('tool');
      if (error) return; // backend.sql not run yet: stay local
      let list = data.map((r) => String(r.tool));
      const owner = localStorage.getItem(OWNER);
      if (!owner) { // first sign-in on this browser: upload what was saved before
        const extra = load().filter((t) => !list.includes(t));
        if (extra.length) {
          const res = await s.sb.from('favorites').upsert(extra.map((tool) => ({ user_id: s.uid, tool })));
          if (res.error) return;
          list = [...list, ...extra];
        }
      }
      localStorage.setItem(OWNER, s.uid);
      store(list);
      setFavs(list);
    })().catch(() => { /* offline */ });
  }, []);

  const toggle = useCallback((name: string) => {
    setFavs((prev) => {
      const saved = !prev.includes(name);
      const next = saved ? [...prev, name] : prev.filter((n) => n !== name);
      store(next);
      void session().then(async (s) => {
        if (!s) return;
        if (saved) await s.sb.from('favorites').upsert({ user_id: s.uid, tool: name });
        else await s.sb.from('favorites').delete().eq('user_id', s.uid).eq('tool', name);
      });
      return next;
    });
  }, []);

  return { favs, toggle };
}
