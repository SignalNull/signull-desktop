// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- mod kodu Signal'e ait değil

// 34. Kod bloğu sözdizimi renklendirme. Projede kurulu bir highlighter yok;
// bu, regex'siz, tek geçişli küçük bir tarayıcı: her karakter en fazla bir kez
// ilerletilir, yani süre girdiye doğrusal (ReDoS yok). Token metinleri
// birleşince girdinin aynısı çıkar; sadece görüntü değişir.

export type TokenType =
  | 'plain'
  | 'keyword'
  | 'literal'
  | 'string'
  | 'number'
  | 'comment'
  | 'variable'
  | 'fence';

export type Token = Readonly<{ type: TokenType; text: string }>;

export type Lang = 'js' | 'json' | 'python' | 'bash' | 'generic';

export const MAX_HIGHLIGHT_LENGTH = 20_000;

const ALIASES: Readonly<Record<string, Lang>> = {
  js: 'js',
  javascript: 'js',
  jsx: 'js',
  mjs: 'js',
  cjs: 'js',
  ts: 'js',
  typescript: 'js',
  tsx: 'js',
  json: 'json',
  py: 'python',
  python: 'python',
  sh: 'bash',
  bash: 'bash',
  shell: 'bash',
  zsh: 'bash',
};

export function resolveLang(name: string): Lang {
  return Object.hasOwn(ALIASES, name.toLowerCase())
    ? (ALIASES[name.toLowerCase()] ?? 'generic')
    : 'generic';
}

const words = (s: string) => new Set(s.split(' '));

const KEYWORDS: Readonly<Record<Lang, ReadonlySet<string>>> = {
  js: words(
    'as async await break case catch class const continue debugger default delete do else enum export extends finally for from function get if implements import in instanceof interface let new of private protected public readonly return set static super switch throw try type typeof var void while with yield'
  ),
  generic: words(
    'as async await break case catch class const continue def default do elif else enum export extends finally fn for from func function if import in interface let new package private public return static struct switch throw try type var while yield'
  ),
  json: words(''),
  python: words(
    'and as assert async await break class continue def del elif else except finally for from global if import in is lambda match nonlocal not or pass raise return try while with yield'
  ),
  bash: words(
    'case do done elif else esac export fi for function if in local return select then until while echo cd'
  ),
};

const LITERALS: Readonly<Record<Lang, ReadonlySet<string>>> = {
  js: words('true false null undefined NaN Infinity this'),
  generic: words('true false null nil None True False undefined this self'),
  json: words('true false null'),
  python: words('True False None self'),
  bash: words('true false'),
};

const isDigit = (c: string | undefined) =>
  c !== undefined && c >= '0' && c <= '9';
const isIdentStart = (c: string | undefined) =>
  c !== undefined &&
  ((c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || c === '_' || c === '$');
const isIdent = (c: string | undefined) => isIdentStart(c) || isDigit(c);
const isSpace = (c: string | undefined) =>
  c === ' ' || c === '\t' || c === '\n' || c === '\r';

export function tokenize(code: string, lang: Lang): Array<Token> {
  if (code.length > MAX_HIGHLIGHT_LENGTH) {
    return code ? [{ type: 'plain', text: code }] : [];
  }
  const tokens: Array<Token> = [];
  const n = code.length;
  let i = 0;
  let plainFrom = 0;

  const emit = (type: TokenType, end: number) => {
    if (plainFrom < i) {
      tokens.push({ type: 'plain', text: code.slice(plainFrom, i) });
    }
    tokens.push({ type, text: code.slice(i, end) });
    i = end;
    plainFrom = end;
  };

  // Kapanış tırnağına, (tek satırlıksa) satır sonuna veya metin sonuna kadar.
  const stringEnd = (
    quote: string,
    multiline: boolean,
    escapes: boolean
  ): number => {
    let j = i + quote.length;
    while (j < n) {
      if (escapes && code[j] === '\\') {
        j += 2;
      } else if (code.startsWith(quote, j)) {
        return j + quote.length;
      } else if (!multiline && code[j] === '\n') {
        return j;
      } else {
        j += 1;
      }
    }
    return n;
  };

  const cLike = lang === 'js' || lang === 'generic';
  const hashComments = lang === 'python' || lang === 'bash';

  while (i < n) {
    const c = code[i];
    const next = code[i + 1];

    if (
      (cLike && c === '/' && next === '/') ||
      (hashComments &&
        c === '#' &&
        (lang === 'python' || i === 0 || isSpace(code[i - 1])))
    ) {
      const end = code.indexOf('\n', i);
      emit('comment', end < 0 ? n : end);
      continue;
    }
    if (cLike && c === '/' && next === '*') {
      const end = code.indexOf('*/', i + 2);
      emit('comment', end < 0 ? n : end + 2);
      continue;
    }

    if (c === '"' || (c === "'" && lang !== 'json') || (c === '`' && cLike)) {
      if (lang === 'python' && code.startsWith(c.repeat(3), i)) {
        emit('string', stringEnd(c.repeat(3), true, true));
      } else if (lang === 'bash') {
        emit('string', stringEnd(c, true, c === '"'));
      } else {
        emit('string', stringEnd(c, c === '`', true));
      }
      continue;
    }

    if (
      isDigit(c) ||
      (c === '-' && lang === 'json' && isDigit(next)) ||
      (c === '.' && isDigit(next))
    ) {
      let j = i + 1;
      while (j < n && (isIdent(code[j]) || code[j] === '.')) {
        j += 1;
      }
      emit('number', j);
      continue;
    }

    if (lang === 'bash' && c === '$') {
      let j = i + 1;
      if (code[j] === '{') {
        // En fazla 64 karaktere bak: kapanmayan "${" dizileri karesel olmasın.
        let k = j + 1;
        while (k < n && k - j <= 64 && code[k] !== '}' && code[k] !== '\n') {
          k += 1;
        }
        j = code[k] === '}' ? k + 1 : j + 1;
      } else {
        while (j < n && isIdent(code[j]) && code[j] !== '$') {
          j += 1;
        }
      }
      if (j > i + 1) {
        emit('variable', j);
      } else {
        i += 1;
      }
      continue;
    }

    if (isIdentStart(c)) {
      let j = i + 1;
      while (j < n && isIdent(code[j])) {
        j += 1;
      }
      const word = code.slice(i, j);
      if (KEYWORDS[lang].has(word)) {
        emit('keyword', j);
      } else if (LITERALS[lang].has(word)) {
        emit('literal', j);
      } else {
        i = j; // düz kelime: plain akışında kalır
      }
      continue;
    }

    i += 1;
  }
  if (plainFrom < n) {
    tokens.push({ type: 'plain', text: code.slice(plainFrom) });
  }
  return tokens;
}

const FENCE = '```';

/**
 * Signal'in tek bir monospace düğümünü renklendirir. Düğüm ``` ile başlıyorsa
 * ilk satır dil adı olabilir (```py). Çit işaretleri "fence" olarak soluk basılır.
 */
export function highlightCodeNode(text: string): Array<Token> {
  let head = '';
  let body = text;
  let tail = '';
  let lang: Lang = 'generic';
  if (body.startsWith(FENCE)) {
    head = FENCE;
    body = body.slice(FENCE.length);
    const nl = body.indexOf('\n');
    const info = nl < 0 ? '' : body.slice(0, nl).trim();
    if (/^[A-Za-z0-9+#-]{1,16}$/.test(info)) {
      lang = resolveLang(info);
      head += body.slice(0, nl + 1);
      body = body.slice(nl + 1);
    }
  }
  if (body.endsWith(FENCE)) {
    tail = FENCE;
    body = body.slice(0, -FENCE.length);
  }
  const tokens: Array<Token> = [];
  if (head) {
    tokens.push({ type: 'fence', text: head });
  }
  tokens.push(...tokenize(body, lang));
  if (tail) {
    tokens.push({ type: 'fence', text: tail });
  }
  return tokens;
}
