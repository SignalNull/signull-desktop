// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- mod kodu Signal'e ait değil
// oxlint-disable signal-desktop/enforce-file-suffix -- IPC köprüsü (settings.sandbox.ts) bilinçli

// 130: eklenen fotoğrafta EXIF konum verisi varsa göndermeden önce bilgi.
// Signal desteklenen görselleri (GIF hariç) ve HEIC'i canvas üzerinden yeniden
// kodlar, EXIF silinir (bkz. signalStripsExif). Bu türlerde "gönderilmeyecek"
// bilgisi, diğerlerinde (ör. TIFF, dosya olarak gider) uyarı gösterilir.
import type { Mod } from '../runner.std.ts';
import { getModSetting } from '../settings.sandbox.ts';
import { SETTINGS, hasExifGps, signalStripsExif } from './media.std.ts';

const MAX_SCAN_BYTES = 64 * 1024 * 1024;
const NOTE_MS = 8000;

let note: HTMLElement | undefined;
let noteTimer: ReturnType<typeof setTimeout> | undefined;

function showNote(text: string, warning: boolean): void {
  if (!note) {
    note = document.createElement('p');
    note.setAttribute('role', 'status');
    document.body.append(note);
  }
  note.className = warning
    ? 'ModsMedia__Note ModsMedia__Note--warning'
    : 'ModsMedia__Note';
  note.textContent = text;
  clearTimeout(noteTimer);
  noteTimer = setTimeout(() => {
    note?.remove();
    note = undefined;
  }, NOTE_MS);
}

async function inspect(files: ReadonlyArray<File>): Promise<void> {
  if (!getModSetting(SETTINGS.exifInfo, false)) {
    return;
  }
  const withGps: Array<File> = [];
  for (const file of files) {
    if (
      file.size > MAX_SCAN_BYTES ||
      (!file.type.startsWith('image/') &&
        !signalStripsExif(file.type, file.name))
    ) {
      continue;
    }
    // Sırayla: büyük dosyaları aynı anda belleğe almamak için.
    // oxlint-disable-next-line no-await-in-loop
    const bytes = new Uint8Array(await file.arrayBuffer());
    if (hasExifGps(bytes)) {
      withGps.push(file);
    }
  }
  if (withGps.length === 0) {
    return;
  }
  const kept = withGps.filter(f => !signalStripsExif(f.type, f.name));
  if (kept.length > 0) {
    showNote(
      `Uyarı: ${kept.length} dosyada konum verisi var ve Signal bu türü olduğu gibi gönderir. Göndermek istemiyorsan eki kaldır.`,
      true
    );
    return;
  }
  showNote(
    'Fotoğrafta konum verisi var. Signal göndermeden önce EXIF bilgisini siler, konum verisi gönderilmeyecek.',
    false
  );
}

function filesOf(list: FileList | null | undefined): ReadonlyArray<File> {
  return list ? Array.from(list) : [];
}

export const exifMod: Mod = {
  id: 'media.exif',
  start() {
    document.addEventListener(
      'change',
      e => {
        if (e.target instanceof HTMLInputElement && e.target.type === 'file') {
          void inspect(filesOf(e.target.files));
        }
      },
      true
    );
    document.addEventListener(
      'drop',
      e => {
        void inspect(filesOf(e.dataTransfer?.files));
      },
      true
    );
    document.addEventListener(
      'paste',
      e => {
        void inspect(filesOf(e.clipboardData?.files));
      },
      true
    );
  },
};
