// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- mod kodu Signal'e ait değil

import { assert } from 'chai';

import {
  filterAndSortMembers,
  filterTimelineItems,
  formatAuthorTitle,
  isHiddenSystemMessage,
  normalizeAlias,
  parseAliases,
  setAlias,
} from '../../../mods/groups/logic.std.ts';
import {
  isVipNotification,
  parseVipList,
  toggleVip,
} from '../../../mods/notifications/logic.std.ts';

const change = (...types: Array<string>) => ({
  type: 'group-v2-change',
  groupV2Change: { details: types.map(type => ({ type })) },
});

describe('mods/groups/logic', () => {
  it('takma adı temizler, sınırlar ve kaydeder/siler', () => {
    assert.strictEqual(normalizeAlias('  Patron\n\u0000 Ali  '), 'Patron Ali');
    assert.lengthOf(Array.from(normalizeAlias('a'.repeat(100))), 40);
    assert.strictEqual(normalizeAlias(5), '');

    let map = setAlias({}, 'g1', 'u1', 'Patron');
    map = setAlias(map, 'g1', 'u2', 'Muhasebe');
    assert.deepEqual(map, { g1: { u1: 'Patron', u2: 'Muhasebe' } });
    map = setAlias(map, 'g1', 'u1', '   ');
    assert.deepEqual(map, { g1: { u2: 'Muhasebe' } });
    assert.deepEqual(setAlias(map, 'g1', 'u2', ''), {});

    assert.deepEqual(parseAliases({ g1: { u1: 'A', u2: 3 }, g2: [] }), {
      g1: { u1: 'A' },
    });
    assert.deepEqual(parseAliases('x'), {});
  });

  it('gönderen adını yanında veya yerine biçimler', () => {
    assert.strictEqual(formatAuthorTitle('Ali', undefined, 'replace'), 'Ali');
    assert.strictEqual(
      formatAuthorTitle('Ali', 'Patron', 'beside'),
      'Ali (Patron)'
    );
    assert.strictEqual(formatAuthorTitle('Ali', 'Patron', 'replace'), 'Patron');
  });

  it('üyeleri arar ve ad/rol/katılıma göre sıralar', () => {
    const members = [
      {
        id: 'a',
        title: 'Zeynep',
        alias: undefined,
        isAdmin: false,
        joinedAtVersion: 1,
      },
      {
        id: 'b',
        title: 'Ali',
        alias: 'Patron',
        isAdmin: false,
        joinedAtVersion: 5,
      },
      {
        id: 'c',
        title: 'Çağla',
        alias: undefined,
        isAdmin: true,
        joinedAtVersion: 3,
      },
    ];
    const ids = (q: string, s: 'name' | 'role' | 'joined') =>
      filterAndSortMembers(members, q, s).map(m => m.id);
    assert.deepEqual(ids('', 'name'), ['b', 'c', 'a']);
    assert.deepEqual(ids('', 'role'), ['c', 'b', 'a']);
    assert.deepEqual(ids('', 'joined'), ['a', 'c', 'b']);
    assert.deepEqual(ids('patr', 'name'), ['b']);
    assert.deepEqual(ids('ZEY', 'name'), ['a']);
  });

  it('sistem mesajlarını türe göre gizler', () => {
    assert.isFalse(isHiddenSystemMessage(change('member-add'), []));
    assert.isTrue(isHiddenSystemMessage(change('member-add'), ['join']));
    assert.isFalse(
      isHiddenSystemMessage(change('member-add', 'title'), ['join'])
    );
    assert.isTrue(
      isHiddenSystemMessage(change('member-add', 'title'), ['join', 'info'])
    );
    assert.isFalse(isHiddenSystemMessage(change('create'), ['join', 'info']));
    assert.isTrue(isHiddenSystemMessage({ type: 'keychange' }, ['safety']));
    assert.isFalse(isHiddenSystemMessage({ type: 'incoming' }, ['safety']));
  });

  it('zaman tüneli öğelerini süzer ve dizinleri taşır', () => {
    const messages = {
      m1: { type: 'incoming' },
      m2: change('member-remove'),
      m3: { type: 'incoming' },
      m4: change('member-remove'),
    };
    const items = ['m1', 'm2', 'm3', 'm4'];
    const unchanged = {
      items,
      messages,
      oldestUnseenIndex: 1,
      scrollToIndex: 3,
    };
    assert.strictEqual(filterTimelineItems(unchanged, []).items, items);

    assert.deepEqual(filterTimelineItems(unchanged, ['leave']), {
      items: ['m1', 'm3'],
      // m2 gizli: okunmamış çizgisi sonraki görünen m3'e kayar
      oldestUnseenIndex: 1,
      // m4 gizli ve sonrası yok
      scrollToIndex: null,
    });
    assert.deepEqual(
      filterTimelineItems(
        { ...unchanged, oldestUnseenIndex: 2, scrollToIndex: null },
        ['leave']
      ).oldestUnseenIndex,
      1
    );
  });

  it('VIP listesi', () => {
    assert.deepEqual(parseVipList(['a', 3, 'b']), ['a', 'b']);
    assert.deepEqual(parseVipList(null), []);
    assert.deepEqual(toggleVip(['a'], 'b', true), ['a', 'b']);
    assert.deepEqual(toggleVip(['a', 'b'], 'a', false), ['b']);
    assert.deepEqual(toggleVip(['a'], 'a', true), ['a']);
    assert.isFalse(isVipNotification([], 'c1', 'u1'));
    assert.isTrue(isVipNotification(['u1'], 'group', 'u1'));
    assert.isTrue(isVipNotification(['c1'], 'c1', undefined));
    assert.isFalse(isVipNotification(['u2'], 'group', 'u1'));
  });
});
