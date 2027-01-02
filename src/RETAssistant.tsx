import { useCallback, useEffect, useMemo, useState } from 'react';
import { Bot, Send, X, ExternalLink, ThumbsUp, ThumbsDown, Sparkles, GitCompareArrows, Gift, RefreshCw, GraduationCap } from 'lucide-react';
import { currentUserId, getSupabaseIdle } from './supabase';
import type { Category, Lang, Tool } from './data';

interface Props {
  tools: Tool[];
  lang: Lang;
  description: (tool: Tool) => string;
  onOpenTool: (name: string) => void;
}

type Message = {
  id: string;
  role: 'ret' | 'user';
  text: string;
  matches?: string[];
  feedback?: 'up' | 'down';
};
type Preferences = { likedCategories: Category[]; avoidedCategories: Category[]; likedTools: string[]; dislikedTools: string[] };
type SavedState = { messages: Message[]; preferences: Preferences };
const emptyPreferences: Preferences = { likedCategories: [], avoidedCategories: [], likedTools: [], dislikedTools: [] };
const STORAGE_PREFIX = 'fitai-ret-v2:';
const MAX_MESSAGES = 40;

const copy = {
  uz: {
    title: 'RET', online: 'AI yordamchi', welcome: 'Salom! Bugun qanday AI vositasini xohlaysiz?',
    placeholder: 'Maqsadingizni yozing…', send: 'Yuborish', empty: 'Masalan: video montaj, rasm yaratish yoki dasturlash.',
    found: 'Sizga mos kelishi mumkin bo‘lgan vositalar:', none: 'Hozircha mos vosita topilmadi. Boshqacha ta’riflab ko‘ring.',
    open: 'Ko‘rish', close: 'Chatni yopish', quick: 'Tezkor buyruqlar',
    actions: [
      { id: 'best', label: 'Menga mos AI top', prompt: 'Menga vazifamga mos eng yaxshi AI vositalarini topib ber.' },
      { id: 'free', label: 'Bepul AI top', prompt: 'Faqat bepul AI vositalarini tavsiya qil.' },
      { id: 'compare', label: 'AI vositalarini solishtir', prompt: 'AI vositalarini solishtirishga yordam ber.' },
      { id: 'alternative', label: 'Muqobil AI top', prompt: 'Mashhur AI vositalariga bepul yoki arzon muqobil top.' },
      { id: 'study', label: 'O‘qish uchun AI', prompt: 'O‘qish, uy vazifasi va tushuntirish uchun AI top.' },
    ],
    helpful: 'Foydali', notHelpful: 'Foydali emas', thanks: 'Rahmat! Keyingi tavsiyalarimni fikringizga moslayman.', askTask: 'Qaysi ishni bajarmoqchisiz? Masalan, matn yozish, rasm yaratish yoki video montaj.',
    feedbackSaved: 'Fikringiz saqlandi.', preferenceHint: 'RET sizning tanlovlaringizni shu qurilmada, hisobingiz bo‘yicha saqlaydi.',
    compareHint: 'Solishtirish uchun 2–4 ta AI tanlab, yuqoridagi Solishtirish tugmasidan foydalaning.',
    freeHint: 'Bepul yoki bepul rejasi mavjud vositalarni ajratdim.',
    alternativeHint: 'O‘xshash vazifani bajaradigan muqobil vositalarni topdim.',
    clear: 'Suhbatni tozalash', history: 'Suhbat tarixi', signedOut: 'Shaxsiy tavsiyalar saqlanishi uchun hisobga kiring.',
    why: 'Nega tavsiya qilindi', free: 'Bepul', freemium: 'Bepul + pullik', paid: 'Pullik',
  },
  ru: {
    title: 'RET', online: 'ИИ-помощник', welcome: 'Здравствуйте! Какой ИИ-инструмент вам нужен сегодня?',
    placeholder: 'Опишите вашу задачу…', send: 'Отправить', empty: 'Например: монтаж видео, создание изображений или программирование.',
    found: 'Вот инструменты, которые могут вам подойти:', none: 'Пока не удалось найти подходящий инструмент. Попробуйте описать задачу иначе.',
    open: 'Открыть', close: 'Закрыть чат', quick: 'Быстрые команды',
    actions: [
      { id: 'best', label: 'Подобрать ИИ для меня', prompt: 'Подбери лучшие ИИ-инструменты для моей задачи.' },
      { id: 'free', label: 'Найти бесплатный ИИ', prompt: 'Посоветуй только бесплатные ИИ-инструменты.' },
      { id: 'compare', label: 'Сравнить ИИ-инструменты', prompt: 'Помоги сравнить ИИ-инструменты.' },
      { id: 'alternative', label: 'Найти альтернативу', prompt: 'Найди бесплатную или недорогую альтернативу популярным ИИ-инструментам.' },
      { id: 'study', label: 'ИИ для учёбы', prompt: 'Найди ИИ для учёбы, домашних заданий и объяснений.' },
    ],
    helpful: 'Полезно', notHelpful: 'Не полезно', thanks: 'Спасибо! Учту ваш отзыв в следующих рекомендациях.', askTask: 'Какую задачу вы хотите выполнить? Например, написать текст, создать изображение или смонтировать видео.',
    feedbackSaved: 'Ваш отзыв сохранён.', preferenceHint: 'RET хранит ваши предпочтения на этом устройстве отдельно для вашего аккаунта.',
    compareHint: 'Выберите 2–4 ИИ-инструмента и нажмите кнопку «Сравнить» на странице.',
    freeHint: 'Я отобрал инструменты с бесплатным тарифом.',
    alternativeHint: 'Я нашёл инструменты-альтернативы для похожих задач.',
    clear: 'Очистить чат', history: 'История чата', signedOut: 'Войдите, чтобы сохранять персональные рекомендации.',
    why: 'Почему рекомендовано', free: 'Бесплатно', freemium: 'Бесплатно + платно', paid: 'Платно',
  },
  en: {
    title: 'RET', online: 'AI assistant', welcome: 'Hi! What AI tool are you looking for today?',
    placeholder: 'Describe what you want to do…', send: 'Send', empty: 'For example: video editing, image generation, or coding.',
    found: 'These tools may fit your needs:', none: 'I could not find a close match yet. Try describing your task another way.',
    open: 'View', close: 'Close chat', quick: 'Quick actions',
    actions: [
      { id: 'best', label: 'Find the right AI for me', prompt: 'Find the best AI tools for my task.' },
      { id: 'free', label: 'Find free AI tools', prompt: 'Recommend only free AI tools.' },
      { id: 'compare', label: 'Compare AI tools', prompt: 'Help me compare AI tools.' },
      { id: 'alternative', label: 'Find alternatives', prompt: 'Find free or cheaper alternatives to popular AI tools.' },
      { id: 'study', label: 'AI for studying', prompt: 'Find AI tools for studying, homework and explanations.' },
    ],
    helpful: 'Helpful', notHelpful: 'Not helpful', thanks: 'Thanks! I will use your feedback to improve future recommendations.', askTask: 'What do you want to do? For example, write text, create an image, or edit a video.',
    feedbackSaved: 'Your feedback has been saved.', preferenceHint: 'RET stores your preferences on this device, separately for your account.',
    compareHint: 'Select 2–4 AI tools and use the Compare button on the page.',
    freeHint: 'I filtered for tools that offer a free plan.',
    alternativeHint: 'I found alternative tools for similar tasks.',
    clear: 'Clear conversation', history: 'Chat history', signedOut: 'Sign in to save personalized recommendations.',
    why: 'Why recommended', free: 'Free', freemium: 'Free + paid', paid: 'Paid',
  },
} satisfies Record<Lang, {
  title: string; online: string; welcome: string; placeholder: string; send: string; empty: string;
  found: string; none: string; open: string; close: string; quick: string;
  actions: { id: string; label: string; prompt: string }[]; helpful: string; notHelpful: string;
  thanks: string; feedbackSaved: string; preferenceHint: string; compareHint: string;
  freeHint: string; alternativeHint: string; clear: string; history: string; signedOut: string;
  why: string; free: string; freemium: string; paid: string; askTask: string;
}>;

const terms: Record<Category, string[]> = {
  chat: ['chat', 'chatbot', 'assistant', 'yordamchi', 'suhbat', 'чат', 'ассистент', 'бот', 'savol', 'общение'],
  image: ['image', 'picture', 'photo', 'rasm', 'surat', 'изображение', 'картинка', 'фото'],
  coding: ['coding', 'code', 'programming', 'kod', 'dasturlash', 'программирование', 'код', 'website', 'web'],
  video: ['video', 'ролик', 'видео', 'montaj', 'монтаж'],
  audio: ['audio', 'voice', 'sound', 'ovoz', 'голос', 'звук', 'music', 'музыка', 'musiqa'],
  productivity: ['productivity', 'ish', 'office', 'производительность', 'офис', 'document'],
  writing: ['writing', 'write', 'yozish', 'matn', 'писать', 'текст', 'essay', 'esse'],
  research: ['research', 'tadqiqot', 'izlanish', 'поиск', 'исследование'],
  design: ['design', 'dizayn', 'дизайн', 'ui', 'ux', 'interface'],
  marketing: ['marketing', 'маркетинг', 'reklama', 'реклама'],
  education: ['education', 'study', 'learning', 'ta’lim', 'o‘qish', 'учёба', 'обучение', 'homework', 'учиться'],
  automation: ['automation', 'avtomatlashtirish', 'автоматизация'],
  data: ['data', 'analytics', 'tahlil', 'данные', 'аналитика', 'excel', 'sql'],
  translation: ['translation', 'translate', 'tarjima', 'перевод'],
  cybersecurity: ['cybersecurity', 'security', 'kiberxavfsizlik', 'кибербезопасность', 'pentest'],
  presentation: ['presentation', 'slides', 'taqdimot', 'презентация', 'слайды'],
  '3d': ['3d', 'three dimensional', '3д', 'трёхмерный', 'model'],
  business: ['business', 'biznes', 'бизнес'],
};

function normalize(value: string) {
  return value.toLocaleLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[’‘']/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}

function containsTerm(query: string, term: string) {
  const normalized = normalize(term);
  return normalized.length > 0 && (` ${query} `).includes(` ${normalized} `);
}

function readSaved(uid: string): SavedState {
  try {
    const raw = localStorage.getItem(STORAGE_PREFIX + uid);
    if (!raw) return { messages: [], preferences: emptyPreferences };
    const parsed = JSON.parse(raw) as Partial<SavedState>;
    const messages = Array.isArray(parsed.messages) ? parsed.messages.filter((m): m is Message =>
      !!m && typeof m.id === 'string' && (m.role === 'ret' || m.role === 'user') &&
      typeof m.text === 'string' && m.text.length <= 2000 &&
      (!m.matches || (Array.isArray(m.matches) && m.matches.every((name) => typeof name === 'string')))
    ).slice(-MAX_MESSAGES) : [];
    const p = parsed.preferences && typeof parsed.preferences === 'object' ? parsed.preferences : emptyPreferences;
    const clean = (v: unknown) => Array.isArray(v) ? [...new Set(v.filter((x): x is string => typeof x === 'string').slice(0, 30))] : [];
    const cleanCategories = (v: unknown): Category[] => Array.isArray(v) ? [...new Set(v.filter((x): x is Category => typeof x === 'string' && Object.prototype.hasOwnProperty.call(terms, x)))] : [];
    return { messages, preferences: {
      likedCategories: cleanCategories(p.likedCategories), avoidedCategories: cleanCategories(p.avoidedCategories),
      likedTools: clean(p.likedTools), dislikedTools: clean(p.dislikedTools),
    } };
  } catch {
    return { messages: [], preferences: emptyPreferences };
  }
}

function saveState(uid: string, state: SavedState) {
  try { localStorage.setItem(STORAGE_PREFIX + uid, JSON.stringify(state)); } catch { /* storage unavailable */ }
}

export function RETAssistant({ tools, lang, description, onOpenTool }: Props) {
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState('');
  const [uid, setUid] = useState<string | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [preferences, setPreferences] = useState<Preferences>(emptyPreferences);
  const [hydratedUid, setHydratedUid] = useState<string | null>(null);
  const t = copy[lang];

  useEffect(() => {
    let alive = true;
    let unsubscribe: (() => void) | undefined;
    getSupabaseIdle().then(async (sb) => {
      if (!sb || !alive) return;
      const { data: { subscription } } = sb.auth.onAuthStateChange((_event, session) => {
        if (!alive) return;
        const user = session?.user;
        setUid(user && !user.is_anonymous ? user.id : null);
      });
      unsubscribe = () => subscription.unsubscribe();
      const userId = await currentUserId();
      if (alive) setUid(userId);
    }).catch(() => undefined);
    return () => { alive = false; unsubscribe?.(); };
  }, []);

  useEffect(() => {
    if (!uid) {
      setMessages([]);
      setPreferences(emptyPreferences);
      setHydratedUid(null);
      return;
    }
    const saved = readSaved(uid);
    setMessages(saved.messages);
    setPreferences(saved.preferences);
    setHydratedUid(uid);
  }, [uid]);

  useEffect(() => {
    if (uid && hydratedUid === uid) saveState(uid, { messages: messages.slice(-MAX_MESSAGES), preferences });
  }, [uid, hydratedUid, messages, preferences]);

  const addMessage = useCallback((message: Message) => {
    setMessages((current) => [...current, message].slice(-MAX_MESSAGES));
  }, []);

  const reply = (value: string, actionId?: string) => {
    const q = normalize(value);
    const freeOnly = actionId === 'free' || /(?:^|\s)(?:free|bepul|tekin|besplat\p{L}*|бесплат\p{L}*)(?:\s|$)/u.test(q);
    const alternative = actionId === 'alternative' || /(?:^|\s)(?:alternative|muqobil|orniga|oxshash|boshqa|alternativ|аналог\p{L}*|замен\p{L}*)(?:\s|$)/u.test(q);
    const compare = actionId === 'compare';
    const categories = Object.entries(terms)
      .filter(([, words]) => words.some((word) => containsTerm(q, word)))
      .map(([category]) => category);
    const words = q.split(' ').filter((word) => word.length > 2);
    const scored = tools.map((tool) => {
      const searchable = normalize(tool.name + ' ' + description(tool));
      const searchableWords = new Set(searchable.split(' '));
      const overlap = words.filter((word) => searchableWords.has(word)).length;
      const liked = preferences.likedCategories.includes(tool.category) ? 1.5 : 0;
      const avoided = preferences.avoidedCategories.includes(tool.category) ? 2.5 : 0;
      const likedTool = preferences.likedTools.includes(tool.name) ? 2 : 0;
      const dislikedTool = preferences.dislikedTools.includes(tool.name) ? 3 : 0;
      const categoryScore = categories.includes(tool.category) ? 4 : 0;
      const priceScore = freeOnly && tool.pricing === 'free' ? 4 : freeOnly && tool.pricing === 'freemium' ? 2 : 0;
      return { tool, score: overlap + categoryScore + priceScore + liked + likedTool - avoided - dislikedTool, overlap };
    }).filter(({ tool, overlap }) => {
      if (freeOnly && tool.pricing === 'paid') return false;
      if (categories.length) return categories.includes(tool.category);
      return overlap > 0 || freeOnly || alternative;
    }).sort((a, b) => b.score - a.score).slice(0, 3).map(({ tool }) => tool);

    const needsGoal = !compare && !categories.length && !freeOnly && !alternative && scored.length === 0;
    const response = compare
      ? t.compareHint
      : needsGoal ? t.askTask : matchesResponse(scored, t, freeOnly, alternative);
    const matches = compare ? [] : scored.map((tool) => tool.name);
    addMessage({ id: `u-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`, role: 'user', text: value });
    addMessage({ id: `r-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`, role: 'ret', text: response, matches });
    setInput('');
  };

  const send = () => {
    const value = input.trim();
    if (value) reply(value);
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
    if (uid) saveState(uid, { messages: [], preferences });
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
        <section className="glass glass-strong fixed bottom-20 right-4 z-[70] flex max-h-[min(38rem,calc(100dvh-7rem))] w-[min(23rem,calc(100vw-2rem))] flex-col overflow-hidden rounded-3xl shadow-2xl"
          aria-label="RET assistant">
          <header className="flex items-center gap-3 border-b border-black/10 p-4 dark:border-white/10">
            <span className="grid h-10 w-10 place-items-center rounded-full bg-violet-600 text-white"><Bot size={21} /></span>
            <span className="min-w-0 flex-1"><b className="block">{t.title}</b><span className="text-xs text-emerald-600">{t.online}</span></span>
            <button type="button" onClick={clear} aria-label={t.clear} title={t.clear} className="glass-press rounded-full p-2"><RefreshCw size={15} /></button>
            <button type="button" onClick={() => setOpen(false)} aria-label={t.close} className="glass-press rounded-full p-2"><X size={17} /></button>
          </header>
          <div className="flex-1 space-y-3 overflow-y-auto p-3" aria-live="polite">
            <div className="max-w-[90%] rounded-2xl rounded-tl-md bg-black/5 p-3 text-sm dark:bg-white/10">{t.welcome}</div>
            {resolvedMessages.map((message) => (
              <div key={message.id} className={message.role === 'user' ? 'ml-auto max-w-[90%]' : 'max-w-[97%]'}>
                <div className={`rounded-2xl p-3 text-sm ${message.role === 'user' ? 'bg-violet-600 text-white' : 'bg-black/5 dark:bg-white/10'}`}>{message.text}</div>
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
            {resolvedMessages.length === 0 && (
              <div className="space-y-2">
                <p className="px-1 text-xs text-zinc-500">{t.empty}</p>
                <p className="px-1 text-xs text-zinc-500">{uid ? t.preferenceHint : t.signedOut}</p>
                <p className="px-1 text-xs font-medium text-zinc-500">{t.quick}</p>

              </div>
            )}
          </div>
          <div className="border-t border-black/10 px-3 pt-2 dark:border-white/10">
            <p className="mb-2 text-[11px] font-medium text-zinc-500">{t.quick}</p>
            <div className="flex gap-2 overflow-x-auto pb-2">
              {t.actions.map((action, index) => {
                const Icon = [Sparkles, Gift, GitCompareArrows, RefreshCw, GraduationCap][index];
                return <button key={action.id} type="button" onClick={() => reply(action.prompt, action.id)}
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-black/10 px-3 py-2 text-xs transition-colors hover:bg-violet-500/10 dark:border-white/10">
                  <Icon size={13} className="text-violet-500" />{action.label}
                </button>;
              })}
            </div>
          </div>
          <form className="flex items-center gap-2 border-t border-black/10 p-3 dark:border-white/10" onSubmit={(event) => { event.preventDefault(); send(); }}>
            <input value={input} onChange={(event) => setInput(event.target.value)} placeholder={t.placeholder}
              className="min-w-0 flex-1 rounded-full bg-black/5 px-4 py-3 text-sm outline-none dark:bg-white/10" />
            <button type="submit" disabled={!input.trim()} aria-label={t.send}
              className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-violet-600 text-white disabled:opacity-40"><Send size={16} /></button>
          </form>
        </section>
      )}
      <button type="button" onClick={() => setOpen((value) => !value)} aria-label="Open RET assistant"
        className="fixed bottom-4 right-4 z-[70] grid h-14 w-14 place-items-center rounded-full border border-white/30 bg-violet-600 text-white shadow-xl transition-transform hover:scale-105"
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
