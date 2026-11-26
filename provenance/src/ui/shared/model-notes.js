/**
 * One-line Korean intros for the popup's model pickers.
 * Models this project has run get a hand-written note (what it is, its key strength from our own test
 * runs, the stages it suits). Any other free model gets a Korean line built from facts code knows: its
 * maker (from the id), its size (from the name) and how much text it reads at once. OpenRouter's own
 * descriptions are English, so they are not shown.
 */

/** @typedef {{ intro: string, strength: string, stages: string[] }} ModelNote */

/** @type {Record<string, ModelNote>} */
export const MODEL_NOTES = {
  'google/gemma-4-31b-it:free': {
    intro: '구글 젬마 4 31B',
    strength: '한국어 문장이 가장 깔끔하고 JSON 형식을 잘 지켜요',
    stages: ['extract', 'crawl', 'confirm', 'translate']
  },
  'google/gemma-4-26b-a4b-it:free': {
    intro: '구글 젬마 4 26B (전체 26B 중 한 번에 4B만 사용)',
    strength: '가볍고 빨라서 검색어 쓰기에 알맞아요',
    stages: ['extract', 'crawl']
  },
  'nvidia/nemotron-3.5-super-vl:free': {
    intro: '엔비디아 네모트론 3.5 슈퍼',
    strength: '구글 모델이 혼잡할 때 대신 쓰기 좋아요 (JSON을 가끔 틀려요)',
    stages: ['crawl', 'confirm']
  }
};

/** Model id prefix → maker name. Unknown prefixes are shown as they are. */
const MAKERS = {
  google: '구글', 'meta-llama': '메타', nvidia: '엔비디아', mistralai: '미스트랄', qwen: '알리바바(큐웬)',
  deepseek: '딥시크', openai: '오픈AI', 'z-ai': '즈푸', moonshotai: '문샷', microsoft: '마이크로소프트',
  minimax: '미니맥스', tngtech: 'TNG', cognitivecomputations: '코그니티브 컴퓨테이션스', nousresearch: '누스 리서치',
  baidu: '바이두', liquid: '리퀴드 AI', inclusionai: '앤트그룹(인클루전AI)', 'particle-ai': '파티클 AI', recursive: '리커시브'
};

const STAGE_NAMES = { extract: '주장 찾기', crawl: '크롤러', confirm: '판정', translate: '번역' };

/**
 * The text under a picker for model `id`.
 * @param {string} id
 * @param {{ ctx?: number, name?: string } | undefined} info  the model's entry in the live list
 */
export function modelNote(id, info) {
  const ctx = info?.ctx ? `문맥 ${Math.round(info.ctx / 1000)}K` : '';
  const note = MODEL_NOTES[id];
  if (note) {
    const fits = `어울리는 단계: ${note.stages.map(s => STAGE_NAMES[s]).join('·')}`;
    return [`${note.intro} — ${note.strength}`, [fits, ctx].filter(Boolean).join(' · ')].join('\n');
  }
  const prefix = id.split('/')[0];
  // "70B", or for mixture-of-experts ids like "550b-a55b": 550B in total, 55B active per word.
  const size = `${info?.name || ''} ${id}`.match(/(?<![\w.])(\d+(?:\.\d+)?)b(?:-a(\d+(?:\.\d+)?)b)?(?![a-z])/i);
  const sizeText = !size ? '' : size[2] ? `${size[1]}B(한 번에 ${size[2]}B 사용) ` : `${size[1]}B `;
  const intro = `${MAKERS[prefix] || prefix}에서 만든 ${sizeText}무료 모델이에요`;
  return [intro, [strengthFromSize(info), ctx].filter(Boolean).join(' · ')].filter(Boolean).join('\n');
}

/** A key strength every model has a fact for: how much text it can read at once. */
function strengthFromSize(info) {
  if (!info?.ctx) return '';
  if (info.ctx >= 128_000) return '강점: 긴 기사도 한 번에 읽어요';
  if (info.ctx >= 32_000) return '강점: 보통 길이 기사에 알맞아요';
  return '주의: 짧은 글에만 알맞아요';
}
