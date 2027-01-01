import { useCallback, useEffect, useRef, useState } from 'react';
import { getSupabaseIdle } from './supabase';

const KEY = 'fitai-favorites:';

function load(uid: string): string[] {
  try {
    const d = JSON.parse(localStorage.getItem(KEY + uid) || '[]');
    return Array.isArray(d) ? [...new Set(d.filter((x): x is string => typeof x === 'string' && x.length > 0 && x.length <= 60))] : [];
  } catch { return []; }
}
function store(uid: string, list: string[]) {
  try { localStorage.setItem(KEY + uid, JSON.stringify(list)); } catch { /* storage unavailable */ }
}

/** Favorites are cached per authenticated user and synced to that user's database rows. */
export function useFavorites() {
  const [uid, setUid] = useState<string | null>(null);
  const [favs, setFavs] = useState<string[]>([]);
  const [favsUid, setFavsUid] = useState<string | null>(null);
  const favsRef = useRef<string[]>([]);
  const mutationVersion = useRef(0);
  const writeQueue = useRef<Promise<void>>(Promise.resolve());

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
    }).catch(() => {
      // The local cache remains available when Supabase cannot be reached.
    });
    return () => { alive = false; unsubscribe?.(); };
  }, []);

  useEffect(() => {
    if (!uid) {
      favsRef.current = [];
      setFavs([]);
      setFavsUid(null);
      return;
    }
    let alive = true;
    const cached = load(uid);
    const versionAtStart = mutationVersion.current;
    favsRef.current = cached;
    setFavs(cached);
    setFavsUid(uid);

    (async () => {
      const sb = await getSupabaseIdle();
      if (!sb || !alive) return;
      const { data, error } = await sb.from('favorites').select('tool');
      if (error || !data || !alive || mutationVersion.current !== versionAtStart) return;
      const list = [...new Set(data.map((r) => String(r.tool)))];
      favsRef.current = list;
      store(uid, list);
      setFavs(list);
    })().catch(() => {
      // Offline: retain this user's own local cache.
    });

    return () => { alive = false; };
  }, [uid]);

  const toggle = useCallback((nameIn: string) => {
    const name = nameIn.trim();
    // Do not let stale state from a previous account be rendered or mutated during auth transitions.
    if (!uid || favsUid !== uid || !name || name.length > 60) return;

    const current = favsRef.current;
    const saved = !current.includes(name);
    const next = saved ? [...current, name] : current.filter((n) => n !== name);
    favsRef.current = next;
    setFavs(next);
    store(uid, next);
    mutationVersion.current += 1;

    // Serialize writes so rapid add/remove actions for one tool cannot arrive out of order.
    writeQueue.current = writeQueue.current.catch(() => undefined).then(async () => {
      const sb = await getSupabaseIdle();
      if (!sb) return;
      const result = saved
        ? await sb.from('favorites').upsert({ user_id: uid, tool: name }, { onConflict: 'user_id,tool' })
        : await sb.from('favorites').delete().eq('user_id', uid).eq('tool', name);
      if (result.error) {
        // Keep the local cache so the in-session UI does not lose the selection.
        return;
      }
    });
    void writeQueue.current.catch(() => undefined);
  }, [favsUid, uid]);

  return { favs: favsUid === uid ? favs : [], toggle };
}
