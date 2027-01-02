import type { Category, Tool } from './data';

export interface RETPreferences {
  likedCategories: Category[];
  avoidedCategories: Category[];
  likedTools: string[];
  dislikedTools: string[];
}

export interface RETMatchOptions {
  query: string;
  actionId?: string;
  tools: Tool[];
  description: (tool: Tool) => string;
  preferences: RETPreferences;
}

export interface RETMatchResult {
  matches: Tool[];
  freeOnly: boolean;
  alternative: boolean;
  needsTask: boolean;
  needsAlternativeTarget: boolean;
}

const categoryTerms: Record<Category, string[]> = {
  chat: ['chat', 'chatbot', 'assistant', 'yordamchi', 'suhbat', 'savol', 'чат', 'ассистент', 'бот', 'общение'],
  image: ['image', 'picture', 'photo', 'rasm', 'surat', 'изображение', 'картинка', 'фото'],
  coding: ['coding', 'code', 'programming', 'kod', 'dasturlash', 'программирование', 'код', 'website', 'web'],
  video: ['video', 'ролик', 'видео', 'montaj', 'монтаж'],
  audio: ['audio', 'voice', 'sound', 'ovoz', 'голос', 'звук', 'music', 'музыка', 'musiqa'],
  productivity: ['productivity', 'office', 'производительность', 'офис', 'document', 'ish jarayonlari'],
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
  '3d': ['3d', 'three dimensional', '3д', 'трёхмерный', '3d model', '3d modelling', '3d modeling'],
  business: ['business', 'biznes', 'бизнес'],
};

const stopWords = new Set([
  'ai', 'artificial', 'intelligence', 'tool', 'tools', 'top', 'topib', 'ber', 'menga', 'men',
  'uchun', 'kerak', 'qanday', 'qaysi', 'mumkin', 'yaxshi', 'eng', 'best', 'find', 'me',
  'the', 'for', 'and', 'with', 'want', 'need', 'please', 'help', 'show', 'some', 'only',
  'онлайн', 'мне', 'найди', 'подбери', 'нужен', 'нужна', 'для', 'какой', 'какие', 'лучший',
]);

export function normalizeRETQuery(value: string): string {
  return value.toLocaleLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[’‘']/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}

function containsTerm(query: string, term: string): boolean {
  const normalized = normalizeRETQuery(term);
  return normalized.length > 0 && (` ${query} `).includes(` ${normalized} `);
}

export function findRETMatches(options: RETMatchOptions): RETMatchResult {
  const { tools, description, preferences, actionId } = options;
  const query = normalizeRETQuery(options.query);
  const freeOnly = actionId === 'free' || /(?:^|\s)(?:free|bepul|tekin|besplat\p{L}*|бесплат\p{L}*)(?:\s|$)/u.test(query);
  const alternative = actionId === 'alternative' || /(?:^|\s)(?:alternative|alternatives|alt|muqobil|orniga|oxshash|boshqa|alternativ|аналог\p{L}*|замен\p{L}*)(?:\s|$)/u.test(query);
  const categories = (Object.entries(categoryTerms) as [Category, string[]][])
    .filter(([, words]) => words.some((word) => containsTerm(query, word)))
    .map(([category]) => category);
  const sourceTool = alternative ? tools.find((tool) => containsTerm(query, tool.name)) : undefined;
  const targetCategories = categories.length ? categories : (sourceTool ? [sourceTool.category] : []);
  const needsAlternativeTarget = alternative && targetCategories.length === 0;
  const words = query.split(' ').filter((word) => word.length > 2 && !stopWords.has(word));

  const matches = needsAlternativeTarget ? [] : tools.map((tool) => {
    const searchableWords = new Set(normalizeRETQuery(tool.name + ' ' + description(tool)).split(' '));
    const overlap = words.filter((word) => searchableWords.has(word)).length;
    const liked = preferences.likedCategories.includes(tool.category) ? 1.5 : 0;
    const avoided = preferences.avoidedCategories.includes(tool.category) ? 2.5 : 0;
    const likedTool = preferences.likedTools.includes(tool.name) ? 2 : 0;
    const dislikedTool = preferences.dislikedTools.includes(tool.name) ? 3 : 0;
    const categoryScore = targetCategories.includes(tool.category) ? 4 : 0;
    const priceScore = freeOnly && tool.pricing === 'free' ? 4 : freeOnly && tool.pricing === 'freemium' ? 2 : 0;
    return { tool, overlap, score: overlap + categoryScore + priceScore + liked + likedTool - avoided - dislikedTool };
  }).filter(({ tool, overlap }) => {
    if (alternative && sourceTool?.name === tool.name) return false;
    if (targetCategories.length && !targetCategories.includes(tool.category)) return false;
    if (freeOnly && tool.pricing === 'paid') return false;
    if (targetCategories.length) return true;
    return overlap > 0 || freeOnly;
  }).sort((a, b) => b.score - a.score || a.tool.name.localeCompare(b.tool.name))
    .slice(0, 3).map(({ tool }) => tool);

  const needsTask = !alternative && !freeOnly && categories.length === 0 && matches.length === 0;
  return { matches, freeOnly, alternative, needsTask, needsAlternativeTarget };
}

export function isRETCategory(value: unknown): value is Category {
  return typeof value === 'string' && Object.prototype.hasOwnProperty.call(categoryTerms, value);
}
