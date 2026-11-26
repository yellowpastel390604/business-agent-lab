/**
 * Verification: read the candidate pages, let the confirm model judge them against the claim, and check
 * its answer in code (the chosen candidate must exist, a quote must really be on the page, an unreadable
 * page can never yield "match", and a claim that drops the source's conditions is "distorted", not "match").
 */
import { chat, parseJson } from './llm/client.js';
import * as prompts from './prompts.js';
import { fetchPage } from './reader.js';
import { quoteInText } from './text.js';

const PAGE_CHARS_FOR_MODEL = 5000;
const POST_CONTEXT_CHARS = 800;
/** Dropped conditions named in the summary; the model may list a dozen, the reader needs the main ones. */
const CONDITIONS_SHOWN = 3;
export const VERDICTS = ['match', 'distorted', 'not_found', 'unclear'];

/**
 * @typedef {{ claim: string, verdict: string, outlet: string, title: string, url: string, date: string,
 *   quote: string, summary: string, external?: boolean,
 *   pages: { url: string, readable: boolean, status: number, error: string }[],
 *   unreadable?: boolean, needsTranslation?: boolean }} ClaimResult
 *   unreadable / needsTranslation are internal flags, removed by localize()
 */

/** Reads every candidate page; when the publisher blocks us, Naver's copy of the article is read instead. */
export async function readCandidates(candidates, domains) {
  return Promise.all(candidates.map(async c => {
    let page = await fetchPage(c.url, domains, { any: !!c.external });
    if (!page.ok && c.mirror) page = await fetchPage(c.mirror, ['naver.com']);
    return { ...c, page };
  }));
}

const TITLE_SUFFIX = /\s+[-|ㅣ]\s+([^-|ㅣ]+)$/;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * The headline without the outlet name search engines append (" - 연합뉴스", " | Reuters").
 * Only a suffix that looks like a name is cut: one Korean word, or one that contains the outlet's
 * domain name. "Fed raises rates - what it means" keeps its ending.
 */
function withoutOutlet(title, outlet) {
  const suffix = title.match(TITLE_SUFFIX)?.[1].trim() || '';
  const domainName = outlet.replace(/^www\./, '').split('.')[0].toLowerCase();
  const isName = /^[가-힣]{2,8}$/.test(suffix) || (domainName.length > 2 && suffix.toLowerCase().replace(/\s/g, '').includes(domainName));
  return isName ? title.replace(TITLE_SUFFIX, '') : title;
}

/**
 * The candidates as the confirm model sees them: numbered, with page text or (if unreadable) the snippet.
 * Outlet names and trust labels are left out on purpose, so the verdict rests on what the article says,
 * not on which brand said it. Code adds the outlet back to the result.
 */
function describe(candidates) {
  return candidates.map((c, i) => {
    const body = c.page.ok
      ? `<page>\n${c.page.text.slice(0, PAGE_CHARS_FOR_MODEL)}\n</page>`
      : `<page unreadable="${c.page.error}">Only the search snippet is available: ${c.snippet}</page>`;
    return `[${i + 1}] ${c.date || 'undated'} | ${withoutOutlet(c.title, c.outlet)}\n${body}`;
  }).join('\n\n');
}

/**
 * The candidates in a pseudo-random order fixed by the claim text: models tend to favour the first
 * candidate, and ranking order would turn that into a bias. Same claim, same order, same verdict.
 */
function fixedShuffle(candidates, seedText) {
  let seed = 2166136261;                                   // FNV-1a hash of the claim
  for (const ch of seedText) seed = Math.imul(seed ^ ch.codePointAt(0), 16777619);
  const random = () => {                                   // mulberry32
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
  };
  const out = [...candidates];
  for (let i = out.length - 1; i > 0; i--) {             // Fisher-Yates
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/**
 * How well the source behind a result was checked, from facts code verified itself (no model call).
 * It rates the evidence, not the verdict. Five checks; level: high = 4-5 passed, medium = 2-3, low = 0-1.
 * null when there is no source. Corroboration counts only another outlet's readable article that names
 * the claim's numbers and matches at least half as strongly as the source.
 
 * @returns {{ level: 'high'|'medium'|'low', checks: Record<string, boolean> } | null}
 */
export function reliability(result, candidates) {
  const chosen = candidates.find(c => c.url === result.url);
  if (!chosen) return null;
  const dated = candidates.map(c => c.date || c.page.date).filter(d => ISO_DATE.test(d || '')).sort();
  const chosenDate = ISO_DATE.test(result.date || '') ? result.date : '';
  const checks = {
    quote: !!result.quote,                                        // the quote was found on the page
    readable: !!chosen.page.ok,                                   // the article itself was read
    listed: !result.external,                                     // the outlet is on the user's lists
    corroborated: candidates.some(c => c !== chosen && c.page.ok && c.outlet !== chosen.outlet &&
      c.exact !== false && (c.overlap ?? 0) >= (chosen.overlap ?? 0) / 2),
    earliest: !!chosenDate && chosenDate <= dated[0]              // no earlier report was found
  };
  const passed = Object.values(checks).filter(Boolean).length;
  return { level: passed >= 4 ? 'high' : passed >= 2 ? 'medium' : 'low', checks };
}

/**
 * The source's conditions on the claim, when the model says the claim drops them AND that this misleads, else [].
 * Both flags must agree: a claim that only leaves out details (who reported it, exact figures) stays a match.
 */
function droppedConditions(out) {
  if (out.claim_keeps_conditions !== false || out.misleading_without !== true || !Array.isArray(out.conditions)) return [];
  return out.conditions.map(c => String(c).trim().replace(/[.;\s]+$/, '')).filter(Boolean).slice(0, CONDITIONS_SHOWN);
}

/**
 * Asks the confirm model and turns its answer into a checked result.
 * @param {ClaimResult} base  the not-found result to build on
 * @param {{ noMatch: string }} notes
 * @returns {Promise<ClaimResult>}
 */
export async function confirm(settings, claim, postText, read, base, notes, stats) {
  const candidates = fixedShuffle(read, claim);
  const out = parseJson(await chat(settings, 'confirm', prompts.confirmSource(),
    `Claim: ${claim}\n\nPost context: <post>${postText.slice(0, POST_CONTEXT_CHARS)}</post>\n\nCandidates:\n${describe(candidates)}`,
    stats));

  let verdict = VERDICTS.includes(out.verdict) ? out.verdict : 'unclear';
  const chosen = Number.isInteger(out.best) ? candidates[out.best - 1] : undefined;
  if (!chosen) {
    // No candidate picked (or a made-up number): there is no source to show.
    return { ...base, verdict: verdict === 'not_found' ? 'not_found' : 'unclear',
      summary: String(out.summary || notes.noMatch), needsTranslation: !!out.summary };
  }

  let quote = '';
  let summary = String(out.summary || '');
  if (chosen.page.ok) {
    if (out.quote && quoteInText(String(out.quote), chosen.page.text)) quote = String(out.quote);
  } else if (verdict === 'match') {
    verdict = 'unclear';    // nothing was read, so nothing can be confirmed
  }
  const dropped = droppedConditions(out);
  if (verdict === 'match' && dropped.length) {
    // The source attaches limits the claim leaves out: "missing context" is a distortion, whatever the model chose.
    verdict = 'distorted';
    summary = `${summary} The claim leaves out these limits: ${dropped.join('; ')}.`.trim();
  }
  return {
    ...base, verdict, quote,
    outlet: chosen.outlet, title: chosen.title, url: chosen.url,
    date: chosen.date || chosen.page.date || '',
    summary,
    external: !!chosen.external,
    unreadable: !chosen.page.ok,
    needsTranslation: true
  };
}
