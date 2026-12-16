// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- mod kodu Signal'e ait değil

import { assert } from 'chai';

import { mergeRows, toSideRow } from '../../../mods/appearance/sideChat.std.ts';

describe('mods/appearance sideChat', () => {
  it('yalnız mesajları gösterir, biçimli içeriği açmaz', () => {
    assert.isUndefined(toSideRow({ id: 'a', type: 'group-v2-change' }));
    assert.strictEqual(
      toSideRow({ id: 'b', type: 'incoming', body: 'Merhaba' })?.text,
      'Merhaba'
    );
    assert.strictEqual(
      toSideRow({ id: 'c', type: 'incoming', body: 'x', bodyRanges: [{}] })
        ?.text,
      'Biçimli mesaj, ana alanda aç'
    );
    assert.strictEqual(
      toSideRow({ id: 'd', type: 'outgoing', attachments: [{}] })?.text,
      '[Ek]'
    );
    assert.strictEqual(
      toSideRow({ id: 'e', type: 'incoming', body: 'gizli', isViewOnce: true })
        ?.text,
      'Tek seferlik medya'
    );
    assert.strictEqual(
      toSideRow({
        id: 'f',
        type: 'incoming',
        body: 'eski',
        deletedForEveryone: true,
      })?.text,
      'Bu mesaj silindi'
    );
  });

  it('sayfaları kimliğe göre birleştirir ve sıralar', () => {
    const row = (id: string, at: number, text = id) =>
      toSideRow({ id, type: 'incoming', body: text, received_at: at });
    const older = [row('1', 1), row('2', 2)].flatMap(r => r ?? []);
    const newer = [row('2', 2, 'düzenlendi'), row('3', 3)].flatMap(
      r => r ?? []
    );
    const merged = mergeRows(newer, older);
    assert.deepEqual(
      merged.map(r => r.id),
      ['1', '2', '3']
    );
    assert.strictEqual(mergeRows(older, newer)[1]?.text, 'düzenlendi');
  });
});
