import { useEffect, useState } from 'react';
import { session } from './cloud';
import type { Lang } from './data';

const TEXT = {
  en: { title: 'My account', name: 'Display name', save: 'Save', saved: 'Saved', favs: 'Favorites', history: 'Recently viewed', empty: 'Nothing yet.', export: 'Download my data', del: 'Delete account', sure: 'Delete your account and all its data for good?', yes: 'Yes, delete', no: 'Cancel', close: 'Close', off: 'Account storage is not set up yet.', fail: 'That did not work. Try again.' },
  ru: { title: 'Мой аккаунт', name: 'Имя', save: 'Сохранить', saved: 'Сохранено', favs: 'Избранное', history: 'Недавно просмотренные', empty: 'Пока пусто.', export: 'Скачать мои данные', del: 'Удалить аккаунт', sure: 'Навсегда удалить аккаунт и все данные?', yes: 'Да, удалить', no: 'Отмена', close: 'Закрыть', off: 'Хранилище аккаунта ещё не настроено.', fail: 'Не получилось. Повторите.' },
  uz: { title: 'Mening hisobim', name: 'Ism', save: 'Saqlash', saved: 'Saqlandi', favs: 'Sevimlilar', history: "Yaqinda ko'rilgan", empty: "Hozircha bo'sh.", export: "Ma'lumotlarimni yuklab olish", del: "Hisobni o'chirish", sure: "Hisob va barcha ma'lumotlar butunlay o'chirilsinmi?", yes: "Ha, o'chirish", no: 'Bekor qilish', close: 'Yopish', off: "Hisob ombori hali sozlanmagan.", fail: "Bajarilmadi. Qayta urining." },
};

interface Data { name: string; favs: string[]; history: string[]; raw: object }

export function AccountDialog({ lang, onOpen, onClose }: { lang: Lang; onOpen: (tool: string) => void; onClose: () => void }) {
  const t = TEXT[lang];
  const [data, setData] = useState<Data | null>(null);
  const [name, setName] = useState('');
  const [note, setNote] = useState('');
  const [confirm, setConfirm] = useState(false);

  useEffect(() => {
    (async () => {
      const s = await session();
      if (!s) { setNote(t.off); return; }
      const [p, f, h, r] = await Promise.all([
        s.sb.from('profiles').select('display_name, created_at').eq('id', s.uid).maybeSingle(),
        s.sb.from('favorites').select('tool, created_at'),
        s.sb.from('view_history').select('tool, viewed_at').order('viewed_at', { ascending: false }).limit(50),
        s.sb.from('reviews').select('tool, rating, name, text, created_at').eq('user_id', s.uid),
      ]);
      if (p.error || f.error || h.error || r.error) { setNote(t.off); return; }
      setName(p.data?.display_name ?? '');
      setData({
        name: p.data?.display_name ?? '',
        favs: f.data.map((x) => String(x.tool)),
        history: h.data.map((x) => String(x.tool)),
        raw: { profile: p.data, favorites: f.data, history: h.data, reviews: r.data },
      });
    })().catch(() => setNote(t.fail));
  }, [t]);

  const save = async () => {
    const s = await session();
    const res = await s?.sb.from('profiles').upsert({ id: s.uid, display_name: name.trim().slice(0, 60) });
    setNote(res && !res.error ? t.saved : t.fail);
  };

  const download = () => {
    const url = URL.createObjectURL(new Blob([JSON.stringify(data?.raw, null, 2)], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = 'fitai-my-data.json';
    a.click();
    URL.revokeObjectURL(url);
  };

  const remove = async () => {
    const s = await session();
    const res = await s?.sb.rpc('delete_my_account');
    if (!s || !res || res.error) { setNote(t.fail); return; }
    ['retint-favorites', 'fitai-fav-owner', 'retint-reviews-v1', `fitai-favorites:${s.uid}`, `fitai-reviews:${s.uid}`].forEach((k) => localStorage.removeItem(k));
    await s.sb.auth.signOut({ scope: 'local' }); // the sign-in screen takes over
  };

  const list = (title: string, items: string[]) => (
    <section>
      <h3 className="text-sm font-semibold">{title}</h3>
      {items.length === 0 ? <p className="mt-1 text-sm">{t.empty}</p> : (
        <div className="mt-2 flex flex-wrap gap-2">
          {items.map((x) => <button key={x} onClick={() => onOpen(x)} className="glass rounded-full px-3 py-1.5 text-sm">{x}</button>)}
        </div>
      )}
    </section>
  );
  const btn = 'glass glass-press min-h-11 rounded-full px-4 text-sm';

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/30 p-3 sm:items-center"
      onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div role="dialog" aria-modal="true" aria-label={t.title} className="glass glass-strong max-h-[88vh] w-full max-w-lg space-y-5 overflow-y-auto rounded-3xl p-5">
        <div className="flex items-center justify-between">
          <h2 className="text-xl font-semibold">{t.title}</h2>
          <button onClick={onClose} className={btn}>{t.close}</button>
        </div>
        {note && <p role="status" className="text-sm">{note}</p>}
        {data && (
          <>
            <div className="flex gap-2">
              <input value={name} onChange={(e) => setName(e.target.value)} maxLength={60} aria-label={t.name} placeholder={t.name} className="glass min-h-11 w-full rounded-full px-4" />
              <button onClick={save} className={btn}>{t.save}</button>
            </div>
            {list(t.favs, data.favs)}
            {list(t.history, data.history)}
            <div className="flex flex-wrap gap-2">
              <button onClick={download} className={btn}>{t.export}</button>
              {!confirm && <button onClick={() => setConfirm(true)} className={`${btn} text-red-600 dark:text-red-400`}>{t.del}</button>}
            </div>
            {confirm && (
              <div className="space-y-2">
                <p className="text-sm">{t.sure}</p>
                <button onClick={remove} className="min-h-11 rounded-full bg-red-600 px-4 text-sm text-white">{t.yes}</button>{' '}
                <button onClick={() => setConfirm(false)} className={btn}>{t.no}</button>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
