import { useCallback, useEffect, useMemo, useState } from 'react';
import { getSupabase, getSupabaseIdle, currentUserId, supabaseConfigured } from './supabase';

export interface Review {
  id: string;
  tool: string;
  rating: number;
  name: string;
  text: string;
  date: string;
  mine: boolean;
}

/** A review as kept in state: ownership is worked out from the current user, so it follows sign-in/sign-out. */
interface Stored { id: string; tool: string; rating: number; name: string; text: string; date: string; userId?: string; local?: boolean }
interface Row { id: string; tool: string; user_id: string; rating: number; name: string; text: string; created_at: string }

const KEY = 'fitai-reviews:';
const COLUMNS = 'id, tool, user_id, rating, name, text, created_at';
const LOAD_TIMEOUT_MS = 5000;

function valid(r: unknown): r is Review {
  const x = r as Review;
  return !!x && typeof x.id === 'string' && typeof x.tool === 'string' &&
    typeof x.rating === 'number' && x.rating >= 1 && x.rating <= 5 &&
    typeof x.name === 'string' && typeof x.text === 'string' && typeof x.date === 'string';
}

function loadLocal(uid: string): Stored[] {
  try {
    const raw = localStorage.getItem(KEY + uid);
    const d = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(d)) return [];
    return d.filter(valid).map((r) => ({ id: r.id, tool: r.tool, rating: r.rating, name: r.name, text: r.text, date: r.date, userId: uid, local: true }));
  } catch {
    return [];
  }
}

function persist(uid: string, list: Stored[]) {
  try {
    localStorage.setItem(KEY + uid, JSON.stringify(list.filter((r) => r.local).map((r) => ({ ...r, mine: true }))));
  } catch { /* storage unavailable */ }
}

const fromRow = (r: Row): Stored => ({ id: r.id, tool: r.tool, rating: r.rating, name: r.name, text: r.text, date: r.created_at, userId: r.user_id });

/** Shared reviews come from Supabase when it is configured and reachable. */
export function useReviews() {
  const [stored, setStored] = useState<Stored[]>([]);
  const [uid, setUid] = useState<string | null>(null);
  const [remote, setRemote] = useState(false);
  const [loading, setLoading] = useState(supabaseConfigured);

  useEffect(() => {
    if (!supabaseConfigured) return;
    let alive = true;
    let unsubscribe: (() => void) | undefined;
    getSupabaseIdle().then((sb) => {
      if (!sb || !alive) return;
      sb.auth.getSession().then(({ data }) => {
        if (!alive) return;
        const user = data.session?.user;
        setUid(user && !user.is_anonymous ? user.id : null);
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
    if (!uid) {
      setStored([]);
      setRemote(false);
      setLoading(false);
      return;
    }
    let alive = true;
    let gaveUp = false;
    let timer: number | undefined;
    const local = loadLocal(uid);
    setStored(local);
    setRemote(false);
    setLoading(true);
    (async () => {
      try {
        const supabase = await getSupabaseIdle();
        if (!supabase || !alive) return;
        timer = window.setTimeout(() => { gaveUp = true; if (alive) setLoading(false); }, LOAD_TIMEOUT_MS);
        const { data, error } = await supabase.from('reviews').select(COLUMNS)
          .order('created_at', { ascending: false }).limit(1000);
        if (error || !data || !alive || gaveUp) return;
        const combined = [...data.map((r) => fromRow(r as Row)), ...local];
        setStored(combined);
        setRemote(true);
      } catch { /* keep this user's local cache */ }
      finally {
        window.clearTimeout(timer);
        if (alive) setLoading(false);
      }
    })();
    return () => { alive = false; window.clearTimeout(timer); };
  }, [uid]);

  const reviews = useMemo<Review[]>(() => stored.map((r) => ({
    id: r.id, tool: r.tool, rating: r.rating, name: r.name, text: r.text, date: r.date,
    mine: !!uid && r.userId === uid,
  })), [stored, uid]);

  const isMine = (r: Stored, tool: string, owner: string | null) => r.tool === tool && !!owner && r.userId === owner;

  const save = useCallback(async (tool: string, rating: number, nameIn: string, textIn: string): Promise<boolean> => {
    const name = nameIn.trim().slice(0, 40);
    const text = textIn.trim().slice(0, 500);
    if (!uid) return false;
    if (remote) {
      try {
        const supabase = await getSupabase();
        const owner = await currentUserId();
        if (!supabase || !owner || owner !== uid) return false;
        const { data, error } = await supabase.from('reviews')
          .upsert({ tool, user_id: owner, rating, name, text }, { onConflict: 'tool,user_id' })
          .select(COLUMNS).single();
        if (error || !data) return false;
        setStored((prev) => [fromRow(data as Row), ...prev.filter((r) => !isMine(r, tool, owner))]);
        return true;
      } catch { return false; }
    }
    setStored((prev) => {
      const next: Stored[] = [
        { id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), tool, rating, name, text, date: new Date().toISOString(), userId: uid, local: true },
        ...prev.filter((r) => !isMine(r, tool, uid)),
      ];
      persist(uid, next);
      return next;
    });
    return true;
  }, [remote, uid]);

  const remove = useCallback(async (tool: string): Promise<boolean> => {
    if (!uid) return false;
    if (remote) {
      try {
        const supabase = await getSupabase();
        const owner = await currentUserId(false);
        if (!supabase || !owner || owner !== uid) return false;
        const { error } = await supabase.from('reviews').delete().eq('tool', tool).eq('user_id', owner);
        if (error) return false;
      } catch { return false; }
    }
    setStored((prev) => {
      const next = prev.filter((r) => !isMine(r, tool, uid));
      persist(uid, next);
      return next;
    });
    return true;
  }, [remote, uid]);

  const stats = useCallback((tool: string) => {
    const list = stored.filter((r) => r.tool === tool && (!r.local || r.userId === uid));
    const avg = list.length ? list.reduce((s, r) => s + r.rating, 0) / list.length : 0;
    return { avg, count: list.length };
  }, [stored]);

  return { reviews: reviews.filter((r) => !stored.find((x) => x.id === r.id)?.local || stored.find((x) => x.id === r.id)?.userId === uid), save, remove, stats, shared: remote, loading };
}
