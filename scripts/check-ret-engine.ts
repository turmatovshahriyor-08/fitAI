import assert from 'node:assert/strict';
import { tools } from '../src/data';
import { findRETMatches, normalizeRETQuery } from '../src/retEngine';

const preferences = {
  likedCategories: [],
  avoidedCategories: [],
  likedTools: [],
  dislikedTools: [],
};
const description = (tool: (typeof tools)[number]) => tool.desc;
const run = (query: string, actionId?: string) => findRETMatches({
  query, actionId, tools, description, preferences,
});

assert.equal(normalizeRETQuery('O‘qish uchun AI'), 'oqish uchun ai');

const uzFree = run('Menga bepul AI top');
assert.ok(uzFree.matches.length > 0, 'Uzbek free request should return matches');
assert.ok(uzFree.matches.every((tool) => tool.pricing !== 'paid'), 'free request must exclude paid tools');

const ruFree = run('Найди бесплатные AI инструменты');
assert.ok(ruFree.matches.length > 0, 'Russian free request should return matches');
assert.ok(ruFree.matches.every((tool) => tool.pricing !== 'paid'), 'Russian free request must exclude paid tools');

const video = run('Ish uchun video montaj AI kerak');
assert.ok(video.matches.length > 0, 'video request should return matches');
assert.ok(video.matches.every((tool) => tool.category === 'video'), 'video request must stay in the video category');

const chatAlternative = run('ChatGPT o‘rniga boshqa AI kerak');
assert.ok(chatAlternative.matches.length > 0, 'ChatGPT alternative request should return chat alternatives');
assert.ok(chatAlternative.matches.every((tool) => tool.category === 'chat'), 'ChatGPT alternatives must stay in the chat category');
assert.ok(chatAlternative.matches.every((tool) => tool.name !== 'ChatGPT'), 'the source tool must not recommend itself');

const unspecifiedAlternative = run('Find an alternative AI');
assert.equal(unspecifiedAlternative.needsAlternativeTarget, true, 'unspecified alternative request should ask for a target');
assert.equal(unspecifiedAlternative.matches.length, 0, 'unspecified alternative request must not return random tools');

const falseCategoryMatch = run('I need a webbing tool');
assert.equal(falseCategoryMatch.matches.length, 0, 'partial substring must not trigger the web category');
assert.equal(falseCategoryMatch.needsTask, true, 'unclear request should ask for a concrete task');

const genericModel = run('Which AI model is best?');
assert.ok(genericModel.matches.every((tool) => tool.category !== '3d'), 'generic model wording must not be mistaken for 3D');

const likedToolMatches = findRETMatches({
  query: 'video',
  tools,
  description,
  preferences: { ...preferences, likedTools: ['Kling AI'] },
});
assert.equal(likedToolMatches.matches[0]?.name, 'Kling AI', 'positive feedback should boost a liked tool');

const dislikedToolMatches = findRETMatches({
  query: 'video',
  tools,
  description,
  preferences: { ...preferences, dislikedTools: ['Kling AI'] },
});
assert.ok(!dislikedToolMatches.matches.some((tool) => tool.name === 'Kling AI'), 'negative feedback should suppress a disliked tool');

const likedCategoryMatches = findRETMatches({
  query: 'chat and video',
  tools,
  description,
  preferences: { ...preferences, likedCategories: ['video'] },
});
assert.ok(likedCategoryMatches.matches.every((tool) => tool.category === 'video'), 'liked category should influence mixed-category ranking');

const avoidedCategoryMatches = findRETMatches({
  query: 'chat and video',
  tools,
  description,
  preferences: { ...preferences, avoidedCategories: ['video'] },
});
assert.ok(avoidedCategoryMatches.matches.every((tool) => tool.category === 'chat'), 'disliked category should be down-ranked when another category matches');

console.log('RET engine checks passed: multilingual filters, category matching, alternatives, clarification and feedback preferences.');
