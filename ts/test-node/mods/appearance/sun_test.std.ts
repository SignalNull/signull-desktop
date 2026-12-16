// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- mod kodu Signal'e ait değil

import { assert } from 'chai';

import {
  getSunTimes,
  getWarmth,
  readSunLocation,
} from '../../../mods/appearance/sun.std.ts';

const MINUTE = 60000;

function assertNear(actual: number, hhmmUtc: string, day: number): void {
  const [h, m] = hhmmUtc.split(':').map(Number) as [number, number];
  const expected = day + (h * 60 + m) * MINUTE;
  assert.isAtMost(
    Math.abs(actual - expected),
    3 * MINUTE,
    new Date(actual).toISOString() + ' ~ ' + hhmmUtc
  );
}

describe('mods/appearance sun (NOAA)', () => {
  // Beklenen değerler: yayımlanmış gün doğumu/batımı tabloları (UTC'ye çevrilmiş).
  const cases = [
    // Londra 21 Haziran 2024: 04:43 / 21:21 BST
    ['Londra', Date.UTC(2024, 5, 21), 51.5074, -0.1278, '03:43', '20:21'],
    // New York 21 Aralık 2024: 07:16 / 16:32 EST
    ['New York', Date.UTC(2024, 11, 21), 40.7128, -74.006, '12:16', '21:32'],
    // İstanbul 21 Haziran 2024: 05:32 / 20:39 TRT
    ['İstanbul', Date.UTC(2024, 5, 21), 41.0082, 28.9784, '02:32', '17:39'],
  ] as const;
  for (const [name, day, lat, lon, rise, set] of cases) {
    it(name, () => {
      const times = getSunTimes(new Date(day + 12 * 60 * MINUTE), { lat, lon });
      assert.strictEqual(times.kind, 'normal');
      if (times.kind !== 'normal') return;
      assertNear(times.sunrise, rise, day);
      assertNear(times.sunset, set, day);
    });
  }

  it('kutup gecesi ve gündüzü', () => {
    const tromso = { lat: 69.65, lon: 18.96 };
    assert.strictEqual(
      getSunTimes(new Date(Date.UTC(2024, 11, 21, 10)), tromso).kind,
      'polar-night'
    );
    assert.strictEqual(
      getSunTimes(new Date(Date.UTC(2024, 5, 21, 10)), tromso).kind,
      'polar-day'
    );
    assert.strictEqual(
      getWarmth(new Date(Date.UTC(2024, 11, 21, 10)), tromso),
      1
    );
    assert.strictEqual(
      getWarmth(new Date(Date.UTC(2024, 5, 21, 23)), tromso),
      0
    );
  });

  it('ısınma konuma göre değişir', () => {
    const istanbul = { lat: 41.0082, lon: 28.9784 };
    const day = Date.UTC(2024, 11, 21);
    // Öğle: gündüz
    assert.strictEqual(
      getWarmth(new Date(day + 10 * 60 * MINUTE), istanbul),
      0
    );
    // Gün batımı 14:38 UTC; bir saat sonrası tam sıcak
    assert.strictEqual(
      getWarmth(new Date(day + 16 * 60 * MINUTE), istanbul),
      1
    );
    const dusk = getWarmth(new Date(day + 14 * 60 * MINUTE), istanbul);
    assert.isAbove(dusk, 0.3);
    assert.isBelow(dusk, 1);
    // Gece yarısından sonra, gün doğumundan önce
    assert.strictEqual(getWarmth(new Date(day + 2 * 60 * MINUTE), istanbul), 1);
  });

  it('konum yoksa yerel saat kuralı', () => {
    assert.strictEqual(getWarmth(new Date(2024, 0, 1, 12), undefined), 0);
    assert.strictEqual(getWarmth(new Date(2024, 0, 1, 20), undefined), 1);
    assert.closeTo(
      getWarmth(new Date(2024, 0, 1, 17, 30), undefined),
      0.5,
      1e-9
    );
  });

  it('konum doğrulama', () => {
    assert.deepEqual(readSunLocation({ lat: 41, lon: 29 }), {
      lat: 41,
      lon: 29,
    });
    assert.isUndefined(readSunLocation({ lat: 91, lon: 0 }));
    assert.isUndefined(readSunLocation({ lat: 0, lon: Number.NaN }));
    assert.isUndefined(readSunLocation(null));
    assert.isUndefined(readSunLocation('41,29'));
  });
});
