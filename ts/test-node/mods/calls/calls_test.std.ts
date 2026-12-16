// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- mod kodu Signal'e ait değil

import { assert } from 'chai';

import {
  INITIAL_GATE,
  isGateThreshold,
  isValidPttKey,
  pttKeyLabel,
  stepGate,
  stepPtt,
} from '../../../mods/calls/calls.std.ts';
import {
  computeCallStats,
  formatDuration,
  formatPercent,
} from '../../../mods/calls/stats.std.ts';
import {
  CallDirection,
  CallMode,
  CallType,
  DirectCallStatus,
  GroupCallStatus,
} from '../../../types/CallDisposition.std.ts';
import type { CallStatus } from '../../../types/CallDisposition.std.ts';

function call(
  peerId: string,
  type: CallType,
  direction: CallDirection,
  status: CallStatus,
  endedTimestamp: number | null = null
) {
  return {
    peerId,
    mode: type === CallType.Group ? CallMode.Group : CallMode.Direct,
    type,
    direction,
    status,
    timestamp: 1_000,
    endedTimestamp,
  };
}

describe('mods/calls', () => {
  describe('computeCallStats (147)', () => {
    it('türlere, yönlere ve kişilere göre sayar', () => {
      const stats = computeCallStats([
        call(
          'a',
          CallType.Audio,
          CallDirection.Incoming,
          DirectCallStatus.Accepted,
          61_000
        ),
        call(
          'a',
          CallType.Audio,
          CallDirection.Incoming,
          DirectCallStatus.Missed
        ),
        call(
          'a',
          CallType.Video,
          CallDirection.Outgoing,
          DirectCallStatus.Declined
        ),
        call(
          'b',
          CallType.Audio,
          CallDirection.Incoming,
          DirectCallStatus.MissedNotificationProfile
        ),
        call(
          'g',
          CallType.Group,
          CallDirection.Incoming,
          GroupCallStatus.Joined
        ),
        // Sayılmayanlar: silinmiş ve sürmekte olan.
        call(
          'a',
          CallType.Audio,
          CallDirection.Incoming,
          DirectCallStatus.Deleted
        ),
        call(
          'b',
          CallType.Audio,
          CallDirection.Incoming,
          DirectCallStatus.Pending
        ),
      ]);
      assert.equal(stats.total, 5);
      assert.equal(stats.audio, 3);
      assert.equal(stats.video, 1);
      assert.equal(stats.group, 1);
      assert.equal(stats.incoming, 4);
      assert.equal(stats.outgoing, 1);
      assert.equal(stats.missed, 2);
      assert.equal(stats.missedRate, 0.5);
      assert.equal(stats.durationMs, 60_000);
      assert.equal(stats.knownDurationCount, 1);
      assert.deepEqual(stats.perPeer[0], {
        peerId: 'a',
        total: 3,
        missed: 1,
        durationMs: 60_000,
      });
      assert.deepEqual(
        stats.perPeer.map(p => p.peerId),
        ['a', 'b', 'g']
      );
    });

    it('boş geçmiş ve gelen arama yokken oran 0', () => {
      assert.equal(computeCallStats([]).missedRate, 0);
      const outgoingOnly = computeCallStats([
        call(
          'a',
          CallType.Audio,
          CallDirection.Outgoing,
          DirectCallStatus.Missed
        ),
      ]);
      assert.equal(outgoingOnly.missed, 0);
      assert.equal(outgoingOnly.missedRate, 0);
    });

    it('biçimlendirme', () => {
      assert.equal(formatDuration(45_000), '45 sn');
      assert.equal(formatDuration(5 * 60_000), '5 dk');
      assert.equal(formatDuration(125 * 60_000), '2 sa 5 dk');
      assert.equal(formatPercent(1 / 3), '%33');
    });
  });

  describe('stepPtt (149)', () => {
    const key = 'F8';

    it('basınca açar, bırakınca kapatır, tekrarı yok sayar', () => {
      const down = stepPtt(
        false,
        { type: 'keydown', code: key, editable: false },
        key
      );
      assert.deepEqual(down, { held: true, action: 'unmute' });
      const repeat = stepPtt(
        true,
        { type: 'keydown', code: key, editable: false },
        key
      );
      assert.deepEqual(repeat, { held: true, action: null });
      const up = stepPtt(true, { type: 'keyup', code: key }, key);
      assert.deepEqual(up, { held: false, action: 'mute' });
    });

    it('pencere odağı gidince basılıysa kapatır', () => {
      assert.deepEqual(stepPtt(true, { type: 'blur' }, key), {
        held: false,
        action: 'mute',
      });
      assert.deepEqual(stepPtt(false, { type: 'blur' }, key), {
        held: false,
        action: null,
      });
    });

    it('başka tuşu ve yazı alanını yok sayar', () => {
      assert.isNull(
        stepPtt(false, { type: 'keydown', code: 'KeyA', editable: false }, key)
          .action
      );
      assert.isNull(
        stepPtt(false, { type: 'keydown', code: key, editable: true }, key)
          .action
      );
      assert.isNull(stepPtt(false, { type: 'keyup', code: key }, key).action);
    });

    it('tuş doğrulama ve etiket', () => {
      assert.isTrue(isValidPttKey('F8'));
      assert.isTrue(isValidPttKey('KeyV'));
      assert.isFalse(isValidPttKey('Escape'));
      assert.isFalse(isValidPttKey('ShiftLeft'));
      assert.isFalse(isValidPttKey('<script>'));
      assert.isFalse(isValidPttKey(42));
      assert.equal(pttKeyLabel('KeyV'), 'V');
      assert.equal(pttKeyLabel('Digit3'), '3');
      assert.equal(pttKeyLabel('Space'), 'Boşluk');
      assert.equal(pttKeyLabel('F8'), 'F8');
    });
  });

  describe('stepGate (158)', () => {
    const hold = 10_000;

    it('eşiğin altında süre dolunca önerir, konuşma sıfırlar', () => {
      let s = stepGate(
        INITIAL_GATE,
        { now: 0, level: 0.25, micOn: true },
        0.5,
        hold
      );
      assert.isFalse(s.show);
      s = stepGate(s, { now: 9_999, level: 0, micOn: true }, 0.5, hold);
      assert.isFalse(s.show);
      s = stepGate(s, { now: 10_000, level: 0, micOn: true }, 0.5, hold);
      assert.isTrue(s.show);
      s = stepGate(s, { now: 10_500, level: 0.5, micOn: true }, 0.5, hold);
      assert.isFalse(s.show);
      assert.isNull(s.quietSince);
    });

    it('"şimdi değil" denince konuşmaya kadar tekrar önermez; mikrofon kapalıysa önermez', () => {
      let s = stepGate(
        { quietSince: 0, dismissed: true },
        { now: 20_000, level: 0, micOn: true },
        0.5,
        hold
      );
      assert.isFalse(s.show);
      s = stepGate(s, { now: 21_000, level: 0.75, micOn: true }, 0.5, hold);
      assert.isFalse(s.dismissed);
      s = stepGate(
        { quietSince: 0, dismissed: false },
        { now: 20_000, level: 0, micOn: false },
        0.5,
        hold
      );
      assert.isFalse(s.show);
    });

    it('eşik doğrulama', () => {
      assert.isTrue(isGateThreshold(0.5));
      assert.isFalse(isGateThreshold(0.3));
      assert.isFalse(isGateThreshold('0.5'));
    });
  });
});
