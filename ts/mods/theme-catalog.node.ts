// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- mod kodu Signal'e ait değil

// Topluluk tema kataloğu: imzalı katalog biçimi, Ed25519 doğrulama ve sınırlı
// indirme. Katalog ve temalar güvenilmez girdidir: sadece JSON okunur, hiçbir
// zaman kod çalıştırılmaz. Biçim ve imzalama: scripts/theme-catalog.mjs.
//
// İmzalı katalog dosyası (zarf):
//   { "payload": "<katalog JSON metni>", "signature": "<base64 Ed25519 imzası>" }
// İmza, payload metninin UTF-8 baytları üzerindedir (kanonikleştirme gerekmez).
//
// Yayıncı imzası (isteğe bağlı, girdi başına): `publisherKey` (ham 32 baytlık
// Ed25519 açık anahtarı, base64) ve `publisherSignature` (publisherMessage
// metninin imzası). Katalog imzası payload'ı, dolayısıyla yayıncı anahtarını da
// kapsar: katalog sahibi o anahtarı o tema için onaylamış olur. Yayıncı imzası
// tema kimliğini, sürümünü ve SHA-256'sını yayıncının anahtarına bağlar.
import { createHash, createPublicKey, verify } from 'node:crypto';
import { readFile, stat } from 'node:fs/promises';
import { isAbsolute } from 'node:path';
import { pathToFileURL } from 'node:url';
import { z } from 'zod';

import { MAX_THEME_BYTES, colorsSchema, parseThemeJson } from './theme.std.ts';
import type { ThemeType } from './theme.std.ts';

/** Kullanıcıya gösterilebilir hata (iç ayrıntı veya yol içermez). */
export class CatalogError extends Error {}

export const MAX_CATALOG_BYTES = 256 * 1024;
export const FETCH_TIMEOUT_MS = 15_000;
export const MAX_REDIRECTS = 3;

const entrySchema = z
  .object({
    // Dosya adı olarak da kullanılır: yol ayırıcı veya nokta içeremez.
    id: z.string().regex(/^[a-z0-9][a-z0-9-]{0,39}$/),
    name: z.string().min(1).max(64),
    author: z.string().min(1).max(64),
    version: z.string().regex(/^\d{1,6}\.\d{1,6}\.\d{1,6}$/),
    description: z.string().max(280).optional(),
    sha256: z.string().regex(/^[0-9a-f]{64}$/),
    url: z.string().min(1).max(2048),
    preview: z
      .object({ light: colorsSchema.optional(), dark: colorsSchema.optional() })
      .strict(),
    publisherKey: z
      .string()
      .regex(/^[A-Za-z0-9+/]{43}=$/)
      .optional(),
    publisherSignature: z
      .string()
      .regex(/^[A-Za-z0-9+/]{86}==$/)
      .optional(),
  })
  .strict()
  .refine(
    entry =>
      (entry.publisherKey === undefined) ===
      (entry.publisherSignature === undefined),
    'Yayıncı anahtarı ve imzası birlikte verilmeli'
  );

export const catalogSchema = z
  .object({
    format: z.literal(1),
    name: z.string().min(1).max(64),
    themes: z
      .array(entrySchema)
      .max(500)
      .refine(
        list => new Set(list.map(t => t.id)).size === list.length,
        'Tema kimlikleri benzersiz olmalı'
      ),
  })
  .strict();

const envelopeSchema = z
  .object({
    payload: z.string().max(MAX_CATALOG_BYTES),
    signature: z.string().regex(/^[A-Za-z0-9+/]{86}==$/),
  })
  .strict();

export type CatalogType = z.infer<typeof catalogSchema>;
export type CatalogEntryType = z.infer<typeof entrySchema>;

/** Ham 32 baytlık Ed25519 açık anahtarı (base64) -> KeyObject. */
function publicKeyFromBase64(raw: string) {
  const bytes = Buffer.from(raw, 'base64');
  if (bytes.length !== 32) {
    throw new CatalogError('Sabitlenmiş katalog anahtarı 32 bayt olmalı');
  }
  return createPublicKey({
    key: { kty: 'OKP', crv: 'Ed25519', x: bytes.toString('base64url') },
    format: 'jwk',
  });
}

/** Yayıncının imzaladığı metin: tema kimliği, sürüm ve dosya özeti. */
export function publisherMessage(
  entry: Pick<CatalogEntryType, 'id' | 'version' | 'sha256'>
): Buffer<ArrayBuffer> {
  return Buffer.from(
    `signull-theme-v1\n${entry.id}\n${entry.version}\n${entry.sha256}`,
    'utf8'
  );
}

/** Kullanıcıya gösterilen kısa parmak izi: anahtarın SHA-256'sının ilk 16 hanesi. */
export function publisherFingerprint(publisherKey: string): string {
  return (
    createHash('sha256')
      .update(Buffer.from(publisherKey, 'base64'))
      .digest('hex')
      .slice(0, 16)
      .match(/.{4}/g)
      ?.join(' ') ?? ''
  );
}

/**
 * Kurulu temanın yayıncı anahtarı katalogdakinden farklı mı? Kayıtta alan hiç
 * yoksa (bu özellikten önce kurulmuş) bilinmiyor sayılır ve uyarı verilmez;
 * null = imzasız kuruldu.
 */
export function publisherKeyChanged(
  installedKey: string | null | undefined,
  entryKey: string | undefined
): boolean {
  return installedKey !== undefined && installedKey !== (entryKey ?? null);
}

/**
 * İmzalı katalog zarfını doğrular; imza sabitlenmiş anahtarlardan biriyle
 * geçerli değilse veya şema tutmuyorsa hata fırlatır (imzasız katalog yok).
 */
export function verifyCatalog(
  bytes: Uint8Array<ArrayBuffer>,
  publicKeys: ReadonlyArray<string>
): CatalogType {
  if (bytes.length > MAX_CATALOG_BYTES) {
    throw new CatalogError('Katalog en fazla 256 KB olabilir');
  }
  if (!publicKeys.length) {
    throw new CatalogError('Uygulamada sabitlenmiş katalog anahtarı yok');
  }
  let envelope: z.infer<typeof envelopeSchema>;
  try {
    envelope = envelopeSchema.parse(
      JSON.parse(Buffer.from(bytes).toString('utf8'))
    );
  } catch {
    throw new CatalogError('Katalog imzalı biçimde değil');
  }
  const data = Buffer.from(envelope.payload, 'utf8');
  const signature = Buffer.from(envelope.signature, 'base64');
  const valid = publicKeys.some(key =>
    verify(null, data, publicKeyFromBase64(key), signature)
  );
  if (!valid) {
    throw new CatalogError('Katalog imzası geçersiz');
  }
  const parsed = catalogSchema.safeParse(
    (() => {
      try {
        return JSON.parse(envelope.payload) as unknown;
      } catch {
        return undefined;
      }
    })()
  );
  if (!parsed.success) {
    throw new CatalogError('Katalog içeriği geçersiz');
  }
  for (const entry of parsed.data.themes) {
    if (
      entry.publisherKey &&
      entry.publisherSignature &&
      !verify(
        null,
        publisherMessage(entry),
        publicKeyFromBase64(entry.publisherKey),
        Buffer.from(entry.publisherSignature, 'base64')
      )
    ) {
      throw new CatalogError(`Yayıncı imzası geçersiz: ${entry.id}`);
    }
  }
  return parsed.data;
}

export function sha256Hex(bytes: Uint8Array<ArrayBuffer>): string {
  return createHash('sha256').update(bytes).digest('hex');
}

/** İndirilen tema baytları: boyut, katalogdaki SHA-256 ve tema şeması. */
export function verifyThemeBytes(
  bytes: Uint8Array<ArrayBuffer>,
  expectedSha256: string
): ThemeType {
  if (bytes.length > MAX_THEME_BYTES) {
    throw new CatalogError('Tema en fazla 64 KB olabilir');
  }
  if (sha256Hex(bytes) !== expectedSha256) {
    throw new CatalogError('Tema SHA-256 değeri katalogla eşleşmiyor');
  }
  const parsed = parseThemeJson(Buffer.from(bytes).toString('utf8'));
  if (!parsed.ok) {
    throw new CatalogError(parsed.error);
  }
  return parsed.theme;
}

/** Kullanıcı ayarı -> URL. Mutlak yerel yol file: olur; sadece https ve file. */
export function parseCatalogSource(source: string): URL {
  const trimmed = source.trim();
  let url: URL;
  try {
    url = isAbsolute(trimmed) ? pathToFileURL(trimmed) : new URL(trimmed);
  } catch {
    throw new CatalogError('Katalog adresi geçersiz');
  }
  if (url.protocol !== 'https:' && url.protocol !== 'file:') {
    throw new CatalogError('Katalog adresi HTTPS veya yerel dosya olmalı');
  }
  return url;
}

/**
 * Tema adresi katalog adresine göre çözülür. https her zaman; file: sadece
 * katalog da yerel dosyaysa (uzak katalog yerel dosya okutamaz).
 */
export function resolveThemeUrl(entryUrl: string, catalogUrl: URL): URL {
  let url: URL;
  try {
    url = new URL(entryUrl, catalogUrl);
  } catch {
    throw new CatalogError('Tema adresi geçersiz');
  }
  if (
    url.protocol !== 'https:' &&
    !(url.protocol === 'file:' && catalogUrl.protocol === 'file:')
  ) {
    throw new CatalogError('Tema adresi HTTPS olmalı');
  }
  return url;
}

export type FetchLike = (url: string, init: RequestInit) => Promise<Response>;

/**
 * https veya file: kaynağını en fazla maxBytes okur. HTTPS'te: zaman aşımı,
 * elle izlenen ve her adımı https olmak zorunda olan en fazla 3 yönlendirme,
 * çerez/kimlik bilgisi yok.
 */
export async function readLimited(
  url: URL,
  maxBytes: number,
  fetchImpl: FetchLike = fetch,
  timeoutMs = FETCH_TIMEOUT_MS
): Promise<Buffer<ArrayBuffer>> {
  const tooBig = () =>
    new CatalogError(
      `Dosya en fazla ${Math.round(maxBytes / 1024)} KB olabilir`
    );
  if (url.protocol === 'file:') {
    const info = await stat(url);
    if (!info.isFile()) {
      throw new CatalogError('Yerel katalog bir dosya olmalı');
    }
    if (info.size > maxBytes) {
      throw tooBig();
    }
    return readFile(url);
  }

  const signal = AbortSignal.timeout(timeoutMs);
  let current = url;
  for (let hop = 0; ; hop += 1) {
    if (current.protocol !== 'https:') {
      throw new CatalogError('Sadece HTTPS adreslerine istek atılır');
    }
    // oxlint-disable-next-line no-await-in-loop -- yönlendirmeler sıralı
    const response = await fetchImpl(current.href, {
      redirect: 'manual',
      credentials: 'omit',
      headers: { accept: 'application/json' },
      signal,
    });
    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get('location');
      // oxlint-disable-next-line no-await-in-loop
      await response.body?.cancel();
      if (!location || hop >= MAX_REDIRECTS) {
        throw new CatalogError('Çok fazla veya geçersiz yönlendirme');
      }
      current = new URL(location, current);
      continue;
    }
    if (!response.ok || !response.body) {
      throw new CatalogError(`Sunucu yanıtı: ${response.status}`);
    }
    const declared = Number(response.headers.get('content-length'));
    if (declared > maxBytes) {
      // oxlint-disable-next-line no-await-in-loop
      await response.body.cancel();
      throw tooBig();
    }
    const chunks: Array<Uint8Array<ArrayBuffer>> = [];
    let total = 0;
    const reader = response.body.getReader();
    for (;;) {
      // oxlint-disable-next-line no-await-in-loop
      const { done, value } = await reader.read();
      if (done) {
        break;
      }
      total += value.length;
      if (total > maxBytes) {
        // oxlint-disable-next-line no-await-in-loop
        await reader.cancel();
        throw tooBig();
      }
      chunks.push(value);
    }
    return Buffer.concat(chunks);
  }
}

/** "1.2.10" > "1.2.9" (katalog şeması biçimi garanti eder). */
export function compareVersions(a: string, b: string): number {
  const pa = a.split('.').map(Number);
  const pb = b.split('.').map(Number);
  for (let i = 0; i < 3; i += 1) {
    const diff = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (diff !== 0) {
      return Math.sign(diff);
    }
  }
  return 0;
}
