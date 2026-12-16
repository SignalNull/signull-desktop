// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- mod kodu Signal'e ait değil

import { assert } from 'chai';

import {
  getBuiltinSoundFile,
  isAllowedByMentionMode,
  silenceToastAudio,
  sniffAudioType,
  truncatePreview,
} from '../../../mods/notifications/logic.std.ts';
import { renderWindowsToast } from '../../../../app/renderWindowsToast.std.tsx';
import { NotificationType } from '../../../types/notifications.std.ts';

const bytes = (...values: Array<number | string>) =>
  Uint8Array.from(
    values.flatMap(v =>
      typeof v === 'string' ? Array.from(v, c => c.charCodeAt(0)) : [v]
    )
  );

describe('mods/notifications/logic', () => {
  it('sadece mention modu yalnızca grupları ve mention/yanıt dışını bastırır', () => {
    assert.isTrue(isAllowedByMentionMode(false, false, false));
    assert.isTrue(isAllowedByMentionMode(true, true, false));
    assert.isTrue(isAllowedByMentionMode(true, false, true));
    assert.isFalse(isAllowedByMentionMode(true, false, false));
  });

  it('önizlemeyi kısaltır, emojiyi bölmez', () => {
    assert.strictEqual(truncatePreview('merhaba', 0), 'merhaba');
    assert.strictEqual(truncatePreview('merhaba', 10), 'merhaba');
    assert.strictEqual(truncatePreview('merhaba dünya', 8), 'merhaba…');
    assert.strictEqual(truncatePreview('ab😀😀', 3), 'ab😀…');
  });

  it('ses türünü içerikten tanır', () => {
    assert.strictEqual(sniffAudioType(bytes('OggS', 0, 2)), 'ogg');
    assert.strictEqual(
      sniffAudioType(bytes('RIFF', 0, 0, 0, 0, 'WAVE')),
      'wav'
    );
    assert.strictEqual(sniffAudioType(bytes('ID3', 4)), 'mp3');
    assert.strictEqual(sniffAudioType(bytes(0xff, 0xfb, 0x90)), 'mp3');
    assert.isUndefined(sniffAudioType(bytes('MZ', 0x90, 0)));
    assert.isUndefined(sniffAudioType(bytes()));
  });

  it('yalnızca izinli yerleşik sesleri çözer', () => {
    assert.strictEqual(getBuiltinSoundFile('pop'), 'pop.ogg');
    assert.isUndefined(getBuiltinSoundFile('../../secret'));
    assert.isUndefined(getBuiltinSoundFile(undefined));
  });

  it('gerçek Windows toast şablonunda sistem sesini kapatır', () => {
    const xml = renderWindowsToast({
      body: 'b',
      heading: 'h',
      token: 't',
      type: NotificationType.Message,
    });
    assert.include(xml, 'ms-winsoundevent:Notification.IM');
    const silenced = silenceToastAudio(xml);
    assert.notInclude(silenced, 'ms-winsoundevent');
    assert.include(silenced, '<audio silent="true"></audio>');
    assert.strictEqual(silenceToastAudio('<toast></toast>'), '<toast></toast>');
  });
});
