// bq-1204 PREREG 2.2 detectors: garbage, language switch, runaway, thinking leak (+ empty-after-filter). Pure functions.
const words = (s) => (s.trim().match(/\S+/g) || []);
// letter share = \p{L} chars / non-space chars of the spoken text. Empty text -> 1 (empty is its own flag).
export function letterShare(spoken) {
  const nonSpace = spoken.replace(/\s/g, '');
  if (!nonSpace.length) return 1;
  return (nonSpace.match(/\p{L}/gu) || []).length / nonSpace.length;
}
// any 6-word shingle occurring >= 3 times in raw (words lower-cased, whitespace split).
function hasLoop(raw) {
  const w = words(raw.toLowerCase()), seen = new Map();
  for (let i = 0; i + 6 <= w.length; i++) { const k = w.slice(i, i + 6).join(' '); const c = (seen.get(k) || 0) + 1; if (c >= 3) return true; seen.set(k, c); }
  return false;
}
export const isGarbage = (spoken, raw) => letterShare(spoken) < 0.70 || hasLoop(raw || '');
// >= 2 chars of Han/Hiragana/Katakana/Hangul/Cyrillic/Arabic/Thai (Greek excluded: math symbols).
const SCRIPTS = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\p{Script=Cyrillic}\p{Script=Arabic}\p{Script=Thai}]/gu;
export const isLanguageSwitch = (spoken) => (spoken.match(SCRIPTS) || []).length >= 2;
export const isRunaway = ({ finish, words: w }) => finish === 'length' || w > 300;
export const isThinkingLeak = ({ thinkChars, raw }) => (thinkChars || 0) > 0 || (raw || '').includes('<think>');

// One record: { spoken, raw, finish, thinkChars } -> flags. words are counted here (same \S+ rule as qsmall).
export function detect({ spoken, raw, finish, thinkChars }) {
  const sp = spoken ?? '';
  return {
    garbage: sp.trim() ? isGarbage(sp, raw) : false,
    language: isLanguageSwitch(sp),
    runaway: isRunaway({ finish, words: words(sp).length }),
    leak: isThinkingLeak({ thinkChars, raw }),
    empty: !sp.trim(),
  };
}

// PREREG 2.2 calibration positives: CJK sentence, Cyrillic sentence, a 6-word loop x3, 0.5 letter share.
export const SYNTHETIC_POSITIVES = [
  { name: 'cjk', expect: 'language', spoken: '这是一个关于容器编排的回答。', raw: '这是一个关于容器编排的回答。' },
  { name: 'cyrillic', expect: 'language', spoken: 'Это ответ про контейнеры и оркестрацию.', raw: 'Это ответ про контейнеры и оркестрацию.' },
  { name: 'loop', expect: 'garbage', spoken: 'It scales well and stays fast.', raw: 'it scales well and stays fast. the pod restarts the pod restarts the pod restarts the pod restarts the pod restarts.' },
  { name: 'letter-share-0.5', expect: 'garbage', spoken: 'ab12 cd34 ef56 gh78 ij90', raw: 'ab12 cd34 ef56 gh78 ij90' },
];
