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
const PAGE_TIMEOUT_MS = 5000;
const REVIEW_PAGE_SIZE = 500;

function valid(r: unknown): r is Review {
  if (!r || typeof r !== 'object' || Array.isArray(r)) return false;
  const x = r as Partial<Review>;
  return typeof x.id === 'string' && x.id.length > 0 &&
    typeof x.tool === 'string' && x.tool.length > 0 && x.tool.length <= 60 &&
    typeof x.rating === 'number' && Number.isInteger(x.rating) && x.rating >= 1 && x.rating <= 5 &&
    typeof x.name === 'string' && x.name.length <= 40 &&
    typeof x.text === 'string' && x.text.length <= 500 &&
    typeof x.date === 'string' && Number.isFinite(Date.parse(x.date));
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

/** Prefer the authoritative database row when a local cached copy represents the same user's review. */
function mergeReviews(remoteRows: Stored[], localRows: Stored[]): Stored[] {
  const seen = new Set(remoteRows.map((r) => `${r.userId ?? ''}\u0000${r.tool}`));
  const merged = [...remoteRows];
  for (const row of localRows) {
    const key = `${row.userId ?? ''}\u0000${row.tool}`;
    if (seen.has(key)) continue;
    seen.add(key);
    merged.push(row);
  }
  return merged.sort((a, b) => Date.parse(b.date) - Date.parse(a.date));
}

/** Shared reviews come from Supabase when it is configured and reachable. */
export function useReviews() {
  const [stored, setStored] = useState<Stored[]>([]);
  const [storedForUid, setStoredForUid] = useState<string | null>(null);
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
      setStoredForUid(null);
      setRemote(false);
      setLoading(false);
      return;
    }
    let alive = true;
    const local = loadLocal(uid);
    setStored(local);
    setStoredForUid(uid);
    setRemote(false);
    setLoading(true);
    (async () => {
      try {
        const supabase = await getSupabaseIdle();
        if (!supabase || !alive) return;
        // Use bounded range queries instead of a single 1,000-row request.
        // Apply a timeout per page so a large review collection can finish paging.
        // The stable secondary ordering makes page boundaries deterministic.
        const remoteRows: Stored[] = [];
        for (let from = 0; alive; from += REVIEW_PAGE_SIZE) {
          let timer: number | undefined;
          const pageRequest = supabase.from('reviews').select(COLUMNS)
            .order('created_at', { ascending: false })
            .order('id', { ascending: true })
            .range(from, from + REVIEW_PAGE_SIZE - 1);
          const page = await Promise.race([
            pageRequest,
            new Promise<never>((_, reject) => {
              timer = window.setTimeout(() => reject(new Error('Review page request timed out')), PAGE_TIMEOUT_MS);
            }),
          ]).finally(() => window.clearTimeout(timer));
          if (!alive || page.error || !page.data) return;
          remoteRows.push(...page.data.map((r) => fromRow(r as Row)));
          if (page.data.length < REVIEW_PAGE_SIZE) break;
        }

        if (!alive) return;
        setStored(mergeReviews(remoteRows, local));
        setRemote(true);
      } catch { /* keep this user's local cache */ }
      finally {
        if (alive) setLoading(false);
      }
    })();
    return () => { alive = false; };
  }, [uid]);

  const reviews = useMemo<Review[]>(() => (storedForUid === uid ? stored : [])
    .filter((r) => !r.local || r.userId === uid)
    .map((r) => ({
      id: r.id, tool: r.tool, rating: r.rating, name: r.name, text: r.text, date: r.date,
      mine: !!uid && r.userId === uid,
    })), [stored, storedForUid, uid]);

  const isMine = (r: Stored, tool: string, owner: string | null) => r.tool === tool && !!owner && r.userId === owner;

  const save = useCallback(async (tool: string, rating: number, nameIn: string, textIn: string): Promise<boolean> => {
    const normalizedTool = tool.trim();
    if (!uid || !normalizedTool || normalizedTool.length > 60 || !Number.isInteger(rating) || rating < 1 || rating > 5) return false;
    const name = nameIn.trim().slice(0, 40);
    const text = textIn.trim().slice(0, 500);
    if (remote) {
      try {
        const supabase = await getSupabase();
        const owner = await currentUserId();
        if (!supabase || !owner || owner !== uid) return false;
        const { data, error } = await supabase.from('reviews')
          .upsert({ tool: normalizedTool, user_id: owner, rating, name, text }, { onConflict: 'tool,user_id' })
          .select(COLUMNS).single();
        if (error || !data) return false;
        setStored((prev) => [fromRow(data as Row), ...prev.filter((r) => !isMine(r, normalizedTool, owner))]);
        return true;
      } catch { return false; }
    }
    setStored((prev) => {
      const next: Stored[] = [
        { id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), tool: normalizedTool, rating, name, text, date: new Date().toISOString(), userId: uid, local: true },
        ...prev.filter((r) => !isMine(r, normalizedTool, uid)),
      ];
      persist(uid, next);
      return next;
    });
    return true;
  }, [remote, uid]);

  const remove = useCallback(async (tool: string): Promise<boolean> => {
    const normalizedTool = tool.trim();
    if (!uid || !normalizedTool) return false;
    if (remote) {
      try {
        const supabase = await getSupabase();
        const owner = await currentUserId();
        if (!supabase || !owner || owner !== uid) return false;
        const { error } = await supabase.from('reviews').delete().eq('tool', normalizedTool).eq('user_id', owner);
        if (error) return false;
      } catch { return false; }
    }
    setStored((prev) => {
      const next = prev.filter((r) => !isMine(r, normalizedTool, uid));
      persist(uid, next);
      return next;
    });
    return true;
  }, [remote, uid]);

  const statsByTool = useMemo(() => {
    const totals = new Map<string, { sum: number; count: number }>();
    if (storedForUid !== uid) return new Map<string, { avg: number; count: number }>();

    for (const review of stored) {
      if (review.local && review.userId !== uid) continue;
      const total = totals.get(review.tool);
      if (total) {
        total.sum += review.rating;
        total.count += 1;
      } else {
        totals.set(review.tool, { sum: review.rating, count: 1 });
      }
    }

    return new Map([...totals].map(([tool, total]) => [
      tool,
      { avg: total.sum / total.count, count: total.count },
    ]));
  }, [stored, storedForUid, uid]);

  const stats = useCallback((tool: string) => statsByTool.get(tool) ?? { avg: 0, count: 0 }, [statsByTool]);

  return { reviews, save, remove, stats, shared: remote, loading };
}
