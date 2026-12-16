// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- mod kodu Signal'e ait değil

import { assert } from 'chai';

import {
  createBufferedLogStream,
  FLUSH_MS,
  MAX_BUFFER_CHARS,
} from '../../../mods/sync/logBuffer.std.ts';
import {
  formatBacklogAge,
  formatDuration,
  isBacklogStats,
  parseAppLoadedInfo,
} from '../../../mods/sync/stats.std.ts';

describe('mods/sync', () => {
  describe('parseAppLoadedInfo', () => {
    it('Signal yükünden istatistik üretir', () => {
      const stats = parseAppLoadedInfo(
        { processedCount: 3003, preloadTime: 500, connectTime: 300 },
        12_000,
        42
      );
      assert.deepEqual(stats, {
        count: 3003,
        totalMs: 12_000,
        processingMs: 11_200,
        at: 42,
      });
      assert.isTrue(isBacklogStats(stats));
    });

    it('geçersiz yükü reddeder', () => {
      assert.isUndefined(parseAppLoadedInfo(null, 1, 1));
      assert.isUndefined(parseAppLoadedInfo('x', 1, 1));
      assert.isUndefined(parseAppLoadedInfo({ processedCount: -1 }, 1, 1));
      assert.isUndefined(parseAppLoadedInfo({ processedCount: NaN }, 1, 1));
      assert.isUndefined(parseAppLoadedInfo({ processedCount: '5' }, 1, 1));
      assert.isFalse(isBacklogStats({ count: 1 }));
    });

    it('eksik süreleri sıfır sayar, negatife düşmez', () => {
      assert.strictEqual(
        parseAppLoadedInfo(
          { processedCount: 1, preloadTime: 9_000, connectTime: 'x' },
          1_000,
          0
        )?.processingMs,
        0
      );
    });
  });

  it('formatDuration', () => {
    assert.strictEqual(formatDuration(450), '450 ms');
    assert.strictEqual(formatDuration(12_340), '12,3 sn');
    assert.strictEqual(formatDuration(125_000), '2 dk 5 sn');
  });

  it('formatBacklogAge', () => {
    const now = 10 * 24 * 3600_000;
    assert.strictEqual(formatBacklogAge(undefined, now), 'Mesajlar alınıyor…');
    assert.match(formatBacklogAge(now - 5_000, now), /son mesajlar/);
    assert.match(formatBacklogAge(now - 5 * 60_000, now), /5 dk/);
    assert.match(formatBacklogAge(now - 3 * 3600_000, now), /3 sa/);
    assert.match(formatBacklogAge(now - 7 * 24 * 3600_000, now), /7 gün/);
  });

  describe('createBufferedLogStream', () => {
    function setup(buffering: boolean) {
      const written = new Array<string>();
      const timers = new Array<() => void>();
      let active = buffering;
      const stream = createBufferedLogStream(
        { write: msg => written.push(msg) },
        () => active,
        (fn, ms) => {
          assert.strictEqual(ms, FLUSH_MS);
          timers.push(fn);
        }
      );
      return {
        stream,
        written,
        timers,
        setActive: (v: boolean) => {
          active = v;
        },
      };
    }

    it('kapalıyken her satırı hemen yazar', () => {
      const { stream, written, timers } = setup(false);
      stream.write('a\n');
      stream.write('b\n');
      assert.deepEqual(written, ['a\n', 'b\n']);
      assert.lengthOf(timers, 0);
    });

    it('açıkken satırları sırayla tek parça yazar', () => {
      const { stream, written, timers } = setup(true);
      stream.write('a\n');
      stream.write('b\n');
      assert.deepEqual(written, []);
      assert.lengthOf(timers, 1);
      timers[0]?.();
      assert.deepEqual(written, ['a\nb\n']);
    });

    it('backlog bitince bekleyenleri önce yazar, sıra bozulmaz', () => {
      const { stream, written, setActive } = setup(true);
      stream.write('a\n');
      setActive(false);
      stream.write('b\n');
      assert.deepEqual(written, ['a\n', 'b\n']);
    });

    it('tampon dolunca beklemeden yazar; flush boşken bir şey yazmaz', () => {
      const { stream, written } = setup(true);
      stream.write('x'.repeat(MAX_BUFFER_CHARS));
      assert.lengthOf(written, 1);
      stream.flush();
      assert.lengthOf(written, 1);
    });
  });
});
