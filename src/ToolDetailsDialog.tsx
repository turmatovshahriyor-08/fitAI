import { useEffect, useRef } from 'react';
import { ExternalLink, X, Sparkles, Globe, Code2, Languages, ShieldCheck } from 'lucide-react';
import type { Tool, Lang } from './data';
import { ToolLogo } from './ToolLogo';

interface Props {
  tool: Tool;
  lang: Lang;
  description: string;
  categoryLabel: string;
  pricingLabel: string;
  onClose: () => void;
}

const copy = {
  uz: {
    overview: 'Umumiy ma’lumot', category: 'Yo‘nalish', pricing: 'Narxlash modeli',
    capabilities: 'Asosiy ma’lumotlar', official: 'Rasmiy saytga o‘tish',
    openSource: 'Ochiq kodli loyiha', closedSource: 'Ochiq kodli deb belgilanmagan',
    uz: 'O‘zbek tilini tushunishi', uzYes: 'Ro‘yxatda qo‘llab-quvvatlashi ko‘rsatilgan',
    uzUnknown: 'Maxsus tasdiqlanmagan', starting: 'Boshlang‘ich pullik tarif',
    plans: 'Mavjud tariflar', noPlans: 'Aniq tariflar ro‘yxati kiritilmagan. Joriy narxni rasmiy saytdan tekshiring.',
    note: 'Ma’lumotlar fitAI katalogidagi tavsif va belgilarga asoslangan. Tariflar hamda imkoniyatlar vaqt o‘tishi bilan o‘zgarishi mumkin.',
    close: 'Yopish',
  },
  en: {
    overview: 'Overview', category: 'Category', pricing: 'Pricing model',
    capabilities: 'Key information', official: 'Visit official website',
    openSource: 'Open-source project', closedSource: 'Not marked as open source',
    uz: 'Uzbek-language support', uzYes: 'Listed as supporting Uzbek',
    uzUnknown: 'Not specifically verified', starting: 'Starting paid price',
    plans: 'Available plans', noPlans: 'Detailed plan data is not listed. Check current pricing on the official website.',
    note: 'Based on the description and metadata in the fitAI catalogue. Features and prices may change.',
    close: 'Close',
  },
  ru: {
    overview: 'Обзор', category: 'Категория', pricing: 'Модель оплаты',
    capabilities: 'Основная информация', official: 'Открыть официальный сайт',
    openSource: 'Проект с открытым исходным кодом', closedSource: 'Не отмечен как open source',
    uz: 'Поддержка узбекского языка', uzYes: 'Указана поддержка узбекского',
    uzUnknown: 'Отдельно не подтверждена', starting: 'Начальная платная цена',
    plans: 'Доступные тарифы', noPlans: 'Подробные тарифы не указаны. Проверьте актуальные цены на официальном сайте.',
    note: 'Данные основаны на описании и метаданных каталога fitAI. Возможности и цены могут меняться.',
    close: 'Закрыть',
  },
};

export function ToolDetailsDialog({ tool, lang, description, categoryLabel, pricingLabel, onClose }: Props) {
  const closeRef = useRef<HTMLButtonElement>(null);
  const t = copy[lang];
  useEffect(() => {
    closeRef.current?.focus();
    const esc = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose(); };
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [onClose]);

  return (
    <div className="tool-detail-scrim fixed inset-0 z-[65] flex items-end justify-center bg-black/45 p-2 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur-md sm:items-center sm:p-5"
      onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <section role="dialog" aria-modal="true" aria-labelledby="tool-detail-title"
        className="tool-detail-panel glass glass-strong relative max-h-[90vh] max-h-[90dvh] w-full max-w-2xl overflow-y-auto rounded-[2rem] p-5 sm:p-7">
        <div className="flex items-start gap-4">
          <ToolLogo tool={tool} hue={(tool.name.length * 29) % 360} className="h-16 w-16 sm:h-20 sm:w-20" />
          <div className="min-w-0 flex-1">
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-accent-600 dark:text-accent-300">{t.overview}</p>
            <h2 id="tool-detail-title" className="mt-1 text-2xl font-bold tracking-tight">{tool.name}</h2>
            <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-300">{categoryLabel} · {pricingLabel}</p>
          </div>
          <button ref={closeRef} type="button" onClick={onClose} aria-label={t.close} className="glass glass-press rounded-full p-2"><X size={18} /></button>
        </div>

        <div className="mt-6 rounded-2xl border border-white/40 bg-white/35 p-4 dark:border-white/10 dark:bg-white/[0.04]">
          <h3 className="text-sm font-semibold">{t.overview}</h3>
          <p className="mt-2 whitespace-pre-line text-sm leading-7 text-zinc-700 dark:text-zinc-200">{description}</p>
        </div>

        <h3 className="mt-5 text-sm font-semibold">{t.capabilities}</h3>
        <div className="mt-2 grid gap-2 sm:grid-cols-2">
          <div className="glass rounded-2xl p-3">
            <div className="flex items-center gap-2 text-sm font-medium"><Sparkles size={16} className="text-accent-500" />{t.category}</div>
            <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-300">{categoryLabel}</p>
          </div>
          <div className="glass rounded-2xl p-3">
            <div className="flex items-center gap-2 text-sm font-medium"><Globe size={16} className="text-accent-500" />{t.pricing}</div>
            <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-300">{pricingLabel}</p>
          </div>
          <div className="glass rounded-2xl p-3">
            <div className="flex items-center gap-2 text-sm font-medium"><Code2 size={16} className="text-accent-500" />{t.openSource}</div>
            <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-300">{tool.openSource ? t.openSource : t.closedSource}</p>
          </div>
          <div className="glass rounded-2xl p-3">
            <div className="flex items-center gap-2 text-sm font-medium"><Languages size={16} className="text-accent-500" />{t.uz}</div>
            <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-300">{tool.uz ? t.uzYes : t.uzUnknown}</p>
          </div>
          {tool.priceUSD !== undefined && <div className="glass rounded-2xl p-3 sm:col-span-2">
            <div className="flex items-center gap-2 text-sm font-medium"><ShieldCheck size={16} className="text-accent-500" />{t.starting}</div>
            <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-300">${tool.priceUSD} / month</p>
          </div>}
        </div>

        <h3 className="mt-5 text-sm font-semibold">{t.plans}</h3>
        {tool.plans?.length ? (
          <ul className="mt-2 grid gap-2 sm:grid-cols-2">
            {tool.plans.map((plan) => <li key={plan.name} className="glass flex items-center justify-between gap-3 rounded-2xl p-3 text-sm">
              <span className="font-medium">{plan.name}</span><span className="font-semibold tabular-nums">${plan.usd.toLocaleString()} / mo</span>
            </li>)}
          </ul>
        ) : <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-300">{t.noPlans}</p>}

        <p className="mt-5 flex items-start gap-2 text-xs leading-5 text-zinc-500 dark:text-zinc-400"><ShieldCheck size={14} className="mt-0.5 shrink-0" />{t.note}</p>
        <a href={tool.url} target="_blank" rel="noopener noreferrer"
          className="glass-active glass-press mt-5 inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-full px-5 text-sm font-semibold text-white">
          {t.official}<ExternalLink size={16} />
        </a>
      </section>
    </div>
  );
}
