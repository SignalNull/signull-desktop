// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- mod kodu Signal'e ait değil

// Proxy adresi doğrulama (76). Signal'in createProxyAgent'ının desteklediği
// protokollerle sınırlı. Kimlik bilgisi içeren adresler reddedilir: mods.json
// düz metin olduğu için parola orada saklanamaz.
const PROTOCOLS = new Set([
  'http:',
  'https:',
  'socks:',
  'socks4:',
  'socks4a:',
  'socks5:',
  'socks5h:',
]);
const MAX_LENGTH = 512;

export type ProxyParseResult =
  | Readonly<{ ok: true; url: string }>
  | Readonly<{ ok: false; error: string }>;

export function parseProxyUrl(value: unknown): ProxyParseResult {
  if (typeof value !== 'string') {
    return { ok: false, error: 'Adres metin olmalı' };
  }
  const text = value.trim();
  if (text.length === 0 || text.length > MAX_LENGTH || /\s/.test(text)) {
    return { ok: false, error: 'Geçersiz adres' };
  }
  let url: URL;
  try {
    url = new URL(text);
  } catch {
    return { ok: false, error: 'Geçersiz adres' };
  }
  if (!PROTOCOLS.has(url.protocol)) {
    return {
      ok: false,
      error: 'Desteklenen protokoller: http, https, socks4, socks5',
    };
  }
  if (url.username || url.password) {
    return {
      ok: false,
      error: 'Kullanıcı adı/parola içeren proxy desteklenmiyor',
    };
  }
  if (!url.hostname || (url.pathname !== '' && url.pathname !== '/')) {
    return { ok: false, error: 'Adres sadece sunucu ve port içermeli' };
  }
  if (url.search || url.hash) {
    return { ok: false, error: 'Adres sadece sunucu ve port içermeli' };
  }
  return { ok: true, url: `${url.protocol}//${url.host}` };
}
