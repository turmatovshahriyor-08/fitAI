import { useEffect, useRef, useState, type ReactNode } from 'react';
import { getSupabase, getSupabaseIdle, hasStoredLogin, signInWithGoogle, supabaseConfigured } from './supabase';
import { ui, type Lang } from './data';
import { initialLang, saveLang } from './lang';

type Gate = 'checking' | 'out' | 'in';
const RETURN_KEY = 'fitai-return';
const LANG_LABEL: Record<Lang, string> = { uz: 'O‘zbek', en: 'English', ru: 'Русский' };

/** Coming back from Google: the address carries the sign-in result. */
const comingBackFromGoogle = () => /access_token=|[?&]code=/.test(window.location.hash + window.location.search);

function rememberPage() {
  try { sessionStorage.setItem(RETURN_KEY, window.location.pathname + window.location.search); } catch { /* ignore */ }
}

/** After Google, go back to the page the person came from (e.g. a tool page). */
function restorePage() {
  try {
    const back = sessionStorage.getItem(RETURN_KEY);
    sessionStorage.removeItem(RETURN_KEY);
    if (back && back.startsWith(import.meta.env.BASE_URL)) window.history.replaceState(null, '', back);
  } catch { /* ignore */ }
}

function GoogleG() {
  return (
    <svg width="20" height="20" viewBox="0 0 48 48" aria-hidden="true">
      <path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.8 2.4 30.3 0 24 0 14.6 0 6.5 5.4 2.6 13.2l7.9 6.1C12.4 13.6 17.7 9.5 24 9.5z" />
      <path fill="#4285F4" d="M46.5 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.7c-.6 3-2.3 5.5-4.8 7.2l7.6 5.9c4.4-4.1 7-10.1 7-17.6z" />
      <path fill="#FBBC05" d="M10.5 28.7a14.5 14.5 0 0 1 0-9.4l-7.9-6.1a24 24 0 0 0 0 21.6l7.9-6.1z" />
      <path fill="#34A853" d="M24 48c6.5 0 12-2.1 16-5.8l-7.6-5.9c-2.1 1.4-4.9 2.3-8.4 2.3-6.3 0-11.6-4.1-13.5-9.8l-7.9 6.1C6.5 42.6 14.6 48 24 48z" />
    </svg>
  );
}

/**
 * Nothing of the site is drawn until the visitor is signed in with Google.
 * A saved sign-in is recognised straight from localStorage, so returning visitors see no delay;
 * the library is only loaded to confirm it in the background (or when someone presses the button).
 */
export function AuthGate({ children }: { children: ReactNode }) {
  const [state, setState] = useState<Gate>(() =>
    !supabaseConfigured ? 'out' : comingBackFromGoogle() ? 'checking' : hasStoredLogin() ? 'in' : 'out');
  const stateRef = useRef<Gate>(state);
  const [lang, setLang] = useState<Lang>(initialLang);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const t = ui[lang];

  useEffect(() => {
    if (stateRef.current === 'out') return; // nothing to watch; the button loads the library when pressed
    let alive = true;
    let unsubscribe: (() => void) | undefined;
    let timer: number | undefined;
    const apply = (signedIn: boolean) => {
      window.clearTimeout(timer);
      if (signedIn) {
        if (stateRef.current === 'checking') restorePage(); // before the site draws, so it reads the right address
        stateRef.current = 'in';
        setState('in');
      } else {
        stateRef.current = 'out';
        setState('out');
      }
    };
    if (stateRef.current === 'checking') timer = window.setTimeout(() => { if (alive) apply(false); }, 12000);
    (stateRef.current === 'checking' ? getSupabase() : getSupabaseIdle()).then((sb) => {
      if (!alive) return;
      if (!sb) { if (stateRef.current === 'checking') apply(false); return; } // offline with a saved login: stay in
      const { data: { subscription } } = sb.auth.onAuthStateChange((_event, session) => {
        if (alive) apply(!!session && !session.user.is_anonymous);
      });
      unsubscribe = () => subscription.unsubscribe();
    });
    return () => { alive = false; window.clearTimeout(timer); unsubscribe?.(); };
  }, []);

  const pickLang = (l: Lang) => { setLang(l); saveLang(l); document.documentElement.lang = l; };

  const signIn = async () => {
    setBusy(true);
    setFailed(false);
    rememberPage();
    try {
      await signInWithGoogle(); // the browser now leaves for Google
    } catch {
      setFailed(true);
      setBusy(false);
    }
  };

  if (state === 'in') return <>{children}</>;

  return (
    <main className="grid min-h-dvh place-items-center px-4 py-10">
      <section aria-labelledby="gate-title" className="glass glass-strong gate-card w-full max-w-md rounded-3xl p-7 text-center sm:p-9">
        <img src={`${import.meta.env.BASE_URL}fitai-logo.svg`} alt="" width={56} height={56} className="mx-auto h-14 w-14" />
        <p className="mt-3 text-2xl font-bold tracking-tight">fit<span className="text-accent-500">AI</span></p>
        <h1 id="gate-title" className="mt-6 text-xl font-semibold">{state === 'checking' ? t.gateChecking : t.gateTitle}</h1>
        {state === 'out' && (
          <>
            <p className="mt-2 text-sm text-zinc-700 dark:text-zinc-300">{t.gateText}</p>
            <button type="button" onClick={signIn} disabled={!supabaseConfigured || busy}
              className="mt-6 inline-flex min-h-12 w-full items-center justify-center gap-3 rounded-2xl bg-white px-4 text-sm font-semibold text-zinc-800 shadow-md ring-1 ring-black/10 transition active:scale-[0.98] disabled:opacity-60">
              <GoogleG />{busy ? t.loginBusy : t.loginGoogle}
            </button>
            {(!supabaseConfigured || failed) && <p role="alert" className="mt-3 text-xs text-red-600 dark:text-red-400">{!supabaseConfigured ? t.loginUnavailable : t.gateError}</p>}
            <p className="mt-4 text-xs text-zinc-600 dark:text-zinc-400">{t.gateNote}</p>
          </>
        )}
        <div role="group" aria-label="Language" className="glass mt-6 inline-flex rounded-full p-1">
          {(['uz', 'en', 'ru'] as const).map((l) => (
            <button key={l} type="button" onClick={() => pickLang(l)} aria-pressed={lang === l}
              className={`min-h-9 rounded-full px-3.5 text-sm ${lang === l ? 'glass-active text-white' : 'text-zinc-700 dark:text-zinc-200'}`}>
              {LANG_LABEL[l]}
            </button>
          ))}
        </div>
      </section>
    </main>
  );
}
