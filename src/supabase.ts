import type { SupabaseClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const key = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

/** True when the site has Supabase settings. The library itself is loaded later, off the critical path. */
export const supabaseConfigured = Boolean(url && key);

let client: Promise<SupabaseClient | null> | null = null;

/** Loads the Supabase library on first use (about 190 KB that the first screen does not need). */
export function getSupabase(): Promise<SupabaseClient | null> {
  if (!supabaseConfigured) return Promise.resolve(null);
  client ??= import('@supabase/supabase-js')
    .then(({ createClient }) => createClient(url as string, key as string))
    .catch(() => null);
  return client;
}

/** Same, but waits until the browser is idle, so background setup never competes with scrolling or the first paint. */
export function getSupabaseIdle(): Promise<SupabaseClient | null> {
  return new Promise((resolve) => {
    const run = () => resolve(getSupabase());
    if (typeof window.requestIdleCallback === 'function') window.requestIdleCallback(run, { timeout: 2500 });
    else setTimeout(run, 300);
  });
}

/** Existing session's user id; with create=true, signs in anonymously when there is none. */
export async function currentUserId(create: boolean): Promise<string | null> {
  const sb = await getSupabase();
  if (!sb) return null;
  try {
    const { data } = await sb.auth.getSession();
    if (data.session) return data.session.user.id;
    if (!create) return null;
    const res = await sb.auth.signInAnonymously();
    return res.data.user?.id ?? null;
  } catch {
    return null;
  }
}

/** Where supabase-js keeps its session in localStorage. */
function sessionKey(): string | null {
  try { return `sb-${new URL(url as string).hostname.split('.')[0]}-auth-token`; } catch { return null; }
}

/**
 * Reads the saved session without loading the library, so the first screen stays fast.
 * True only for a real (non-anonymous) sign-in that can still be refreshed.
 */
export function hasStoredLogin(): boolean {
  const key = sessionKey();
  if (!key) return false;
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return false;
    const s = JSON.parse(raw);
    return Boolean(s?.refresh_token && s?.user && !s.user.is_anonymous);
  } catch {
    return false;
  }
}

/** Starts the Google sign-in; the browser leaves the page. Throws if it cannot start. */
export async function signInWithGoogle(): Promise<void> {
  const sb = await getSupabase();
  if (!sb) throw new Error('unavailable');
  const redirectTo = `${window.location.origin}${import.meta.env.BASE_URL}`;
  const { data: { session } } = await sb.auth.getSession();
  if (session?.user.is_anonymous) {
    // An old guest session: try to keep its data by linking, else start fresh
    const { error } = await sb.auth.linkIdentity({ provider: 'google', options: { redirectTo } });
    if (!error) return;
    await sb.auth.signOut();
  }
  const { error } = await sb.auth.signInWithOAuth({ provider: 'google', options: { redirectTo } });
  if (error) throw error;
}


/** Sign in with an email address and password. */
export async function signInWithEmail(email: string, password: string): Promise<void> {
  const sb = await getSupabase();
  if (!sb) throw new Error('unavailable');
  const { error } = await sb.auth.signInWithPassword({ email: email.trim(), password });
  if (error) throw error;
}

/** Create an account; Supabase may require email confirmation before the first session. */
export async function signUpWithEmail(email: string, password: string): Promise<boolean> {
  const sb = await getSupabase();
  if (!sb) throw new Error('unavailable');
  const emailRedirectTo = `${window.location.origin}${import.meta.env.BASE_URL}`;
  const { data, error } = await sb.auth.signUp({
    email: email.trim(),
    password,
    options: { emailRedirectTo },
  });
  if (error) throw error;
  return Boolean(data.session);
}

/** Starts Sign in with Apple using Supabase OAuth. */
export async function signInWithApple(): Promise<void> {
  const sb = await getSupabase();
  if (!sb) throw new Error('unavailable');
  const redirectTo = `${window.location.origin}${import.meta.env.BASE_URL}`;
  const { error } = await sb.auth.signInWithOAuth({
    provider: 'apple',
    options: { redirectTo },
  });
  if (error) throw error;
}


/** Send a password-reset email. The redirect must be allow-listed in Supabase Auth URL Configuration. */
export async function resetPasswordForEmail(email: string): Promise<void> {
  const sb = await getSupabase();
  if (!sb) throw new Error('unavailable');
  const redirectTo = `${window.location.origin}${import.meta.env.BASE_URL}`;
  const { error } = await sb.auth.resetPasswordForEmail(email.trim(), { redirectTo });
  if (error) throw error;
}

/** Resend the email-confirmation link for an account that has not confirmed its address. */
export async function resendSignupConfirmation(email: string): Promise<void> {
  const sb = await getSupabase();
  if (!sb) throw new Error('unavailable');
  const emailRedirectTo = `${window.location.origin}${import.meta.env.BASE_URL}`;
  const { error } = await sb.auth.resend({ type: 'signup', email: email.trim(), options: { emailRedirectTo } });
  if (error) throw error;
}


/** Set a new password after the user follows a recovery link. */
export async function updateAccountPassword(password: string): Promise<void> {
  const sb = await getSupabase();
  if (!sb) throw new Error('unavailable');
  const { error } = await sb.auth.updateUser({ password });
  if (error) throw error;
}
