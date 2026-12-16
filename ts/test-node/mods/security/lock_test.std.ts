// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- mod kodu Signal'e ait değil

import { assert } from 'chai';

import {
  isConversationId,
  parseAccelerator,
  parseIds,
  parsePattern,
  passwordStrength,
  patternSecret,
  secureModeProps,
  toggleId,
} from '../../../mods/security/lock/model.std.ts';

describe('mods/security/lock', () => {
  it('desen: 0-8, tekrarsız, en az 4 nokta', () => {
    assert.deepEqual(parsePattern([0, 1, 2, 5]), [0, 1, 2, 5]);
    assert.isUndefined(parsePattern([0, 1, 2]));
    assert.isUndefined(parsePattern([0, 1, 1, 2]));
    assert.isUndefined(parsePattern([0, 1, 2, 9]));
    assert.isUndefined(parsePattern([0, 1, 2, 1.5]));
    assert.isUndefined(parsePattern('0,1,2,3'));
    assert.isUndefined(parsePattern([0, 1, 2, 3, 4, 5, 6, 7, 8, 0]));
    assert.strictEqual(patternSecret([3, 4, 5, 8]), 'pattern:3-4-5-8');
  });

  it('panik kısayolu: değiştirici zorunlu, sadece Shift yetmez', () => {
    assert.strictEqual(parseAccelerator('Ctrl+Alt+l'), 'Ctrl+Alt+L');
    assert.strictEqual(
      parseAccelerator('CommandOrControl+Shift+F12'),
      'CommandOrControl+Shift+F12'
    );
    assert.isUndefined(parseAccelerator('L'));
    assert.isUndefined(parseAccelerator('Shift+L'));
    assert.isUndefined(parseAccelerator('Ctrl+Ctrl+L'));
    assert.isUndefined(parseAccelerator('Ctrl+Enter'));
    assert.isUndefined(parseAccelerator('Hyper+L'));
    assert.isUndefined(parseAccelerator(42));
    assert.isUndefined(parseAccelerator(`Ctrl+${'A'.repeat(80)}`));
  });

  it('parola gücü: kısa ve kalıplı parolalar zayıf, uzun karışık güçlü', () => {
    assert.strictEqual(passwordStrength('').score, 0);
    assert.isAtMost(passwordStrength('123456').score, 1);
    assert.isAtMost(passwordStrength('parola2024').score, 1);
    assert.isAtMost(passwordStrength('aaaaaaaaaaaa').score, 1);
    assert.isAtLeast(passwordStrength('Kırmızı-Bisiklet-73!').score, 3);
    assert.strictEqual(passwordStrength('Kırmızı-Bisiklet-73!').label, 'Güçlü');
  });

  it('sohbet kimlikleri doğrulanır ve sınırlanır', () => {
    assert.isTrue(isConversationId('b3c1f2a0-1234-4bcd-9abc-0123456789ab'));
    assert.isFalse(isConversationId(''));
    assert.isFalse(isConversationId('a b'));
    assert.isFalse(isConversationId('x'.repeat(129)));
    assert.deepEqual(parseIds(['a', 'a', 5, 'b', '<x>']), ['a', 'b']);
    assert.deepEqual(toggleId(['a', 'b'], 'a', false), ['b']);
    assert.deepEqual(toggleId(['a'], 'b', true), ['a', 'b']);
  });

  it('gizli sohbetler listeden çıkar, kilitlilerin önizlemesi örtülür', () => {
    const item = (id: string) => ({
      id,
      title: id,
      lastMessage: { text: `gizli ${id}`, deletedForEveryone: false },
      draftPreview: { text: 'taslak' },
    });
    const props = {
      mode: 'inbox',
      conversations: [item('a'), item('b'), item('c')],
      pinnedConversations: [item('h')],
      archivedConversations: [],
    };
    const result = secureModeProps(props, new Set(['a', 'h']), new Set(['b']));
    assert.deepEqual(
      result.conversations.map(c => c.id),
      ['b', 'c']
    );
    assert.deepEqual(result.pinnedConversations, []);
    assert.strictEqual(
      result.conversations[0]?.lastMessage.text,
      'Kilitli sohbet'
    );
    assert.isUndefined(result.conversations[0]?.draftPreview);
    assert.strictEqual(result.conversations[1]?.lastMessage.text, 'gizli c');
    // Boş kümelerde aynı nesne döner (gereksiz yeniden çizim yok).
    assert.strictEqual(secureModeProps(props, new Set(), new Set()), props);
  });

  it('arama sonuçlarından gizli ve kilitli sohbetlerin mesajları çıkar', () => {
    const props = {
      mode: 'search',
      conversationResults: {
        isLoading: false,
        results: [{ id: 'a' }, { id: 'c' }],
      },
      contactResults: { isLoading: true },
      messageResults: {
        isLoading: false,
        results: [
          { id: 'm1', conversationId: 'a', type: 'incoming' },
          { id: 'm2', conversationId: 'b', type: 'incoming' },
          { id: 'm3', conversationId: 'c', type: 'incoming' },
        ],
      },
    };
    const result = secureModeProps(props, new Set(['a']), new Set(['b']));
    assert.deepEqual(
      result.conversationResults.results.map(r => r.id),
      ['c']
    );
    assert.deepEqual(result.contactResults, { isLoading: true });
    assert.deepEqual(
      result.messageResults.results.map(r => r.id),
      ['m3']
    );
  });
});
