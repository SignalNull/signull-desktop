// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- mod kodu Signal'e ait değil

import { assert } from 'chai';

import {
  applyManualOrder,
  filterByTag,
  makeTagId,
  moveInOrder,
  parseOrder,
  parseTagMap,
  parseTags,
  popHistory,
  pushHistory,
  removeTagEverywhere,
  tagStripeCss,
  toggleTag,
} from '../../../mods/chatlist/model.std.ts';

const A = 'aaaaaaaa-0000-4000-8000-000000000001';
const B = 'bbbbbbbb-0000-4000-8000-000000000002';
const C = 'cccccccc-0000-4000-8000-000000000003';
const D = 'dddddddd-0000-4000-8000-000000000004';
const items = (...ids: Array<string>) => ids.map(id => ({ id }));
const ids = (list: ReadonlyArray<{ id: string }>) => list.map(x => x.id);

describe('mods/chatlist/model', () => {
  it('etiketleri doğrular: geçersiz renk, id, boş ad ve tekrar elenir', () => {
    const tags = parseTags([
      { id: 't1', name: '  İş  ', color: '#E5484D' },
      { id: 't1', name: 'tekrar', color: '#000000' },
      { id: 't2', name: 'kötü', color: 'red;}body{display:none' },
      { id: 'T 3', name: 'id', color: '#000000' },
      { id: 't4', name: '   ', color: '#000000' },
      'çöp',
      null,
    ]);
    assert.deepEqual(tags, [{ id: 't1', name: 'İş', color: '#e5484d' }]);
    assert.deepEqual(parseTags('x'), []);
  });

  it('atamaları sadece bilinen etiket ve güvenli id ile bırakır', () => {
    const tags = parseTags([{ id: 't1', name: 'a', color: '#000000' }]);
    const map = parseTagMap(
      {
        [A]: ['t1', 't1', 'yok'],
        [B]: ['yok'],
        'x"]{}': ['t1'],
        [C]: 't1',
      },
      tags
    );
    assert.deepEqual(map, { [A]: ['t1'] });
  });

  it('sıra listesi tekrarsız ve güvenli id', () => {
    assert.deepEqual(parseOrder([A, A, 'kötü"', 5, B]), [A, B]);
    assert.deepEqual(parseOrder(null), []);
  });

  it('etiket aç/kapat ve silme', () => {
    let map = toggleTag({}, A, 't1');
    map = toggleTag(map, A, 't2');
    assert.deepEqual(map, { [A]: ['t1', 't2'] });
    map = toggleTag(map, A, 't1');
    assert.deepEqual(map, { [A]: ['t2'] });
    assert.deepEqual(removeTagEverywhere(map, 't2'), {});
    assert.strictEqual(
      makeTagId(parseTags([{ id: 't1', name: 'a', color: '#000000' }])),
      't2'
    );
  });

  it('etikete göre filtreler', () => {
    const list = items(A, B, C);
    assert.strictEqual(filterByTag(list, {}, null), list);
    assert.deepEqual(ids(filterByTag(list, { [B]: ['t1'] }, 't1')), [B]);
  });

  it('elle sıra: yeni sohbetler üstte, yerleştirilenler kayıtlı sırada', () => {
    assert.deepEqual(ids(applyManualOrder(items(A, B, C, D), [C, A])), [
      B,
      D,
      C,
      A,
    ]);
  });

  it('seçili sohbeti taşır, ekranda olmayanları korur', () => {
    assert.deepEqual(moveInOrder([A, B, C], [D], B, -1), [B, A, C, D]);
    assert.deepEqual(moveInOrder([A, B, C], [B, D], C, 1), null);
    assert.deepEqual(moveInOrder([A, B, C], [], A, -1), null);
    assert.deepEqual(moveInOrder([A, B], [], C, 1), null);
  });

  it('geri geçmişi: ardışık tekrar yok, şu anki sohbet atlanır', () => {
    let stack = pushHistory([], A);
    stack = pushHistory(stack, A);
    stack = pushHistory(stack, B);
    assert.deepEqual(stack, [A, B]);
    assert.deepEqual(popHistory(stack, B), { target: A, stack: [] });
    assert.deepEqual(popHistory(stack, C), { target: B, stack: [A] });
    assert.deepEqual(popHistory([], A), { target: undefined, stack: [] });
  });

  it('şerit CSS: sadece doğrulanmış renk ve id', () => {
    const tags = parseTags([
      { id: 't1', name: 'a', color: '#ff0000' },
      { id: 't2', name: 'b', color: '#00ff00' },
    ]);
    const css = tagStripeCss(tags, { [A]: ['t1', 't2'], 'x"]': ['t1'] });
    assert.include(css, `[data-id="${A}"]`);
    assert.include(css, '#ff0000 0% 50%, #00ff00 50% 100%');
    assert.notInclude(css, 'x"]');
    assert.strictEqual(tagStripeCss(tags, {}), '');
  });
});
