// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- bağımsız mod
import { strict as assert } from 'node:assert';
import {
  cropFlight,
  farthestCorner,
  micStep,
  playerShown,
} from '../../../mods/appearance/motion.std.ts';

function parse(frame: { transform: string; clipPath: string }) {
  const [dx, dy, scale] = (frame.transform.match(/-?[\d.]+/g) ?? []).map(
    Number
  ) as [number, number, number];
  const [top, side, radius] = (frame.clipPath.match(/-?[\d.]+/g) ?? []).map(
    Number
  ) as [number, number, number];
  return { dx, dy, scale, top, side, radius };
}

describe('mods/appearance hareket', () => {
  it('kırpılmış küçük görselden tam görsele oran bozulmadan uçar', () => {
    // Dikey görsel kare kutuda: genişlik kaplar, üst/alt kırpılır.
    const tall = parse(
      cropFlight(
        { left: 100, top: 100, width: 200, height: 200 },
        { left: 400, top: 0, width: 50, height: 1000 },
        16
      ) ?? { transform: '', clipPath: '' }
    );
    assert.equal(tall.scale, 4);
    assert.equal(tall.side, 0);
    assert.equal(tall.top, 475); // (1000 - 200/4) / 2
    assert.equal(tall.radius, 4);
    assert.equal(tall.dx, 200 - 425);
    assert.equal(tall.dy, 200 - 500);

    // Yatay görsel: yükseklik kaplar, yanlar kırpılır.
    const wide = parse(
      cropFlight(
        { left: 0, top: 0, width: 300, height: 150 },
        { left: 0, top: 0, width: 1000, height: 50 }
      ) ?? { transform: '', clipPath: '' }
    );
    assert.equal(wide.scale, 3);
    assert.equal(wide.top, 0);
    assert.equal(wide.side, 450);

    // Lightbox'ta küçük kalan görsel: büyütmek yerine küçülerek gelir.
    const tiny = parse(
      cropFlight(
        { left: 0, top: 0, width: 200, height: 200 },
        { left: 0, top: 0, width: 400, height: 400 }
      ) ?? { transform: '', clipPath: '' }
    );
    assert.equal(tiny.scale, 0.5);
    assert.equal(tiny.side, 0);

    assert.equal(
      cropFlight(
        { left: 0, top: 0, width: 0, height: 10 },
        { left: 0, top: 0, width: 10, height: 10 }
      ),
      undefined
    );
  });

  it('kayıt jesti: yukarı kilitler, sola iptal eder', () => {
    assert.equal(micStep(0, 0), 'hold');
    assert.equal(micStep(10, 43), 'hold');
    assert.equal(micStep(5, 44), 'lock');
    assert.equal(micStep(90, 20), 'cancel');
    assert.equal(micStep(95, 120), 'lock');
    assert.equal(micStep(-200, 0), 'hold');
  });

  it('açılma yarıçapı en uzak köşeye ulaşır', () => {
    const box = { left: 10, top: 10, width: 100, height: 40 };
    assert.equal(farthestCorner(10, 10, box), Math.hypot(100, 40));
    assert.equal(farthestCorner(60, 30, box), Math.hypot(50, 20));
  });

  it('mini oynatıcı titremeden görünür/gizlenir', () => {
    assert.equal(playerShown(false, undefined), true);
    assert.equal(playerShown(false, 0), true);
    assert.equal(playerShown(true, 0.6), false);
    assert.equal(playerShown(true, 0.3), true);
    assert.equal(playerShown(false, 0.3), false);
  });
});
