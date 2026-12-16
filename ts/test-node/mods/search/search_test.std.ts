// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- mod kodu Signal'e ait değil

import { assert } from 'chai';

import {
  EMPTY_FORM,
  formToQuery,
  localDayStart,
  parseSavedSearches,
  removeSavedSearch,
  upsertSavedSearch,
} from '../../../mods/search/form.std.ts';
import {
  buildFindRegex,
  findTextRanges,
} from '../../../mods/search/highlight.std.ts';
import {
  MAX_RESULTS,
  MAX_SCAN,
  advancedSearchQuerySchema,
  buildAdvancedSearchSql,
  toFtsMatch,
} from '../../../mods/search/query.std.ts';
import {
  MAX_INPUT_LENGTH,
  checkRegexSafety,
  compileSafeRegex,
  filterByRegex,
} from '../../../mods/search/regex.std.ts';

describe('mods/search/query', () => {
  const EVIL = "x'); DROP TABLE messages; --";

  it('kullanıcı değerlerini SQL metnine değil parametrelere koyar', () => {
    const [text, params] = buildAdvancedSearchSql(
      {
        text: EVIL,
        sender: { kind: 'serviceId', serviceId: EVIL },
        fromMs: 1,
        toMs: 2,
        fileKind: 'pdf',
        limit: 10,
      },
      toFtsMatch([EVIL])
    );
    assert.notInclude(text, 'DROP');
    assert.include(params, EVIL);
    assert.include(params, '"x\'); DROP TABLE messages; --"*');
    assert.include(params, 'application/pdf');
    assert.includeMembers(params as Array<unknown>, [1, 2, 10]);
    assert.include(text, 'messages_fts.body MATCH ?');
    assert.include(text, 'message_attachments.contentType LIKE ?');
  });

  it('filtre yoksa koşulları 1 ile doldurur', () => {
    const [text, params] = buildAdvancedSearchSql({ limit: 5 }, '');
    assert.notInclude(text, 'MATCH');
    assert.notInclude(text, 'message_attachments');
    assert.deepEqual(params, [5]);
  });

  it('"ben" filtresi giden mesajları seçer', () => {
    const [text] = buildAdvancedSearchSql(
      { sender: { kind: 'me' }, limit: 5 },
      ''
    );
    assert.include(text, "messages.type = 'outgoing'");
  });

  it('dosya türü kalıplarını OR ile bağlar', () => {
    const [text, params] = buildAdvancedSearchSql(
      { fileKind: 'archive', limit: 5 },
      ''
    );
    assert.include(text, ' OR ');
    assert.include(params, 'application/zip');
  });

  it('FTS tokenlarını tırnaklar ve önek eşleşmesi yapar', () => {
    assert.strictEqual(toFtsMatch(['a"b', '', 'c']), '"a""b"* "c"*');
  });

  it('şema bilinmeyen alanları ve aşırı limiti reddeder', () => {
    assert.isFalse(
      advancedSearchQuerySchema.safeParse({ limit: 1, sql: 'x' }).success
    );
    assert.isFalse(
      advancedSearchQuerySchema.safeParse({ limit: MAX_SCAN + 1 }).success
    );
    assert.isFalse(
      advancedSearchQuerySchema.safeParse({ limit: 1, fileKind: 'exe' }).success
    );
  });
});

describe('mods/search/regex', () => {
  it('olağan kalıpları kabul eder', () => {
    for (const pattern of [
      'fatura',
      '\\d{4}-\\d{2}-\\d{2}',
      '(?:merhaba|selam) dünya',
      '[A-Z]+@[a-z]+\\.com',
      '^toplantı.*saat \\d+',
      '(ab)+',
      '(?<yil>\\d{4})',
      'a+?b',
      '(x|y)?z',
    ]) {
      assert.isUndefined(checkRegexSafety(pattern), pattern);
    }
  });

  it('felaket geri izleme kalıplarını reddeder', () => {
    for (const pattern of [
      '(a+)+$',
      '(a*)*b',
      '(a|aa)+',
      '((a)+)+',
      '(\\w+\\s?)*$',
      '(.*){2,}',
      '(a)\\1',
      '(?<x>a)\\k<x>',
      '.*.*.*.*',
      'a'.repeat(201),
    ]) {
      assert.isString(checkRegexSafety(pattern), pattern);
    }
  });

  it('bozuk sözdizimini reddeder', () => {
    for (const pattern of ['', '(a', 'a)', '[abc', '*a', 'a\\', '(?P<x>a)']) {
      assert.isString(checkRegexSafety(pattern), pattern);
    }
    assert.isFalse(compileSafeRegex('a{2,1}').ok);
  });

  it('varsayılan olarak büyük/küçük harf duyarsız derler', () => {
    const result = compileSafeRegex('FATURA');
    assert.isTrue(result.ok && result.regex.test('fatura geldi'));
    const strict = compileSafeRegex('FATURA', true);
    assert.isTrue(strict.ok && !strict.regex.test('fatura geldi'));
  });

  it('süzer, girdiyi kısaltır ve süre bütçesinde durur', () => {
    const regex = /hedef/;
    const rows = [
      'hedef var',
      'yok',
      `${'x'.repeat(MAX_INPUT_LENGTH)}hedef`,
      'yine hedef',
    ];
    const all = filterByRegex(rows, r => r, regex);
    assert.deepEqual(all.matches, ['hedef var', 'yine hedef']);
    assert.isFalse(all.truncated);

    let clock = 0;
    const stopped = filterByRegex(rows, r => r, regex, {
      budgetMs: 1,
      now: () => {
        clock += 1;
        return clock;
      },
    });
    assert.isTrue(stopped.truncated);
    assert.isBelow(stopped.matches.length, 2);
  });

  it('global bayraklı regex ile tutarlı sonuç verir', () => {
    const result = filterByRegex(['a', 'a', 'a'], r => r, /a/g);
    assert.lengthOf(result.matches, 3);
  });
});

describe('mods/search/form', () => {
  it('boş formu reddeder', () => {
    assert.isFalse(formToQuery(EMPTY_FORM).ok);
  });

  it('tarih aralığını yerel güne çevirir, bitiş günü dahil', () => {
    const result = formToQuery({
      ...EMPTY_FORM,
      from: '2026-01-01',
      to: '2026-01-31',
      sender: 'me',
    });
    assert.isTrue(result.ok);
    if (result.ok) {
      assert.strictEqual(result.query.fromMs, localDayStart('2026-01-01'));
      assert.strictEqual(
        result.query.toMs,
        localDayStart('2026-01-31') + 24 * 60 * 60 * 1000
      );
      assert.deepEqual(result.query.sender, { kind: 'me' });
      assert.strictEqual(result.query.limit, MAX_RESULTS);
    }
  });

  it('ters tarih aralığını reddeder', () => {
    const result = formToQuery({
      ...EMPTY_FORM,
      from: '2026-02-01',
      to: '2026-01-01',
    });
    assert.isFalse(result.ok);
  });

  it('regex varken sınırlı tarama ister', () => {
    const result = formToQuery({ ...EMPTY_FORM, regex: '\\d{3}' });
    assert.isTrue(result.ok);
    if (result.ok) {
      assert.strictEqual(result.query.limit, MAX_SCAN);
      assert.isTrue(result.query.needsBody);
      assert.instanceOf(result.regex, RegExp);
    }
    assert.isFalse(formToQuery({ ...EMPTY_FORM, regex: '(a+)+' }).ok);
  });

  it('kayıtlı aramaları doğrular, günceller ve siler', () => {
    const parsed = parseSavedSearches([
      { name: 'pdf', form: { ...EMPTY_FORM, fileKind: 'pdf' } },
      { name: 'bozuk', form: { text: 1 } },
      'x',
    ]);
    assert.deepEqual(
      parsed.map(s => s.name),
      ['pdf']
    );
    assert.deepEqual(parseSavedSearches({ not: 'array' }), []);

    const updated = upsertSavedSearch(parsed, {
      name: 'pdf',
      form: { ...EMPTY_FORM, fileKind: 'pdf', text: 'fatura' },
    });
    assert.lengthOf(updated, 1);
    assert.strictEqual(updated[0]?.form.text, 'fatura');
    assert.deepEqual(removeSavedSearch(updated, 'pdf'), []);
  });
});

describe('mods/search/highlight', () => {
  it('kelimeleri büyük/küçük harf duyarsız bulur ve özel karakterleri kaçırır', () => {
    const regex = buildFindRegex('Fatura (2026)');
    assert.isDefined(regex);
    if (regex) {
      assert.deepEqual(findTextRanges('Yeni fatura (2026) geldi', regex), [
        [5, 11],
        [12, 18],
      ]);
      assert.deepEqual(findTextRanges('hiçbir şey', regex), []);
    }
    assert.isUndefined(buildFindRegex('   '));
  });
});
