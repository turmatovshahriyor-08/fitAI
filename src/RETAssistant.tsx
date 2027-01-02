import { useState } from 'react';
import { Bot, MessageCircle, Send, X, ExternalLink } from 'lucide-react';
import type { Lang, Tool } from './data';

interface Props {
  tools: Tool[];
  lang: Lang;
  description: (tool: Tool) => string;
  onOpenTool: (name: string) => void;
}

const copy = {
  uz: {
    title: 'RET', online: 'AI yordamchi', welcome: 'Salom! Bugun qanday AI vositasini xohlaysiz?',
    placeholder: 'Maqsadingizni yozing…', send: 'Yuborish', empty: 'Masalan: video montaj, rasm yaratish yoki dasturlash.',
    found: 'Sizga mos kelishi mumkin bo‘lgan vositalar:', none: 'Hozircha mos vosita topilmadi. Boshqacha ta’riflab ko‘ring.',
    open: 'Ko‘rish', close: 'Chatni yopish',
  },
  ru: {
    title: 'RET', online: 'ИИ-помощник', welcome: 'Здравствуйте! Какой ИИ-инструмент вам нужен сегодня?',
    placeholder: 'Опишите вашу задачу…', send: 'Отправить', empty: 'Например: монтаж видео, создание изображений или программирование.',
    found: 'Вот инструменты, которые могут вам подойти:', none: 'Пока не удалось найти подходящий инструмент. Попробуйте описать задачу иначе.',
    open: 'Открыть', close: 'Закрыть чат',
  },
  en: {
    title: 'RET', online: 'AI assistant', welcome: 'Hi! What AI tool are you looking for today?',
    placeholder: 'Describe what you want to do…', send: 'Send', empty: 'For example: video editing, image generation, or coding.',
    found: 'These tools may fit your needs:', none: 'I could not find a close match yet. Try describing your task another way.',
    open: 'View', close: 'Close chat',
  },
} satisfies Record<Lang, Record<string, string>>;

const terms: Record<string, string[]> = {
  chat: ['chat', 'chatbot', 'assistant', 'yordamchi', 'suhbat', 'чат', 'ассистент', 'бот', 'savol'],
  image: ['image', 'picture', 'photo', 'rasm', 'surat', 'изображение', 'картинка', 'фото', 'design image'],
  coding: ['coding', 'code', 'programming', 'kod', 'dasturlash', 'программирование', 'код', 'website', 'web'],
  video: ['video', 'videо', 'ролик', 'видео', 'montaj', 'монтаж', 'edit video'],
  audio: ['audio', 'voice', 'sound', 'ovoz', 'голос', 'звук', 'music', 'музыка', 'musiqa'],
  productivity: ['productivity', 'ish', 'office', 'производительность', 'офис', 'document'],
  writing: ['writing', 'write', 'yozish', 'matn', 'писать', 'текст', 'essay', 'esse'],
  research: ['research', 'tadqiqot', 'izlanish', 'поиск', 'исследование', 'study'],
  design: ['design', 'dizayn', 'дизайн', 'ui', 'ux', 'interface'],
  marketing: ['marketing', 'маркетинг', 'reklama', 'реклама'],
  education: ['education', 'study', 'learning', 'ta’lim', 'o‘qish', 'учёба', 'обучение', 'homework'],
  automation: ['automation', 'avtomatlashtirish', 'автоматизация'],
  data: ['data', 'analytics', 'tahlil', 'данные', 'аналитика', 'excel', 'sql'],
  translation: ['translation', 'translate', 'tarjima', 'перевод', 'translate'],
  cybersecurity: ['cybersecurity', 'security', 'kiberxavfsizlik', 'кибербезопасность', 'pentest'],
  presentation: ['presentation', 'slides', 'taqdimot', 'презентация', 'слайды'],
  '3d': ['3d', 'three dimensional', '3д', 'трёхмерный', 'model'],
  business: ['business', 'biznes', 'бизнес'],
};

function normalize(value: string) {
  return value.toLocaleLowerCase().replace(/[’‘']/g, '').replace(/[^\\p{L}\\p{N}]+/gu, ' ').trim();
}

export function RETAssistant({ tools, lang, description, onOpenTool }: Props) {
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState('');
  const [messages, setMessages] = useState<{ role: 'ret' | 'user'; text: string; matches?: Tool[] }[]>([]);
  const t = copy[lang];

  const reply = (value: string) => {
    const q = normalize(value);
    const categories = Object.entries(terms)
      .filter(([, words]) => words.some((word) => q.includes(normalize(word))))
      .map(([category]) => category);
    const matches = tools
      .map((tool) => {
        const text = normalize(tool.name + ' ' + description(tool));
        const overlap = q.split(' ').filter((word) => word.length > 2 && text.includes(word)).length;
        return { tool, overlap, score: overlap + (categories.includes(tool.category) ? 3 : 0) + (tool.pricing === 'free' ? 0.4 : 0) };
      })
      .filter(({ tool, overlap }) => categories.length ? categories.includes(tool.category) : overlap > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, 3)
      .map((item) => item.tool);
    setMessages((current) => [
      ...current,
      { role: 'user', text: value },
      { role: 'ret', text: matches.length ? t.found : t.none, matches: matches.length ? matches : undefined },
    ]);
    setInput('');
  };

  const send = () => {
    const value = input.trim();
    if (value) reply(value);
  };

  return (
    <>
      {open && (
        <section className="glass glass-strong fixed bottom-20 right-4 z-[70] flex max-h-[min(34rem,calc(100dvh-7rem))] w-[min(22rem,calc(100vw-2rem))] flex-col overflow-hidden rounded-3xl shadow-2xl"
          aria-label="RET assistant">
          <header className="flex items-center gap-3 border-b border-black/10 p-4 dark:border-white/10">
            <span className="grid h-10 w-10 place-items-center rounded-full bg-violet-600 text-white"><Bot size={21} /></span>
            <span className="min-w-0 flex-1"><b className="block">{t.title}</b><span className="text-xs text-emerald-600">{t.online}</span></span>
            <button type="button" onClick={() => setOpen(false)} aria-label={t.close} className="glass-press rounded-full p-2"><X size={17} /></button>
          </header>
          <div className="flex-1 space-y-3 overflow-y-auto p-3" aria-live="polite">
            <div className="max-w-[90%] rounded-2xl rounded-tl-md bg-black/5 p-3 text-sm dark:bg-white/10">{t.welcome}</div>
            {messages.map((message, index) => (
              <div key={index} className={message.role === 'user' ? 'ml-auto max-w-[90%]' : 'max-w-[95%]'}>
                <div className={`rounded-2xl p-3 text-sm ${message.role === 'user' ? 'bg-violet-600 text-white' : 'bg-black/5 dark:bg-white/10'}`}>{message.text}</div>
                {message.matches?.map((tool) => (
                  <button key={tool.name} type="button" onClick={() => onOpenTool(tool.name)}
                    className="mt-2 flex w-full items-center justify-between gap-2 rounded-xl border border-black/10 p-2 text-left text-sm dark:border-white/10">
                    <span className="font-medium">{tool.name}</span><span className="inline-flex items-center gap-1 text-xs text-accent-600">{t.open}<ExternalLink size={12} /></span>
                  </button>
                ))}
              </div>
            ))}
            {messages.length === 0 && <p className="px-1 text-xs text-zinc-500">{t.empty}</p>}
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
