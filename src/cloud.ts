import { currentUserId, getSupabase } from './supabase';

/** Client and user id of the signed-in person, or null when unavailable. */
export async function session() {
  const sb = await getSupabase();
  const uid = await currentUserId(false);
  return sb && uid ? { sb, uid } : null;
}

export async function recordView(tool: string) {
  try {
    const s = await session();
    await s?.sb.from('view_history').upsert({ user_id: s.uid, tool, viewed_at: new Date().toISOString() });
  } catch { /* history must never break the page */ }
}
