import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { getSupabase, getSupabaseIdle, hasStoredLogin, signInWithGoogle, signInWithApple, signInWithEmail, signUpWithEmail, resetPasswordForEmail, resendSignupConfirmation, updateAccountPassword, supabaseConfigured } from './supabase';
import { ui, type Lang } from './data';
import { initialLang, saveLang } from './lang';

type Gate = 'checking' | 'out' | 'in' | 'recovery';
const RETURN_KEY = 'fitai-return';
const LANG_LABEL: Record<Lang, string> = { uz: 'O‘zbek', en: 'English', ru: 'Русский' };

const TURNSTILE_SITE_KEY = '0x4AAAAAAHMpkC_Z1ifH3drr';

type TurnstileApi = {
  render: (container: HTMLElement, options: {
    sitekey: string;
    callback: (token: string) => void;
    'expired-callback'?: () => void;
    'error-callback'?: () => void;
    theme?: 'auto' | 'light' | 'dark';
  }) => string;
  reset: (widgetId?: string) => void;
  remove: (widgetId: string) => void;
};

declare global {
  interface Window { turnstile?: TurnstileApi; }
}

/** Cloudflare Turnstile loaded explicitly so the CAPTCHA token can be passed to Supabase Auth. */
function TurnstileChallenge({ onToken, resetSignal }: { onToken: (token: string) => void; resetSignal: number }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const widgetIdRef = useRef<string | null>(null);
  const onTokenRef = useRef(onToken);
  onTokenRef.current = onToken;

  useEffect(() => {
    let disposed = false;
    const renderWidget = () => {
      if (disposed || !window.turnstile || !containerRef.current || widgetIdRef.current) return;
      widgetIdRef.current = window.turnstile.render(containerRef.current, {
        sitekey: TURNSTILE_SITE_KEY,
        callback: token => onTokenRef.current(token),
        'expired-callback': () => onTokenRef.current(''),
        'error-callback': () => onTokenRef.current(''),
        theme: 'auto',
      });
    };

    if (window.turnstile) {
      renderWidget();
    } else {
      let script = document.querySelector<HTMLScriptElement>('script[data-fitai-turnstile]');
      if (!script) {
        script = document.createElement('script');
        script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
        script.async = true;
        script.defer = true;
        script.dataset.fitaiTurnstile = 'true';
        document.head.appendChild(script);
      }
      script.addEventListener('load', renderWidget);
      if (window.turnstile) renderWidget();
      return () => {
        disposed = true;
        script?.removeEventListener('load', renderWidget);
        if (widgetIdRef.current) window.turnstile?.remove(widgetIdRef.current);
      };
    }

    return () => {
      disposed = true;
      if (widgetIdRef.current) window.turnstile?.remove(widgetIdRef.current);
    };
  }, []);

  useEffect(() => {
    if (resetSignal > 0 && widgetIdRef.current && window.turnstile) {
      onTokenRef.current('');
      window.turnstile.reset(widgetIdRef.current);
    }
  }, [resetSignal]);

  return <div className="flex justify-center py-2"><div ref={containerRef} /></div>;
}


/** Coming back from an OAuth sign-in: the address carries the result. */
const comingBackFromAuth = () => /access_token=|[?&]code=|type=recovery/.test(window.location.hash + window.location.search);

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

function AppleMark() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M16.365 1.43c0 1.14-.416 2.26-1.252 3.15-.84.97-2.214 1.71-3.42 1.61-.15-1.09.42-2.29 1.2-3.17.86-.95 2.34-1.64 3.47-1.59zm4.42 16.15c-.63 1.4-.94 2.03-1.76 3.28-1.14 1.73-2.75 3.9-4.75 3.92-1.77.02-2.23-.79-3.29-.79-1.53 0-2.01.77-3.28.82-1.31.05-2.3-1.32-3.14-2.55-1.71-2.46-3.02-6.97-1.26-10.01.88-1.52 2.44-2.48 4.13-2.51 1.29-.02 2.5.88 3.29.88.79 0 2.26-1.09 3.81-.93.65.03 2.47.26 3.64 1.98-.09.06-2.17 1.27-2.14 3.78.03 3 2.63 4 2.66 4.01-.02.07-.42 1.44-1.37 2.85M13 3.5c.71-.85 1.87-1.5 2.86-1.5.13 1.17-.34 2.34-1.03 3.2-.69.86-1.81 1.53-2.9 1.44-.15-1.15.4-2.34 1.07-3.14Z" />
    </svg>
  );
}

/**
 * Nothing of the site is drawn until the visitor is signed in with Apple, Google or email.
 * A saved sign-in is recognised straight from localStorage, so returning visitors see no delay;
 * the library is only loaded to confirm it in the background (or when someone presses the button).
 */
export function AuthGate({ children }: { children: ReactNode }) {
  const [state, setState] = useState<Gate>(() =>
    !supabaseConfigured ? 'out' : comingBackFromAuth() || hasStoredLogin() ? 'checking' : 'out');
  const stateRef = useRef<Gate>(state);
  const [lang, setLang] = useState<Lang>(initialLang);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [recoveryPassword, setRecoveryPassword] = useState('');
  const [emailMode, setEmailMode] = useState<'login' | 'signup' | 'reset'>('signup');
  const [emailMessage, setEmailMessage] = useState('');
  const [emailError, setEmailError] = useState('');
  const [captchaToken, setCaptchaToken] = useState('');
  const [captchaResetSignal, setCaptchaResetSignal] = useState(0);
  const t = ui[lang];

  useEffect(() => {
    if (stateRef.current === 'out') return; // the button loads the library when pressed; auth callbacks are watched for OAuth and password recovery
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
    (stateRef.current === 'checking' ? getSupabase() : getSupabaseIdle()).then(async (sb) => {
      if (!alive) return;
      if (!sb) { if (stateRef.current === 'checking') apply(false); return; } // offline with a saved login: stay in
      const { data: { subscription } } = sb.auth.onAuthStateChange((event, session) => {
        if (!alive) return;
        if (event === 'PASSWORD_RECOVERY') { stateRef.current = 'recovery'; setState('recovery'); return; }
        apply(!!session && !session.user.is_anonymous);
      });
      unsubscribe = () => subscription.unsubscribe();
      const { data: { session } } = await sb.auth.getSession();
      if (alive && stateRef.current === 'checking') apply(!!session && !session.user.is_anonymous);
    });
    return () => { alive = false; window.clearTimeout(timer); unsubscribe?.(); };
  }, []);

  const pickLang = (l: Lang) => { setLang(l); saveLang(l); document.documentElement.lang = l; };

  const signInWithProvider = async (provider: 'google' | 'apple') => {
    setBusy(true);
    setFailed(false);
    rememberPage();
    try {
      if (provider === 'apple') await signInWithApple();
      else await signInWithGoogle(); // the browser now leaves for Google
    } catch {
      setFailed(true);
      setBusy(false);
    }
  };
  const signIn = () => signInWithProvider('google');
  const signInApple = () => signInWithProvider('apple');

  const submitEmail = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setEmailError(''); setEmailMessage('');
    if (!captchaToken) { setEmailError(lang === 'uz' ? 'Avval CAPTCHA tekshiruvini bajaring.' : lang === 'ru' ? 'Сначала пройдите проверку CAPTCHA.' : 'Please complete the CAPTCHA first.'); return; }
    const token = captchaToken;
    setBusy(true);
    try {
      if (emailMode === 'reset') {
        await resetPasswordForEmail(email, token);
        setEmailMessage(lang === 'uz' ? 'Parolni tiklash havolasi emailingizga yuborildi.' : lang === 'ru' ? 'Ссылка для сброса пароля отправлена на почту.' : 'Password reset link sent to your email.');
      } else if (emailMode === 'signup') {
        const hasSession = await signUpWithEmail(email, password, token);
        if (hasSession) { stateRef.current = 'in'; setState('in'); }
        else setEmailMessage(lang === 'uz' ? 'Tasdiqlash havolasi emailingizga yuborildi.' : lang === 'ru' ? 'Ссылка подтверждения отправлена на вашу почту.' : 'A confirmation link has been sent to your email.');
      } else {
        await signInWithEmail(email, password, token);
        stateRef.current = 'in'; setState('in');
      }
    } catch (error) {
      setEmailError(error instanceof Error ? error.message : t.gateError);
    } finally { setBusy(false); setCaptchaToken(''); setCaptchaResetSignal(value => value + 1); }
  };

  const submitNewPassword = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault(); setBusy(true); setEmailError(''); setEmailMessage('');
    try {
      await updateAccountPassword(recoveryPassword);
      stateRef.current = 'in'; setState('in');
    } catch (error) {
      setEmailError(error instanceof Error ? error.message : t.gateError);
    } finally { setBusy(false); }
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
            <button type="button" onClick={signInApple} disabled={!supabaseConfigured || busy}
              className="mt-3 inline-flex min-h-12 w-full items-center justify-center gap-3 rounded-2xl bg-black px-4 text-sm font-semibold text-white shadow-md ring-1 ring-black/10 transition active:scale-[0.98] disabled:opacity-60">
              <AppleMark />{busy ? t.loginBusy : t.loginApple}
            </button>
            <div className="my-5 flex items-center gap-3 text-xs text-zinc-500"><span className="h-px flex-1 bg-current/20" />{lang === 'uz' ? 'YOKI EMAIL ORQALI' : lang === 'ru' ? 'ИЛИ ПО EMAIL' : 'OR WITH EMAIL'}<span className="h-px flex-1 bg-current/20" /></div>
            <form onSubmit={submitEmail} className="space-y-3 text-left">
              <label className="block text-xs font-medium">{lang === 'uz' ? 'Email manzil' : lang === 'ru' ? 'Email' : 'Email address'}
                <input type="email" autoComplete="email" required value={email} onChange={e => setEmail(e.target.value)}
                  className="mt-1 min-h-11 w-full rounded-xl border border-zinc-300 bg-white/80 px-3 text-sm text-zinc-900 outline-none focus:ring-2 focus:ring-accent-500 dark:border-zinc-700 dark:bg-zinc-900 dark:text-white" placeholder="name@example.com" />
              </label>
              <label className="block text-xs font-medium">{lang === 'uz' ? 'Parol' : lang === 'ru' ? 'Пароль' : 'Password'}
                <input type="password" autoComplete={emailMode === 'signup' ? 'new-password' : 'current-password'} minLength={8} required={emailMode !== 'reset'} disabled={emailMode === 'reset'} value={password} onChange={e => setPassword(e.target.value)}
                  className="mt-1 min-h-11 w-full rounded-xl border border-zinc-300 bg-white/80 px-3 text-sm text-zinc-900 outline-none focus:ring-2 focus:ring-accent-500 disabled:opacity-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-white" placeholder={lang === 'uz' ? 'Kamida 8 belgi' : lang === 'ru' ? 'Минимум 8 символов' : 'At least 8 characters'} />
              </label>
                            <TurnstileChallenge onToken={setCaptchaToken} resetSignal={captchaResetSignal} />
              <button type="submit" disabled={!supabaseConfigured || busy || !captchaToken}
                className="inline-flex min-h-11 w-full items-center justify-center rounded-xl bg-accent-600 px-4 text-sm font-semibold text-white transition disabled:opacity-60">
                {busy ? t.loginBusy : emailMode === 'reset' ? (lang === 'uz' ? 'Tiklash havolasini yuborish' : lang === 'ru' ? 'Отправить ссылку' : 'Send reset link') : emailMode === 'login' ? (lang === 'uz' ? 'Email bilan kirish' : lang === 'ru' ? 'Войти по email' : 'Sign in with email') : (lang === 'uz' ? 'Hisob yaratish' : lang === 'ru' ? 'Создать аккаунт' : 'Create account')}
              </button>
            </form>
            {emailMode === 'login' && <button type="button" onClick={() => { setEmailMode('reset'); setEmailError(''); setEmailMessage(''); }}
              className="mt-3 block w-full text-xs font-medium text-accent-600 underline underline-offset-4">
              {lang === 'uz' ? 'Parolni unutdingizmi?' : lang === 'ru' ? 'Забыли пароль?' : 'Forgot password?'}
            </button>}
            <button type="button" onClick={() => { setEmailMode(emailMode === 'signup' ? 'login' : 'signup'); setEmailError(''); setEmailMessage(''); }}
              className="mt-3 text-xs font-medium text-accent-600 underline underline-offset-4">
              {emailMode === 'signup' ? (lang === 'uz' ? 'Hisobingiz bormi? Kiring' : lang === 'ru' ? 'Уже есть аккаунт? Войти' : 'Already have an account? Sign in') : (lang === 'uz' ? 'Hisobingiz yo‘qmi? Ro‘yxatdan o‘ting' : lang === 'ru' ? 'Нет аккаунта? Зарегистрируйтесь' : 'New here? Create an account')}
            </button>
            {emailMode === 'reset' && <button type="button" onClick={() => { setEmailMode('login'); setEmailError(''); setEmailMessage(''); }}
              className="mt-2 block w-full text-xs text-zinc-500 underline">{lang === 'uz' ? 'Kirishga qaytish' : lang === 'ru' ? 'Назад ко входу' : 'Back to sign in'}</button>}
            {emailMessage && emailMode === 'signup' && <button type="button" onClick={async () => {
              setBusy(true); setEmailError('');
              if (!captchaToken) { setEmailError(lang === 'uz' ? 'Avval CAPTCHA tekshiruvini bajaring.' : lang === 'ru' ? 'Сначала пройдите проверку CAPTCHA.' : 'Please complete the CAPTCHA first.'); return; }
              const token = captchaToken;
              try { await resendSignupConfirmation(email, token); setEmailMessage(lang === 'uz' ? 'Tasdiqlash xati qayta yuborildi.' : lang === 'ru' ? 'Письмо подтверждения отправлено повторно.' : 'Confirmation email resent.'); }
              catch (error) { setEmailError(error instanceof Error ? error.message : t.gateError); }
              finally { setBusy(false); setCaptchaToken(''); setCaptchaResetSignal(value => value + 1); }
            }} disabled={busy || !email.trim() || !captchaToken} className="mt-2 block w-full text-xs text-accent-600 underline">{lang === 'uz' ? 'Tasdiqlash xatini qayta yuborish' : lang === 'ru' ? 'Отправить письмо повторно' : 'Resend confirmation email'}</button>}
            {(emailError || failed) && <p role="alert" className="mt-3 break-words text-xs text-red-600 dark:text-red-400">{emailError || (!supabaseConfigured ? t.loginUnavailable : t.gateError)}</p>}
            {emailMessage && <p role="status" className="mt-3 text-xs text-emerald-700 dark:text-emerald-400">{emailMessage}</p>}
            <p className="mt-4 text-xs text-zinc-600 dark:text-zinc-400">{t.gateNote}</p>
          </>
        )}
        {state === 'recovery' && (
          <form onSubmit={submitNewPassword} className="mt-5 space-y-3 text-left">
            <label className="block text-xs font-medium">{lang === 'uz' ? 'Yangi parol' : lang === 'ru' ? 'Новый пароль' : 'New password'}
              <input type="password" autoComplete="new-password" minLength={8} required value={recoveryPassword} onChange={e => setRecoveryPassword(e.target.value)}
                className="mt-1 min-h-11 w-full rounded-xl border border-zinc-300 bg-white/80 px-3 text-sm text-zinc-900 outline-none focus:ring-2 focus:ring-accent-500 dark:border-zinc-700 dark:bg-zinc-900 dark:text-white" placeholder={lang === 'uz' ? 'Kamida 8 belgi' : lang === 'ru' ? 'Минимум 8 символов' : 'At least 8 characters'} />
            </label>
            <button type="submit" disabled={busy || !supabaseConfigured} className="min-h-11 w-full rounded-xl bg-accent-600 px-4 text-sm font-semibold text-white disabled:opacity-60">
              {busy ? t.loginBusy : lang === 'uz' ? 'Yangi parolni saqlash' : lang === 'ru' ? 'Сохранить пароль' : 'Save new password'}
            </button>
            {emailError && <p role="alert" className="break-words text-xs text-red-600">{emailError}</p>}
          </form>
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
