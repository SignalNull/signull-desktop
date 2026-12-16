// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- mod kodu Signal'e ait değil
// @ts-check
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import prettier from 'prettier';

// 238: Signal dosyalarındaki "MOD HOOK" satırlarını listeler ve yan paneldeki
// "Mod sağlığı" bölümü için ts/mods/core/hooks.generated.std.ts dosyasına yazar.
// prepare_mod_build.mjs ve update-mods.ps1 çağırır; elle: node scripts/list-mod-hooks.mjs

const OUT = fileURLToPath(
  new URL('../ts/mods/core/hooks.generated.std.ts', import.meta.url)
);
const ROOT = fileURLToPath(new URL('..', import.meta.url));

/** @param {string} line `dosya:satır:metin` */
function parseLine(line) {
  const match = /^([^:]+):(\d+):(.*)$/.exec(line);
  if (!match) {
    return undefined;
  }
  const file = match[1] ?? '';
  const lineNo = match[2] ?? '0';
  const text = match[3] ?? '';
  const note = text
    .slice(text.indexOf('MOD HOOK'))
    .replace(/\*\/\s*\}?\s*$/, '')
    .replace(/^MOD HOOK:?\s*/, '')
    .trim();
  const group = /ts\/mods\/([a-z]+)\//.exec(text)?.[1] ?? 'core';
  return { file, line: Number(lineNo), group, note: note.slice(0, 160) };
}

let output;
try {
  output = execFileSync(
    'git',
    [
      'grep',
      '-n',
      '-I',
      'MOD HOOK',
      '--',
      '.',
      ':!ts/mods/**',
      ':!scripts/**',
      ':!*.md',
    ],
    { cwd: ROOT, encoding: 'utf8' }
  );
} catch (error) {
  // git yok (kaynak arşivinden build): mevcut dosya kalır.
  console.warn('list-mod-hooks: git grep çalışmadı, liste güncellenmedi');
  process.exit(0);
}

const hooks = output
  .split('\n')
  .filter(Boolean)
  .map(parseLine)
  .filter(Boolean)
  .sort((a, b) =>
    a && b ? a.file.localeCompare(b.file) || a.line - b.line : 0
  );

if (hooks.length === 0) {
  throw new Error(
    'list-mod-hooks: hiç MOD HOOK bulunamadı (kanca silindi mi?)'
  );
}

const source = `// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- mod kodu Signal'e ait değil

// Bu dosya scripts/list-mod-hooks.mjs ile üretilir, elle düzenleme.
export type ModHook = Readonly<{
  file: string;
  line: number;
  group: string;
  note: string;
}>;

export const MOD_HOOKS: ReadonlyArray<ModHook> = ${JSON.stringify(hooks)};
`;

const formatted = await prettier.format(source, {
  ...(await prettier.resolveConfig(OUT)),
  filepath: OUT,
});
fs.writeFileSync(OUT, formatted);
console.log(`list-mod-hooks: ${hooks.length} kanca yazıldı`);
