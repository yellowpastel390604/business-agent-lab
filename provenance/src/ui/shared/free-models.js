/** Live list of free OpenRouter models for the popup's model pickers, cached for an hour. */
const TTL_MS = 3600 * 1000;
const CACHE_KEY = 'freeModelsCache2';   // v2 entries carry descriptions
const DESCRIPTION_CHARS = 110;

/** OpenRouter descriptions run to paragraphs; the picker shows the first sentence. */
const firstSentence = text => (String(text || '').split(/(?<=[.!?])\s/)[0] || '').slice(0, DESCRIPTION_CHARS);

/** @returns {Promise<{ id: string, name: string, ctx: number, description: string }[]>} */
export async function freeModels() {
  const { [CACHE_KEY]: freeModelsCache } = await chrome.storage.local.get(CACHE_KEY);
  if (freeModelsCache && Date.now() - freeModelsCache.t < TTL_MS) return freeModelsCache.list;
  const res = await fetch('https://openrouter.ai/api/v1/models');
  if (!res.ok) throw new Error('HTTP ' + res.status);
  const { data } = await res.json();
  const list = data
    .filter(m => m.id.endsWith(':free') && Number(m.pricing?.prompt) === 0 &&
      Number(m.pricing?.completion) === 0 && !/safety|guard/i.test(m.id))
    .map(m => ({ id: m.id, name: m.name || m.id, ctx: m.context_length, description: firstSentence(m.description) }));
  await chrome.storage.local.set({ [CACHE_KEY]: { t: Date.now(), list } });
  return list;
}
