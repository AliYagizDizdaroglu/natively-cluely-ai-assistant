// The registered flag detector and marker function (REGISTRATION section 0, Definitions). Pure, no network.
const P = `(?:^|[\\s("'/])`;                       // widened prefix (both conjuncts)
const LA = `(?=[\\s,.;:)"'/?!]|$)`;                // widened lookahead
export const CLI_A = new RegExp(`${P}--?[a-z][a-z0-9-]*${LA}`, 'm');
export const CLI_B = new RegExp(`${P}--[a-z]|${P}-[a-z]{1,4}\\b`, 'm');   // conjunct B: short-flag alternative -[a-z]{1,4}\b
export const cliFlag = (t) => CLI_A.test(t) && CLI_B.test(t);
export const backtick = (t) => /`/.test(t);
export const spelledFlag = (t) => /\b(?:double\s+(?:dash|hyphen)|(?:dash|hyphen|minus)[\s-]+(?:dash|hyphen|minus))\b|\b(?:dash|hyphen)[\s-]+[a-z]\b/i.test(t);
/** Flag form = cliFlag or backtick or spelledFlag, on the refiltered text. */
export const flagForm = (t) => cliFlag(t) || backtick(t) || spelledFlag(t);
/** D1's m(t): census marker regex after deleting every lowercase dunder. */
export const marker = (t) => /__\s*[A-Za-z]/.test(t);
export const m = (t) => marker(t.replace(/__[a-z][a-z0-9_]*__/g, ''));
export const hasWord = (t, w) => new RegExp(`\\b${w}\\b`, 'i').test(t);   // D3: whole word, case-insensitive
export const D3_WORDS = ['tar', 'unpack', 'archive'];

export const FLAG_HIT = ['reset dash dash hard', 'docker run dash d', 'use git reset --hard here', '(--hard)', '"--hard"', '--soft/--hard', '--hard?', '--hard!', 'double dash hard', 'dash-dash hard', 'hyphen-d', 'minus minus force', 'tar dash x f', 'ls -la', 'tar -xf', 'docker run -it', 'rm -rf', '(-rf)'];
export const FLAG_NOHIT = ['a dash of salt', 'dashboard', 'trade-off', '-5 degrees', 'well-known', 'unpack the archive with tar', 'a -nicely spaced aside'];
export const M_TRUE = ['__SPOKEN ANSWER__', '__S1Q05__', 'x __A y', '__\nA'];
export const M_FALSE = ['call __init__ here'];
