/**
 * One-line Korean intros for the popup's model pickers.
 * Models this project has run get a hand-written note (what it is, its key strength from our own test
 * runs, the stages it suits); any other free model falls back to OpenRouter's own description.
 */

/** @typedef {{ intro: string, strength: string, stages: string[] }} ModelNote */

/** @type {Record<string, ModelNote>} */
export const MODEL_NOTES = {
  'google/gemma-4-31b-it:free': {
    intro: 'Google Gemma 4 31B',
    strength: '한국어 문장이 가장 깔끔하고 JSON 형식을 잘 지켜요',
    stages: ['extract', 'crawl', 'confirm', 'translate']
  },
  'google/gemma-4-26b-a4b-it:free': {
    intro: 'Google Gemma 4 26B (MoE, 한 번에 4B만 사용)',
    strength: '가볍고 빨라서 검색어 쓰기에 알맞아요',
    stages: ['extract', 'crawl']
  },
  'nvidia/nemotron-3.5-super-vl:free': {
    intro: 'NVIDIA Nemotron 3.5 Super',
    strength: 'Google 모델이 혼잡할 때 대신 쓰기 좋아요 (JSON을 가끔 틀려요)',
    stages: ['crawl', 'confirm']
  }
};

const STAGE_NAMES = { extract: '주장 찾기', crawl: '크롤러', confirm: '판정', translate: '번역' };

/**
 * The text under a picker for model `id`.
 * @param {string} id
 * @param {{ ctx?: number, description?: string } | undefined} info  the model's entry in the live list
 */
export function modelNote(id, info) {
  const ctx = info?.ctx ? `문맥 ${Math.round(info.ctx / 1000)}K` : '';
  const note = MODEL_NOTES[id];
  if (note) {
    const fits = `어울리는 단계: ${note.stages.map(s => STAGE_NAMES[s]).join('·')}`;
    return [`${note.intro} — ${note.strength}`, [fits, ctx].filter(Boolean).join(' · ')].join('\n');
  }
  return [info?.description || '설명이 없는 무료 모델이에요', [strengthFromSize(info), ctx].filter(Boolean).join(' · ')]
    .filter(Boolean).join('\n');
}

/** A key strength every model has a fact for: how much text it can read at once. */
function strengthFromSize(info) {
  if (!info?.ctx) return '';
  if (info.ctx >= 128_000) return '강점: 긴 기사도 한 번에 읽어요';
  if (info.ctx >= 32_000) return '강점: 보통 길이 기사에 알맞아요';
  return '주의: 짧은 글에만 알맞아요';
}
