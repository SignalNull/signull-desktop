// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- mod kodu Signal'e ait değil

import { assert } from 'chai';

import type { AttachmentType } from '../../../types/Attachment.std.ts';
import { IMAGE_PNG } from '../../../types/MIME.std.ts';
import {
  EXTENDED_PLAYBACK_RATES,
  ZOOM_IDENTITY,
  ZOOM_MAX,
  applyImageTarget,
  hasExifGps,
  isGif,
  nextPlaybackRate,
  parseSlideshowInterval,
  parseVideoRate,
  planBulkSave,
  recordingConstraints,
  sanitizeFileName,
  selectionToImageRect,
  signalStripsExif,
  zoomAt,
} from '../../../mods/media/media.std.ts';

/** IFD0'da verilen etiketlerle en küçük EXIF APP1'li JPEG baş kısmı. */
function jpegWithExifTags(
  tags: ReadonlyArray<number>,
  littleEndian: boolean
): Uint8Array<ArrayBuffer> {
  const tiff = new Uint8Array(8 + 2 + tags.length * 12 + 4);
  const view = new DataView(tiff.buffer);
  view.setUint16(0, littleEndian ? 0x4949 : 0x4d4d);
  view.setUint16(2, 42, littleEndian);
  view.setUint32(4, 8, littleEndian);
  view.setUint16(8, tags.length, littleEndian);
  tags.forEach((tag, n) => view.setUint16(10 + n * 12, tag, littleEndian));
  const exif = new Uint8Array([0x45, 0x78, 0x69, 0x66, 0, 0, ...tiff]);
  const len = exif.length + 2;
  return new Uint8Array([
    0xff,
    0xd8,
    0xff,
    0xe1,
    Math.floor(len / 256),
    len % 256,
    ...exif,
    0xff,
    0xd9,
  ]);
}

describe('mods/media', () => {
  it('oynatma hızları 0.5x-3x arasında döner', () => {
    const seen = new Set<number>();
    let rate = 1;
    EXTENDED_PLAYBACK_RATES.forEach(() => {
      rate = nextPlaybackRate(EXTENDED_PLAYBACK_RATES, rate);
      seen.add(rate);
    });
    assert.strictEqual(rate, 1);
    assert.strictEqual(Math.min(...seen), 0.5);
    assert.strictEqual(Math.max(...seen), 3);
    // Listede olmayan hız (ayar kapatılınca) başa döner
    assert.strictEqual(nextPlaybackRate([1, 1.5, 2, 0.5], 2.5), 1);
  });

  it('gürültü kısıtları: varsayılan dokunmaz', () => {
    assert.deepEqual(recordingConstraints('default'), {});
    assert.deepEqual(recordingConstraints('bozuk'), {});
    assert.deepEqual(recordingConstraints('off'), {
      noiseSuppression: false,
      echoCancellation: false,
      autoGainControl: false,
    });
    assert.isTrue(recordingConstraints('on').noiseSuppression);
  });

  it('görsel hedefi sadece küçültür ve aralığı doğrular', () => {
    const level = { maxDimensions: 1600, size: 1048576, thresholdSize: 209715 };
    assert.strictEqual(applyImageTarget(level, null), level);
    assert.strictEqual(applyImageTarget(level, 10), level);
    assert.strictEqual(applyImageTarget(level, 1.5), level);
    assert.deepEqual(applyImageTarget(level, 100), {
      maxDimensions: 1600,
      size: 102400,
      thresholdSize: 102400,
    });
    assert.deepEqual(applyImageTarget(level, 5000), level);
  });

  it('dosya adını temizler', () => {
    assert.strictEqual(sanitizeFileName('../../etc/passwd'), '_.._etc_passwd');
    assert.strictEqual(sanitizeFileName('..\\..\\win.ini'), '_.._win.ini');
    assert.strictEqual(sanitizeFileName('a.txt:gizli'), 'a.txt_gizli');
    assert.strictEqual(sanitizeFileName('C:\\x.png'), 'C__x.png');
    assert.strictEqual(sanitizeFileName('con.txt'), '_con.txt');
    assert.strictEqual(sanitizeFileName('evil\u202egnp.exe'), 'evil_gnp.exe');
    assert.strictEqual(sanitizeFileName('foto. '), 'foto');
    assert.isUndefined(sanitizeFileName('..'));
    assert.isUndefined(sanitizeFileName(undefined));
    const long = sanitizeFileName(`${'a'.repeat(300)}.jpeg`);
    assert.strictEqual(long?.length, 180);
    assert.isTrue(long?.endsWith('.jpeg'));
  });

  it('toplu kayıt planı indirilmemiş ve tehlikeli ekleri ayırır', () => {
    const base: AttachmentType = { contentType: IMAGE_PNG, size: 1 };
    const plan = planBulkSave([
      {
        attachment: { ...base, path: 'a', localKey: 'k', fileName: '../x.png' },
      },
      {
        attachment: { ...base, path: 'b', localKey: 'k', fileName: 'run.exe' },
      },
      { attachment: { ...base, fileName: 'yok.png' } },
      { attachment: { ...base, path: 'c', localKey: 'k' } },
    ]);
    assert.strictEqual(plan.notDownloaded, 1);
    assert.strictEqual(plan.dangerous, 1);
    assert.deepEqual(
      plan.attachments.map(a => a.fileName),
      ['_x.png', undefined]
    );
  });

  it('GIF imzasını tanır', () => {
    assert.isTrue(isGif(new TextEncoder().encode('GIF89a....')));
    assert.isTrue(isGif(new TextEncoder().encode('GIF87a')));
    assert.isFalse(isGif(new TextEncoder().encode('\x89PNG\r\n')));
    assert.isFalse(isGif(new Uint8Array()));
  });

  it('seçimi görüntü pikseline ölçekler ve kırpar', () => {
    const view = { width: 100, height: 50 };
    const image = { width: 200, height: 100 };
    assert.deepEqual(
      selectionToImageRect({ x: 60, y: 40 }, { x: 10, y: 10 }, view, image),
      { x: 20, y: 20, w: 100, h: 60 }
    );
    assert.deepEqual(
      selectionToImageRect({ x: -10, y: -10 }, { x: 500, y: 500 }, view, image),
      { x: 0, y: 0, w: 200, h: 100 }
    );
    assert.isUndefined(
      selectionToImageRect({ x: 5, y: 5 }, { x: 6, y: 6 }, view, image)
    );
  });

  it('imlece doğru yakınlaştırır, imleç altındaki nokta sabit kalır', () => {
    const z = zoomAt(ZOOM_IDENTITY, 2, 100, 50);
    assert.deepEqual(z, { scale: 2, x: -100, y: -50 });
    // Görsel noktası (100, 50) ekranda aynı yerde: x + scale * 100 = 100
    assert.strictEqual(z.x + z.scale * 100, 100);
    const z2 = zoomAt(z, 1.5, 10, 10);
    const px = (10 - z.x) / z.scale;
    assert.closeTo(z2.x + z2.scale * px, 10, 1e-9);
    assert.strictEqual(zoomAt(z, 100, 0, 0).scale, ZOOM_MAX);
    assert.deepEqual(zoomAt(z, 0.1, 0, 0), ZOOM_IDENTITY);
  });

  it('slayt aralığını ve video hızını doğrular', () => {
    assert.strictEqual(parseSlideshowInterval(5), 5);
    assert.strictEqual(parseSlideshowInterval(4), 3);
    assert.strictEqual(parseSlideshowInterval('5'), 3);
    assert.strictEqual(parseVideoRate(0.5), 0.5);
    assert.strictEqual(parseVideoRate(2), 2);
    assert.strictEqual(parseVideoRate(3), 1);
    assert.strictEqual(parseVideoRate(undefined), 1);
  });

  it('EXIF GPS işaretçisini bulur', () => {
    assert.isTrue(hasExifGps(jpegWithExifTags([0x010f, 0x8825], true)));
    assert.isTrue(hasExifGps(jpegWithExifTags([0x8825], false)));
    assert.isFalse(hasExifGps(jpegWithExifTags([0x010f, 0x0110], true)));
    assert.isFalse(hasExifGps(new Uint8Array([0xff, 0xd8, 0xff, 0xd9])));
    // Bozuk: sayaç dosya sonunu aşıyor
    const broken = jpegWithExifTags([0x010f], true);
    broken[6 + 6 + 8] = 0xff;
    assert.isFalse(hasExifGps(broken));
  });

  it("Signal'in EXIF sildiği türleri tanır", () => {
    assert.isTrue(signalStripsExif('image/jpeg', 'a.jpg'));
    assert.isTrue(signalStripsExif('image/png', 'a.png'));
    assert.isTrue(signalStripsExif('image/webp', 'a.webp'));
    assert.isTrue(signalStripsExif('', 'IMG_1.HEIC'));
    assert.isFalse(signalStripsExif('image/gif', 'a.gif'));
    assert.isFalse(signalStripsExif('image/tiff', 'a.tif'));
  });
});
