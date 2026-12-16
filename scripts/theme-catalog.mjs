// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- mod kodu Signal'e ait değil

// Signal Mod topluluk tema kataloğu aracı (Ed25519). Repo kökünden:
//
//   node --import=tsx scripts/theme-catalog.mjs keygen [--key <yol>]
//   node --import=tsx scripts/theme-catalog.mjs pubkey [--key <yol>]
//   node --import=tsx scripts/theme-catalog.mjs add <katalog.json> <tema.json> \
//        --url <adres> --version 1.0.0 [--id <id>] [--description <metin>] [--name <katalog adı>] \
//        [--publisher <yayıncı-anahtarı.pem>]
//   node --import=tsx scripts/theme-catalog.mjs sign <katalog.json> --out <imzali.json> [--key <yol>]
//   node --import=tsx scripts/theme-catalog.mjs verify <imzali.json> [--pub <base64>]
//
// Özel anahtar varsayılan olarak ~/.signal-mods/theme-catalog-ed25519.pem
// (repo dışında). Repoya ASLA ekleme; repo içinde tutacaksan .theme-catalog-keys/
// klasörünü kullan (.gitignore'da).
//
// Açık anahtarı uygulamaya sabitleme: `keygen` (veya `pubkey`) çıktısındaki
// base64 değeri ts/mods/themes.main.ts içindeki CATALOG_PUBLIC_KEYS dizisine
// ekle, uygulamayı yeniden derle. Uygulama sadece bu anahtarlardan biriyle
// imzalanmış kataloğu kabul eder.
//
// Yayıncı imzası: yayıncı kendi anahtarını `keygen --key <yayinci.pem>` ile
// üretir; `add --publisher <yayinci.pem>` girdiye yayıncının açık anahtarını ve
// tema kimliği + sürüm + SHA-256 üzerindeki imzasını ekler. Katalog imzası bu
// anahtarı onaylar; uygulama, kurulu temanın yayıncı anahtarı değişirse uyarır.

import {
  createPrivateKey,
  createPublicKey,
  generateKeyPairSync,
  sign,
} from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';

const DEFAULT_KEY = join(
  homedir(),
  '.signal-mods',
  'theme-catalog-ed25519.pem'
);
const modsDir = join(import.meta.dirname, '..', 'ts', 'mods');

const { positionals, values } = parseArgs({
  allowPositionals: true,
  options: {
    key: { type: 'string', default: DEFAULT_KEY },
    out: { type: 'string' },
    pub: { type: 'string' },
    url: { type: 'string' },
    version: { type: 'string' },
    id: { type: 'string' },
    description: { type: 'string' },
    name: { type: 'string' },
    publisher: { type: 'string' },
  },
});
const [command, ...args] = positionals;

function fail(message) {
  console.error(`hata: ${message}`);
  process.exit(1);
}

function rawPublicKey(keyObject) {
  // JWK "x" = ham 32 baytlık açık anahtar (base64url) -> base64
  const { x } = createPublicKey(keyObject).export({ format: 'jwk' });
  return Buffer.from(x, 'base64url').toString('base64');
}

function loadPrivateKey(path = values.key) {
  try {
    return createPrivateKey(readFileSync(path));
  } catch {
    return fail(`özel anahtar okunamadı: ${path} (önce keygen)`);
  }
}

const catalogModule = () =>
  import(pathToFileURL(join(modsDir, 'theme-catalog.node.ts')).href);
const themeModule = () =>
  import(pathToFileURL(join(modsDir, 'theme.std.ts')).href);

async function main() {
  switch (command) {
    case 'keygen': {
      const { privateKey } = generateKeyPairSync('ed25519');
      mkdirSync(dirname(values.key), { recursive: true });
      try {
        // wx: var olan anahtarın üstüne asla yazma.
        writeFileSync(
          values.key,
          privateKey.export({ format: 'pem', type: 'pkcs8' }),
          { flag: 'wx', mode: 0o600 }
        );
      } catch {
        return fail(`${values.key} zaten var; başka bir --key ver`);
      }
      console.log(`Özel anahtar: ${values.key}  (gizli tut, repoya ekleme)`);
      console.log(`Açık anahtar: ${rawPublicKey(privateKey)}`);
      console.log(
        'Bunu ts/mods/themes.main.ts -> CATALOG_PUBLIC_KEYS içine ekle.'
      );
      return undefined;
    }
    case 'pubkey':
      console.log(rawPublicKey(loadPrivateKey()));
      return undefined;
    case 'add': {
      const [catalogPath, themePath] = args;
      if (!catalogPath || !themePath || !values.url || !values.version) {
        return fail(
          'kullanım: add <katalog.json> <tema.json> --url <adres> --version x.y.z'
        );
      }
      const bytes = readFileSync(themePath);
      const { parseThemeJson } = await themeModule();
      const { catalogSchema, publisherMessage, sha256Hex } =
        await catalogModule();
      const parsed = parseThemeJson(bytes.toString('utf8'));
      if (!parsed.ok) {
        return fail(`${themePath}: ${parsed.error}`);
      }
      const { theme } = parsed;
      let catalog;
      try {
        catalog = JSON.parse(readFileSync(catalogPath, 'utf8'));
      } catch {
        catalog = {
          format: 1,
          name: values.name ?? 'Signal Mod temaları',
          themes: [],
        };
      }
      if (values.name) {
        catalog.name = values.name;
      }
      const id =
        values.id ??
        basename(themePath, '.json')
          .toLowerCase()
          .replace(/[^a-z0-9-]+/g, '-');
      const entry = {
        id,
        name: theme.name,
        author: theme.author ?? 'Bilinmiyor',
        version: values.version,
        ...(values.description ? { description: values.description } : {}),
        sha256: sha256Hex(bytes),
        url: values.url,
        preview: {
          ...(theme.light ? { light: theme.light } : {}),
          ...(theme.dark ? { dark: theme.dark } : {}),
        },
      };
      if (values.publisher) {
        const publisherKey = loadPrivateKey(values.publisher);
        entry.publisherKey = rawPublicKey(publisherKey);
        entry.publisherSignature = sign(
          null,
          publisherMessage(entry),
          publisherKey
        ).toString('base64');
      }
      catalog.themes = [...catalog.themes.filter(t => t.id !== id), entry];
      const result = catalogSchema.safeParse(catalog);
      if (!result.success) {
        const issue = result.error.issues[0];
        return fail(
          `katalog geçersiz: ${issue?.path.join('.')} ${issue?.message}`
        );
      }
      writeFileSync(catalogPath, `${JSON.stringify(catalog, null, 2)}\n`);
      console.log(`${id} ${values.version} eklendi (sha256 ${entry.sha256})`);
      return undefined;
    }
    case 'sign': {
      const [catalogPath] = args;
      if (!catalogPath || !values.out) {
        return fail('kullanım: sign <katalog.json> --out <imzali.json>');
      }
      const { catalogSchema } = await catalogModule();
      const catalog = catalogSchema.parse(
        JSON.parse(readFileSync(catalogPath, 'utf8'))
      );
      const payload = JSON.stringify(catalog);
      const signature = sign(
        null,
        Buffer.from(payload, 'utf8'),
        loadPrivateKey()
      );
      writeFileSync(
        values.out,
        `${JSON.stringify({ payload, signature: signature.toString('base64') })}\n`
      );
      console.log(`İmzalandı: ${values.out} (${catalog.themes.length} tema)`);
      return undefined;
    }
    case 'verify': {
      const [signedPath] = args;
      if (!signedPath) {
        return fail('kullanım: verify <imzali.json> [--pub <base64>]');
      }
      const keys = values.pub
        ? values.pub.split(',')
        : [rawPublicKey(loadPrivateKey())];
      const { verifyCatalog, resolveThemeUrl, verifyThemeBytes } =
        await catalogModule();
      const catalog = verifyCatalog(readFileSync(signedPath), keys);
      const base = pathToFileURL(resolve(signedPath));
      for (const entry of catalog.themes) {
        const url = resolveThemeUrl(entry.url, base);
        let status = 'uzak (indirilmedi)';
        if (url.protocol === 'file:') {
          verifyThemeBytes(readFileSync(url), entry.sha256);
          status = 'yerel dosya, SHA-256 eşleşti';
        }
        const publisher = entry.publisherKey
          ? `yayıncı ${entry.publisherKey}`
          : 'yayıncı imzası yok';
        console.log(`${entry.id} ${entry.version}: ${status}; ${publisher}`);
      }
      console.log(`İmza geçerli: ${catalog.name}`);
      return undefined;
    }
    default:
      return fail('komut: keygen | pubkey | add | sign | verify');
  }
}

try {
  await main();
} catch (error) {
  fail(error instanceof Error ? error.message : String(error));
}
