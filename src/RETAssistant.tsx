import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Bot, Send, X, ExternalLink, ThumbsUp, ThumbsDown, Sparkles, GitCompareArrows, Gift, RefreshCw, GraduationCap } from 'lucide-react';
import { currentUserId, getSupabase, getSupabaseIdle } from './supabase';
import type { Category, Lang, Tool } from './data';
import { findRETMatches, isRETCategory } from './retEngine';

interface Props {
  tools: Tool[];
  lang: Lang;
  description: (tool: Tool) => string;
  onOpenTool: (name: string) => void;
  onCompareTools: (names: string[]) => void;
  hasCompareSelection?: boolean;
}

type Message = {
  id: string;
  role: 'ret' | 'user';
  text: string;
  matches?: string[];
  feedback?: 'up' | 'down';
  sources?: { title: string; url: string }[];
  image?: string;
};
type Preferences = { likedCategories: Category[]; avoidedCategories: Category[]; likedTools: string[]; dislikedTools: string[] };
type SavedState = { messages: Message[]; preferences: Preferences; updatedAt: number };
type RETMode = 'chat' | 'research' | 'prompt' | 'code' | 'workflow' | 'image';
type RETResponse = { answer?: string; citations?: { title: string; url: string }[]; imageData?: string; error?: string };
const emptyPreferences: Preferences = { likedCategories: [], avoidedCategories: [], likedTools: [], dislikedTools: [] };
const STORAGE_PREFIX = 'fitai-ret-v2:';
const MAX_MESSAGES = 40;

const copy = {
  uz: {
    title: 'RET', online: 'AI yordamchi', connecting: 'Hisobingiz tekshirilmoqda…', welcome: 'Salom! Bugun qanday AI vositasini xohlaysiz?',
    placeholder: 'Maqsadingizni yozing…', send: 'Yuborish', empty: 'Masalan: video montaj, rasm yaratish yoki dasturlash.',
    found: 'Sizga mos kelishi mumkin bo‘lgan vositalar:', none: 'Hozircha mos vosita topilmadi. Boshqacha ta’riflab ko‘ring.',
    open: 'Ko‘rish', close: 'Chatni yopish', quick: 'Tezkor buyruqlar',
    actions: [
      { id: 'best', label: 'Menga mos AI top', prompt: 'Menga vazifamga mos eng yaxshi AI vositalarini topib ber.' },
      { id: 'free', label: 'Bepul AI top', prompt: 'Faqat bepul AI vositalarini tavsiya qil.' },
      { id: 'compare', label: 'AI vositalarini solishtir', prompt: 'AI vositalarini solishtirishga yordam ber.' },
      { id: 'alternative', label: 'Muqobil AI top', prompt: 'Mashhur AI vositalariga bepul yoki arzon muqobil top.' },
      { id: 'study', label: 'O‘qish uchun AI', prompt: 'O‘qish, uy vazifasi va tushuntirish uchun AI top.' },
      { id: 'research', label: 'Internetdan izla', prompt: 'Internetdan izlab, ishonchli manbalar bilan javob ber.' },
      { id: 'prompt', label: 'Kuchli prompt yarat', prompt: 'Mening vazifam uchun professional, tayyor prompt yarat.' },
      { id: 'image', label: 'Rasm yarat', prompt: 'Quyidagi tavsif asosida rasm yarat.' },
      { id: 'code', label: 'Kod yozish', prompt: 'Dasturlash vazifamni tahlil qil va ishlaydigan kod yoz.' },
      { id: 'workflow', label: 'AI workflow tuz', prompt: 'Vazifamni bajarish uchun bir nechta AI vositasidan iborat bosqichma-bosqich workflow tuz.' },
    ],
    helpful: 'Foydali', notHelpful: 'Foydali emas', thanks: 'Rahmat! Keyingi tavsiyalarimni fikringizga moslayman.', askTask: 'Qaysi ishni bajarmoqchisiz? Masalan, matn yozish, rasm yaratish yoki video montaj.',
    askAlternative: 'Qaysi AI vositasi yoki qaysi vazifa uchun muqobil izlayapsiz?',
    feedbackSaved: 'Fikringiz saqlandi.', preferenceHint: 'RET sizning tanlovlaringizni shu qurilmada, hisobingiz bo‘yicha saqlaydi.',
    compareHint: 'Solishtirish uchun 2–4 ta AI tanlab, yuqoridagi Solishtirish tugmasidan foydalaning.',
    freeHint: 'Bepul yoki bepul rejasi mavjud vositalarni ajratdim.',
    alternativeHint: 'O‘xshash vazifani bajaradigan muqobil vositalarni topdim.',
    clear: 'Suhbatni tozalash', history: 'Suhbat tarixi', signedOut: 'Shaxsiy tavsiyalar saqlanishi uchun hisobga kiring.',
    why: 'Nega tavsiya qilindi', free: 'Bepul', freemium: 'Bepul + pullik', paid: 'Pullik',
    compareAsk: 'Qaysi 2–4 ta AI vositasini solishtiray? Ularning nomlarini yozing.', compareNeedMore: 'Bitta vositani topdim. Yana kamida bittasining nomini yozing.', compareOpened: 'Tanlangan vositalar solishtirish oynasida ochildi.',
    aiUnavailable: 'AI xizmati vaqtincha javob bermayapti. Birozdan so‘ng qayta urinib ko‘ring.',
    authRequired: 'Sessiya yaroqsiz yoki muddati tugagan. Hisobingizga qayta kiring.',
    accountRequired: 'Bu funksiya uchun haqiqiy hisobga kirishingiz kerak.',
    requestTooLarge: 'Xabaringiz juda katta. Uni qisqartirib, qayta yuboring.',
    backendNotReady: 'AI backend hali to‘liq sozlanmagan. Server konfiguratsiyasini tekshirish kerak.',
    syncInfo: 'Suhbat va afzalliklaringiz hisobingiz bilan sinxronlanadi.', thinking: 'RET javob tayyorlamoqda…', sources: 'Manbalar', imageAlt: 'RET yaratgan rasm', dailyLimit: 'Bugungi AI so‘rovlar limitingiz tugadi. Ertaga yana urinib ko‘ring.',
  },
  ru: {
    title: 'RET', online: 'ИИ-помощник', connecting: 'Проверяем ваш аккаунт…', welcome: 'Здравствуйте! Какой ИИ-инструмент вам нужен сегодня?',
    placeholder: 'Опишите вашу задачу…', send: 'Отправить', empty: 'Например: монтаж видео, создание изображений или программирование.',
    found: 'Вот инструменты, которые могут вам подойти:', none: 'Пока не удалось найти подходящий инструмент. Попробуйте описать задачу иначе.',
    open: 'Открыть', close: 'Закрыть чат', quick: 'Быстрые команды',
    actions: [
      { id: 'best', label: 'Подобрать ИИ для меня', prompt: 'Подбери лучшие ИИ-инструменты для моей задачи.' },
      { id: 'free', label: 'Найти бесплатный ИИ', prompt: 'Посоветуй только бесплатные ИИ-инструменты.' },
      { id: 'compare', label: 'Сравнить ИИ-инструменты', prompt: 'Помоги сравнить ИИ-инструменты.' },
      { id: 'alternative', label: 'Найти альтернативу', prompt: 'Найди бесплатную или недорогую альтернативу популярным ИИ-инструментам.' },
      { id: 'study', label: 'ИИ для учёбы', prompt: 'Найди ИИ для учёбы, домашних заданий и объяснений.' },
      { id: 'research', label: 'Поиск в интернете', prompt: 'Найди актуальную информацию в интернете и приведи источники.' },
      { id: 'prompt', label: 'Создать промпт', prompt: 'Создай профессиональный готовый промпт для моей задачи.' },
      { id: 'image', label: 'Создать изображение', prompt: 'Создай изображение по моему описанию.' },
      { id: 'code', label: 'Написать код', prompt: 'Проанализируй задачу программирования и напиши рабочий код.' },
      { id: 'workflow', label: 'AI Workflow', prompt: 'Создай пошаговый workflow из нескольких ИИ-инструментов для моей задачи.' },
    ],
    helpful: 'Полезно', notHelpful: 'Не полезно', thanks: 'Спасибо! Учту ваш отзыв в следующих рекомендациях.', askTask: 'Какую задачу вы хотите выполнить? Например, написать текст, создать изображение или смонтировать видео.',
    askAlternative: 'Для какого ИИ-инструмента или задачи вы ищете альтернативу?',
    feedbackSaved: 'Ваш отзыв сохранён.', preferenceHint: 'RET хранит ваши предпочтения на этом устройстве отдельно для вашего аккаунта.',
    compareHint: 'Выберите 2–4 ИИ-инструмента и нажмите кнопку «Сравнить» на странице.',
    freeHint: 'Я отобрал инструменты с бесплатным тарифом.',
    alternativeHint: 'Я нашёл инструменты-альтернативы для похожих задач.',
    clear: 'Очистить чат', history: 'История чата', signedOut: 'Войдите, чтобы сохранять персональные рекомендации.',
    why: 'Почему рекомендовано', free: 'Бесплатно', freemium: 'Бесплатно + платно', paid: 'Платно',
    compareAsk: 'Какие 2–4 ИИ-инструмента сравнить? Напишите их названия.', compareNeedMore: 'Я нашёл один инструмент. Укажите хотя бы ещё один.', compareOpened: 'Выбранные инструменты открыты в окне сравнения.',
    aiUnavailable: 'Сервис ИИ временно не отвечает. Попробуйте ещё раз немного позже.',
    authRequired: 'Сеанс недействителен или истёк. Войдите в аккаунт снова.',
    accountRequired: 'Для этой функции необходимо войти в обычный аккаунт.',
    requestTooLarge: 'Сообщение слишком большое. Сократите его и отправьте снова.',
    backendNotReady: 'Бэкенд ИИ ещё не настроен полностью. Нужно проверить конфигурацию сервера.',
    syncInfo: 'История чата и предпочтения синхронизируются с вашим аккаунтом.', thinking: 'RET готовит ответ…', sources: 'Источники', imageAlt: 'Изображение, созданное RET', dailyLimit: 'Дневной лимит ИИ-запросов исчерпан. Попробуйте завтра.',
  },
  en: {
    title: 'RET', online: 'AI assistant', connecting: 'Checking your account…', welcome: 'Hi! What AI tool are you looking for today?',
    placeholder: 'Describe what you want to do…', send: 'Send', empty: 'For example: video editing, image generation, or coding.',
    found: 'These tools may fit your needs:', none: 'I could not find a close match yet. Try describing your task another way.',
    open: 'View', close: 'Close chat', quick: 'Quick actions',
    actions: [
      { id: 'best', label: 'Find the right AI for me', prompt: 'Find the best AI tools for my task.' },
      { id: 'free', label: 'Find free AI tools', prompt: 'Recommend only free AI tools.' },
      { id: 'compare', label: 'Compare AI tools', prompt: 'Help me compare AI tools.' },
      { id: 'alternative', label: 'Find alternatives', prompt: 'Find free or cheaper alternatives to popular AI tools.' },
      { id: 'study', label: 'AI for studying', prompt: 'Find AI tools for studying, homework and explanations.' },
      { id: 'research', label: 'Search the web', prompt: 'Research this topic on the web and cite reliable sources.' },
      { id: 'prompt', label: 'Build a prompt', prompt: 'Create a professional, ready-to-use prompt for my task.' },
      { id: 'image', label: 'Generate image', prompt: 'Generate an image based on my description.' },
      { id: 'code', label: 'Write code', prompt: 'Analyze my programming task and write working code.' },
      { id: 'workflow', label: 'Build AI workflow', prompt: 'Create a step-by-step workflow using multiple AI tools for my task.' },
    ],
    helpful: 'Helpful', notHelpful: 'Not helpful', thanks: 'Thanks! I will use your feedback to improve future recommendations.', askTask: 'What do you want to do? For example, write text, create an image, or edit a video.',
    askAlternative: 'Which AI tool or task do you want an alternative for?',
    feedbackSaved: 'Your feedback has been saved.', preferenceHint: 'RET stores your preferences on this device, separately for your account.',
    compareHint: 'Select 2–4 AI tools and use the Compare button on the page.',
    freeHint: 'I filtered for tools that offer a free plan.',
    alternativeHint: 'I found alternative tools for similar tasks.',
    clear: 'Clear conversation', history: 'Chat history', signedOut: 'Sign in to save personalized recommendations.',
    why: 'Why recommended', free: 'Free', freemium: 'Free + paid', paid: 'Paid',
    compareAsk: 'Which 2–4 AI tools should I compare? Enter their names.', compareNeedMore: 'I found one tool. Enter at least one more.', compareOpened: 'Your selected tools are open in the comparison dialog.',
    aiUnavailable: 'The AI service is temporarily unavailable. Please try again shortly.',
    authRequired: 'Your session is invalid or has expired. Please sign in again.',
    accountRequired: 'You must sign in with a regular account to use this feature.',
    requestTooLarge: 'Your message is too large. Shorten it and try again.',
    backendNotReady: 'The AI backend is not fully configured. Server configuration needs to be checked.',
    syncInfo: 'Your chat and preferences sync with your account.', thinking: 'RET is preparing a reply…', sources: 'Sources', imageAlt: 'Image generated by RET', dailyLimit: 'Your daily AI request limit has been reached. Please try again tomorrow.',
  },
} satisfies Record<Lang, {
  title: string; online: string; connecting: string; welcome: string; placeholder: string; send: string; empty: string;
  found: string; none: string; open: string; close: string; quick: string;
  actions: { id: string; label: string; prompt: string }[]; helpful: string; notHelpful: string;
  thanks: string; feedbackSaved: string; preferenceHint: string; compareHint: string;
  freeHint: string; alternativeHint: string; clear: string; history: string; signedOut: string;
  why: string; free: string; freemium: string; paid: string; askTask: string; askAlternative: string;
  compareAsk: string; compareNeedMore: string; compareOpened: string; aiUnavailable: string;
  authRequired: string; accountRequired: string; requestTooLarge: string; backendNotReady: string; syncInfo: string;
  thinking: string; sources: string; imageAlt: string; dailyLimit: string;
}>;

function sanitizeSaved(value: unknown): SavedState {
  const parsed = value && typeof value === 'object' ? value as Partial<SavedState> : {};
  const validMessages = Array.isArray(parsed.messages) ? parsed.messages.filter((m): m is Message =>
    !!m && typeof m.id === 'string' && (m.role === 'ret' || m.role === 'user') &&
    typeof m.text === 'string' && m.text.length <= 4000 &&
    (!m.matches || (Array.isArray(m.matches) && m.matches.every((name) => typeof name === 'string')))
  ).slice(-MAX_MESSAGES) : [];
  const messages = validMessages.map((message) => ({
    ...message,
    image: undefined,
    sources: Array.isArray(message.sources)
      ? message.sources.filter((source) => !!source && typeof source.title === 'string' && typeof source.url === 'string' && source.url.startsWith('https://')).slice(0, 8)
      : undefined,
  }));
  const rawPreferences = parsed.preferences && typeof parsed.preferences === 'object' ? parsed.preferences : emptyPreferences;
  const clean = (v: unknown) => Array.isArray(v) ? [...new Set(v.filter((x): x is string => typeof x === 'string').slice(0, 30))] : [];
  const cleanCategories = (v: unknown): Category[] => Array.isArray(v) ? [...new Set(v.filter((x): x is Category => isRETCategory(x)))] : [];
  return {
    messages,
    preferences: {
      likedCategories: cleanCategories(rawPreferences.likedCategories),
      avoidedCategories: cleanCategories(rawPreferences.avoidedCategories),
      likedTools: clean(rawPreferences.likedTools),
      dislikedTools: clean(rawPreferences.dislikedTools),
    },
    updatedAt: typeof parsed.updatedAt === 'number' && Number.isFinite(parsed.updatedAt) ? parsed.updatedAt : 0,
  };
}

function readSaved(uid: string): SavedState {
  try {
    const raw = localStorage.getItem(STORAGE_PREFIX + uid);
    return raw ? sanitizeSaved(JSON.parse(raw)) : { messages: [], preferences: emptyPreferences, updatedAt: 0 };
  } catch {
    return { messages: [], preferences: emptyPreferences, updatedAt: 0 };
  }
}

function saveState(uid: string, state: SavedState) {
  try { localStorage.setItem(STORAGE_PREFIX + uid, JSON.stringify(state)); } catch { /* storage unavailable */ }
}

function mentionTools(value: string, tools: Tool[]): string[] {
  const query = value.toLocaleLowerCase();
  return tools
    .filter((tool) => query.includes(tool.name.toLocaleLowerCase()))
    .sort((a, b) => b.name.length - a.name.length)
    .map((tool) => tool.name);
}

const actionMode: Record<string, RETMode> = {
  research: 'research', prompt: 'prompt', image: 'image', code: 'code', workflow: 'workflow',
};

function inferMode(value: string): RETMode {
  const query = value.toLocaleLowerCase();
  const has = (terms: string[]) => terms.some((term) => query.includes(term));
  if (has(["search the web", "web search", "internetdan", "internetda izla", "qidirib top", "поиск в интернете", "найди в интернете", "исследуй"])) return "research";
  if (has(["generate an image", "create an image", "draw", "rasm yarat", "rasm chiz", "tasvir yarat", "создай изображение", "нарисуй"])) return "image";
  if (has(["write code", "debug", "programming", "kod yoz", "dasturlash", "xatoni tuzat", "напиши код", "программирование", "исправь код"])) return "code";
  if (has(["prompt generator", "create a prompt", "make a prompt", "prompt yarat", "prompt tuz", "промпт", "промт"])) return "prompt";
  if (has(["workflow", "multi ai", "bir nechta ai", "bosqichma bosqich", "рабочий процесс", "несколько ии"])) return "workflow";
  return "chat";
}

const actionIcons: Record<string, typeof Sparkles> = {
  best: Sparkles, free: Gift, compare: GitCompareArrows, alternative: RefreshCw, study: GraduationCap,
  research: Sparkles, prompt: Sparkles, image: Sparkles, code: Sparkles, workflow: GitCompareArrows,
};

export function RETAssistant({ tools, lang, description, onOpenTool, onCompareTools, hasCompareSelection = false }: Props) {
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState('');
  const [uid, setUid] = useState<string | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [messages, setMessages] = useState<Message[]>([]);
  const [preferences, setPreferences] = useState<Preferences>(emptyPreferences);
  const [hydratedUid, setHydratedUid] = useState<string | null>(null);
  const [syncReadyUid, setSyncReadyUid] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [comparePending, setComparePending] = useState(false);
  const [compareCandidates, setCompareCandidates] = useState<string[]>([]);
  const messageListRef = useRef<HTMLDivElement>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const uidRef = useRef<string | null>(null);
  const authGenerationRef = useRef(0);
  const applyUid = (nextUid: string | null) => {
    if (uidRef.current !== nextUid) {
      uidRef.current = nextUid;
      authGenerationRef.current += 1;
    }
    setUid(nextUid);
  };
  const t = copy[lang];
  const canInteract = authReady && !!uid && hydratedUid === uid;

  useEffect(() => {
    let alive = true;
    let unsubscribe: (() => void) | undefined;
    getSupabaseIdle().then(async (sb) => {
      if (!alive) return;
      if (!sb) {
        setAuthReady(true);
        return;
      }
      let authEventSeen = false;
      const { data: { subscription } } = sb.auth.onAuthStateChange((_event, session) => {
        if (!alive) return;
        authEventSeen = true;
        const user = session?.user;
        applyUid(user && !user.is_anonymous ? user.id : null);
      });
      unsubscribe = () => subscription.unsubscribe();
      const userId = await currentUserId();
      if (alive) {
        if (!authEventSeen) applyUid(userId);
        setAuthReady(true);
      }
    }).catch(() => {
      if (alive) setAuthReady(true);
    });
    return () => { alive = false; unsubscribe?.(); };
  }, []);

  useEffect(() => {
    let active = true;
    setSending(false);
    setInput('');
    setComparePending(false);
    setCompareCandidates([]);
    setSyncReadyUid(null);
    if (!uid) {
      setMessages([]);
      setPreferences(emptyPreferences);
      setHydratedUid(null);
      return;
    }

    const hydrate = async () => {
      const local = readSaved(uid);
      let selected = local;
      let remoteReadSucceeded = false;
      try {
        const sb = await getSupabase();
        if (sb) {
          const { data, error } = await sb.from('ret_memory')
            .select('messages, preferences, updated_at')
            .eq('user_id', uid)
            .maybeSingle();
          if (!error) {
            remoteReadSucceeded = true;
            if (data) {
              const remote = sanitizeSaved({
                messages: data.messages,
                preferences: data.preferences,
                updatedAt: Date.parse(data.updated_at ?? '') || 0,
              });
              selected = local.updatedAt > remote.updatedAt ? local : remote;
            }
          }
        }
      } catch {
        // Keep local data available, but do not overwrite server data until a read succeeds.
      }
      if (!active) return;
      setMessages(selected.messages);
      setPreferences(selected.preferences);
      setHydratedUid(uid);
      setSyncReadyUid(remoteReadSucceeded ? uid : null);
    };

    void hydrate();
    return () => { active = false; };
  }, [uid]);

  useEffect(() => {
    if (!uid || hydratedUid !== uid) return;
    const persistableMessages = messages.slice(-MAX_MESSAGES).map((message) => {
      const persistable = { ...message };
      delete persistable.image;
      return persistable;
    });
    const state: SavedState = { messages: persistableMessages, preferences, updatedAt: Date.now() };
    saveState(uid, state);
    if (syncReadyUid !== uid) return;

    const timeout = window.setTimeout(() => {
      void (async () => {
        try {
          const sb = await getSupabase();
          if (!sb) return;
          await sb.from('ret_memory').upsert({
            user_id: uid,
            messages: persistableMessages,
            preferences,
            updated_at: new Date(state.updatedAt).toISOString(),
          }, { onConflict: 'user_id' });
        } catch {
          // Local storage remains the fallback; the next change retries account sync.
        }
      })();
    }, 700);
    return () => window.clearTimeout(timeout);
  }, [uid, hydratedUid, syncReadyUid, messages, preferences]);

  useEffect(() => {
    if (!open) return;
    const previousBodyOverflow = document.body.style.overflow;
    const previousRootOverflow = document.documentElement.style.overflow;
    const previousBodyOverscroll = document.body.style.overscrollBehavior;
    document.body.style.overflow = 'hidden';
    document.documentElement.style.overflow = 'hidden';
    document.body.style.overscrollBehavior = 'none';
    return () => {
      document.body.style.overflow = previousBodyOverflow;
      document.documentElement.style.overflow = previousRootOverflow;
      document.body.style.overscrollBehavior = previousBodyOverscroll;
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const frame = window.requestAnimationFrame(() => {
      const list = messageListRef.current;
      if (list) list.scrollTo({ top: list.scrollHeight, behavior: 'auto' });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [open, messages, sending]);

  const addMessage = useCallback((message: Message) => {
    setMessages((current) => [...current, message].slice(-MAX_MESSAGES));
  }, []);

  const reply = async (value: string, actionId?: string) => {
    if (!canInteract || !uid || sending) return;
    const requestUid = uid;
    const requestGeneration = authGenerationRef.current;
    const isCurrentRequest = () =>
      uidRef.current === requestUid && authGenerationRef.current === requestGeneration;

    const userMessage: Message = {
      id: `u-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      role: 'user',
      text: value,
    };
    addMessage(userMessage);
    setInput('');

    const comparisonIntent = actionId === 'compare' || comparePending ||
      /\b(compare|comparison|solishtir|solishtirish|taqqosla|сравни|сравнить|сравнение)\b/i.test(value);
    if (comparisonIntent) {
      const mentioned = mentionTools(value, tools);
      const combined = [...new Set([...compareCandidates, ...mentioned])].slice(0, 4);
      setCompareCandidates(combined);
      setComparePending(true);
      if (combined.length >= 2) {
        onCompareTools(combined);
        setCompareCandidates([]);
        setComparePending(false);
        addMessage({ id: `r-${Date.now()}`, role: 'ret', text: t.compareOpened });
      } else {
        addMessage({
          id: `r-${Date.now()}`,
          role: 'ret',
          text: combined.length === 1 ? `${combined[0]}. ${t.compareNeedMore}` : t.compareAsk,
        });
      }
      return;
    }

    setSending(true);
    const mode: RETMode = actionMode[actionId ?? ''] ?? inferMode(value);
    try {
      const sb = await getSupabase();
      if (!sb) throw new Error('RET backend is unavailable.');
      if (!isCurrentRequest()) return;
      const catalog = tools.slice(0, 120).map((tool) => ({
        name: tool.name,
        category: tool.category,
        pricing: tool.pricing,
        description: description(tool).slice(0, 180),
        url: tool.url,
        priceUSD: tool.priceUSD ?? null,
      }));
      const history = [
        ...messages.slice(-13).map((message) => ({
          role: message.role === 'ret' ? 'assistant' : 'user',
          content: message.text.slice(0, 1800),
        })),
        { role: 'user', content: value },
      ];
      if (!isCurrentRequest()) return;
      const { data, error } = await sb.functions.invoke('ret-assistant', {
        body: { mode, messages: history, catalog },
      });
      if (!isCurrentRequest()) return;
      if (error) throw error;
      const result = data as RETResponse | null;
      if (!result || result.error) throw new Error(result?.error || 'RET returned an empty response.');
      addMessage({
        id: `r-${Date.now()}`,
        role: 'ret',
        text: result.answer || (result.imageData ? t.imageAlt : t.none),
        sources: result.citations,
        image: result.imageData,
      });
    } catch (error) {
      if (!isCurrentRequest()) return;
      const status = typeof error === 'object' && error !== null && 'context' in error && error.context instanceof Response
        ? error.context.status
        : undefined;
      const notice = status === 429 ? t.dailyLimit
        : status === 401 ? t.authRequired
        : status === 403 ? t.accountRequired
        : status === 413 ? t.requestTooLarge
        : status === 503 ? t.backendNotReady
        : t.aiUnavailable;
      const local = findRETMatches({ query: value, actionId, tools, description, preferences });
      const response = local.needsAlternativeTarget ? t.askAlternative
        : local.needsTask ? t.askTask
        : matchesResponse(local.matches, t, local.freeOnly, local.alternative);
      addMessage({
        id: `r-${Date.now()}`,
        role: 'ret',
        text: local.matches.length ? `${response}\n\n${notice}` : notice,
        matches: local.matches.map((tool) => tool.name),
      });
      console.warn('RET AI request failed:', error);
    } finally {
      if (isCurrentRequest()) setSending(false);
    }
  };

  const send = () => {
    if (!authReady || !uid || sending) return;
    const value = input.trim();
    if (value) void reply(value);
  };

  const vote = (message: Message, value: 'up' | 'down') => {
    if (!message.matches?.length || message.feedback) return;
    const selected = message.matches.map((name) => tools.find((tool) => tool.name === name)).filter((tool): tool is Tool => !!tool);
    const categories = [...new Set(selected.map((tool) => tool.category))];
    setPreferences((current) => {
      const next = { ...current };
      if (value === 'up') {
        next.likedCategories = [...new Set([...current.likedCategories.filter((item) => !categories.includes(item)), ...categories])].slice(-30);
        next.avoidedCategories = current.avoidedCategories.filter((item) => !categories.includes(item));
        next.likedTools = [...new Set([...current.likedTools.filter((item) => !message.matches!.includes(item)), ...message.matches!])].slice(-30);
        next.dislikedTools = current.dislikedTools.filter((item) => !message.matches!.includes(item));
      } else {
        next.avoidedCategories = [...new Set([...current.avoidedCategories.filter((item) => !categories.includes(item)), ...categories])].slice(-30);
        next.likedCategories = current.likedCategories.filter((item) => !categories.includes(item));
        next.dislikedTools = [...new Set([...current.dislikedTools.filter((item) => !message.matches!.includes(item)), ...message.matches!])].slice(-30);
        next.likedTools = current.likedTools.filter((item) => !message.matches!.includes(item));
      }
      return next;
    });
    setMessages((current) => current.map((item) => item.id === message.id ? { ...item, feedback: value } : item));
    addMessage({ id: `f-${Date.now()}`, role: 'ret', text: t.feedbackSaved });
  };

  const clear = () => {
    setMessages([]);
    setCompareCandidates([]);
    setComparePending(false);
    if (uid) saveState(uid, { messages: [], preferences, updatedAt: Date.now() });
  };

  const resolvedMessages = useMemo(() => {
    if (!uid || hydratedUid !== uid) return [];
    return messages.map((message) => ({
      ...message,
      matches: message.matches?.filter((name) => tools.some((tool) => tool.name === name)),
    }));
  }, [messages, tools, uid, hydratedUid]);

  return (
    <>
      {open && (
        <section className={`ret-chat-panel is-open glass glass-strong fixed right-3 z-[70] flex w-[min(23rem,calc(100vw-1.5rem))] flex-col overflow-hidden rounded-3xl shadow-2xl ${hasCompareSelection ? 'bottom-[calc(8.5rem+env(safe-area-inset-bottom))] max-h-[min(34rem,calc(100dvh-11rem))]' : 'bottom-[calc(5rem+env(safe-area-inset-bottom))] max-h-[min(38rem,calc(100dvh-6rem))]'}`}
          aria-label="RET assistant">
          <header className="flex items-center gap-3 border-b border-black/10 p-4 dark:border-white/10">
            <span className="ret-bot-avatar grid h-10 w-10 shrink-0 place-items-center rounded-full bg-violet-600 text-white" role="img" aria-label="RET waving robot">
              <svg className="ret-bot-svg" viewBox="0 0 48 48" width="40" height="40" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
                <path d="M24 7V11" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
                <circle cx="24" cy="5" r="2" fill="#C4B5FD" />
                <rect x="10" y="12" width="28" height="23" rx="8" fill="#F5F3FF" />
                <rect x="13" y="15" width="22" height="17" rx="5" fill="#DDD6FE" />
                <path d="M17 22.5C17 21.12 18.12 20 19.5 20C20.88 20 22 21.12 22 22.5" stroke="#6D28D9" strokeWidth="2.4" strokeLinecap="round" />
                <path d="M26 22.5C26 21.12 27.12 20 28.5 20C29.88 20 31 21.12 31 22.5" stroke="#6D28D9" strokeWidth="2.4" strokeLinecap="round" />
                <path d="M20 28H28" stroke="#8B5CF6" strokeWidth="2" strokeLinecap="round" />
                <path d="M16 35V38M32 35V38" stroke="#DDD6FE" strokeWidth="2.5" strokeLinecap="round" />
                <path d="M16 38H32" stroke="#DDD6FE" strokeWidth="2.5" strokeLinecap="round" />
                <g className="ret-bot-wave-arm">
                  <path d="M34 27L38 21" stroke="#F5F3FF" strokeWidth="4" strokeLinecap="round" />
                  <path d="M38 21L40 15" stroke="#F5F3FF" strokeWidth="4" strokeLinecap="round" />
                  <path d="M37.5 15.5L40 12.5M40 15L43 14M40.5 17L43.5 18" stroke="#F5F3FF" strokeWidth="2.5" strokeLinecap="round" />
                  <circle cx="34" cy="27" r="2.5" fill="#C4B5FD" />
                </g>
                <path d="M10 27L8 30" stroke="#DDD6FE" strokeWidth="3" strokeLinecap="round" />
              </svg>
            </span>
            <span className="min-w-0 flex-1"><b className="block">{t.title}</b><span className="text-xs text-emerald-600">{authReady ? t.online : t.connecting}</span></span>
            <button type="button" onClick={clear} aria-label={t.clear} title={t.clear} className="glass-press rounded-full p-2"><RefreshCw size={15} /></button>
            <button type="button" onClick={() => setOpen(false)} aria-label={t.close} className="glass-press rounded-full p-2"><X size={17} /></button>
          </header>
          <div ref={messageListRef} className="min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain touch-pan-y p-3" aria-live="polite" style={{ overscrollBehaviorY: "contain", WebkitOverflowScrolling: "touch" }}>
            <div className="ret-chat-greeting max-w-[90%] rounded-2xl rounded-tl-md bg-black/5 p-3 text-sm dark:bg-white/10">{t.welcome}</div>
            {resolvedMessages.map((message) => (
              <div key={message.id} className={message.role === 'user' ? 'ml-auto max-w-[90%]' : 'max-w-[97%]'}>
                <div className={`whitespace-pre-wrap break-words rounded-2xl p-3 text-sm ${message.role === 'user' ? 'bg-violet-600 text-white' : 'bg-black/5 dark:bg-white/10'}`}>{message.text}</div>
                {message.image && <img src={message.image} alt={t.imageAlt} loading="lazy" className="mt-2 max-h-80 w-full rounded-2xl object-contain" />}
                {message.sources && message.sources.length > 0 && <div className="mt-2 space-y-1 text-xs"><p className="font-semibold text-zinc-500">{t.sources}</p>{message.sources.map((source) => <a key={source.url} href={source.url} target="_blank" rel="noopener noreferrer" className="block break-all text-accent-600 underline dark:text-accent-300">{source.title || source.url}</a>)}</div>}
                {message.matches && message.matches.length > 0 && (
                  <div className="mt-2 space-y-2">
                    {message.matches.map((name) => {
                      const tool = tools.find((item) => item.name === name);
                      if (!tool) return null;
                      return (
                        <button key={tool.name} type="button" onClick={() => onOpenTool(tool.name)}
                          className="flex w-full items-center justify-between gap-2 rounded-xl border border-black/10 p-2 text-left text-sm dark:border-white/10">
                          <span className="min-w-0"><span className="block font-medium">{tool.name}</span><span className="text-xs text-zinc-500">{t[tool.pricing]}</span></span>
                          <span className="inline-flex shrink-0 items-center gap-1 text-xs text-accent-600">{t.open}<ExternalLink size={12} /></span>
                        </button>
                      );
                    })}
                    {!message.feedback && (
                      <div className="flex items-center justify-end gap-2 pt-1">
                        <button type="button" onClick={() => vote(message, 'up')} title={t.helpful} aria-label={t.helpful} className="glass-press rounded-full p-2 text-zinc-500 hover:text-emerald-600"><ThumbsUp size={15} /></button>
                        <button type="button" onClick={() => vote(message, 'down')} title={t.notHelpful} aria-label={t.notHelpful} className="glass-press rounded-full p-2 text-zinc-500 hover:text-rose-600"><ThumbsDown size={15} /></button>
                      </div>
                    )}
                    {message.feedback && <p className="pt-1 text-right text-xs text-zinc-500">{t.thanks}</p>}
                  </div>
                )}
              </div>
            ))}
            {sending && <div className="max-w-[90%] rounded-2xl rounded-tl-md bg-black/5 p-3 text-sm text-zinc-600 dark:bg-white/10 dark:text-zinc-300">{t.thinking}</div>}
            <div ref={bottomRef} aria-hidden="true" className="h-px w-full" />
            {resolvedMessages.length === 0 && (
              <div className="space-y-2">
                <p className="px-1 text-xs text-zinc-500">{t.empty}</p>
                <p className="px-1 text-xs text-zinc-500">{uid ? t.syncInfo : t.signedOut}</p>
                <p className="px-1 text-xs font-medium text-zinc-500">{t.quick}</p>

              </div>
            )}
          </div>
          <div className="ret-chat-actions border-t border-black/10 px-3 pt-2 dark:border-white/10">
            <p className="mb-2 text-[11px] font-medium text-zinc-500">{t.quick}</p>
            <div className="flex gap-2 overflow-x-auto overscroll-x-contain pb-2">
              {t.actions.map((action) => {
                const Icon = actionIcons[action.id] ?? Sparkles;
                return <button key={action.id} type="button" disabled={!canInteract || sending} onClick={() => void reply(action.prompt, action.id)}
                  className="inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-full border border-black/10 px-3 py-2 text-xs transition-colors hover:bg-violet-500/10 disabled:cursor-wait disabled:opacity-50 dark:border-white/10">
                  <Icon size={13} className="text-violet-500" />{action.label}
                </button>;
              })}
            </div>
          </div>
          <form className="flex min-w-0 items-center gap-2 border-t border-black/10 p-3 dark:border-white/10" onSubmit={(event) => { event.preventDefault(); send(); }}>
            <input value={input} onChange={(event) => setInput(event.target.value)} placeholder={t.placeholder}
              disabled={!authReady || !uid || sending} className="min-h-11 min-w-0 flex-1 rounded-full bg-black/5 px-4 py-3 text-sm outline-none disabled:opacity-60 dark:bg-white/10" />
            <button type="submit" disabled={!canInteract || sending || !input.trim()} aria-label={t.send}
              className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-violet-600 text-white disabled:opacity-40"><Send size={16} /></button>
          </form>
        </section>
      )}
      <button type="button" onClick={() => setOpen((value) => !value)} aria-label="Open RET assistant"
        className={`fixed right-4 z-[70] grid h-14 w-14 place-items-center rounded-full border border-white/30 bg-violet-600 text-white shadow-xl transition-transform hover:scale-105 ${hasCompareSelection ? 'bottom-[calc(8.5rem+env(safe-area-inset-bottom))]' : 'bottom-[calc(1rem+env(safe-area-inset-bottom))]'}`}
        title="RET">
        {open ? <X size={23} /> : <span className="text-sm font-bold tracking-wide">RET</span>}
      </button>
    </>
  );
}

function matchesResponse(matches: Tool[], t: typeof copy[Lang], freeOnly: boolean, alternative: boolean) {
  if (!matches.length) return t.none;
  const lead = freeOnly ? t.freeHint : alternative ? t.alternativeHint : t.found;
  return lead;
}
