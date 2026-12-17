// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- mod kodu Signal'e ait değil

import { assert } from 'chai';

import {
  applyStartResults,
  attributeCrash,
  checkInviteCode,
  formatBoundsArg,
  INVITE_PROBLEM_TEXT,
  isPortableSettingKey,
  parseCrashRecord,
  parseInviteText,
  recordCrash,
  switchState,
  matchesSettingPattern,
  parseCompatReport,
  recordSettingChange,
  parseBoundsArg,
  parseDisabledMods,
  parseProfileBadge,
  parseProfileColor,
  parseProxyUrl,
  pickPortableSettings,
  validateSettingsImport,
  shouldRecoverStartup,
} from '../../../mods/core/core.std.ts';
import { permissionCard } from '../../../mods/core/permissions.std.ts';
import { SignalService as Proto } from '../../../protobuf/index.std.ts';

describe('mods/core', () => {
  it('kapalı mod listesi çekirdek modları içeremez', () => {
    assert.deepEqual(
      [...parseDisabledMods(['media-x', 'settings', 3, 'core-main'])],
      ['media-x']
    );
    assert.strictEqual(parseDisabledMods('x').size, 0);
  });

  it('profil rengi ve rozeti doğrulanır', () => {
    assert.strictEqual(parseProfileColor('blue'), 'blue');
    assert.isNull(parseProfileColor('toString'));
    assert.isNull(parseProfileColor('#fff'));
    assert.strictEqual(parseProfileBadge(' iş '), 'İŞ');
    assert.isNull(parseProfileBadge('<b>'));
    assert.isNull(parseProfileBadge('çokuzun'));
  });

  it('proxy adresi sadece desteklenen protokoller', () => {
    assert.strictEqual(
      parseProxyUrl('socks5://127.0.0.1:9050'),
      'socks5://127.0.0.1:9050'
    );
    assert.isDefined(parseProxyUrl('http://user:pw@proxy.local:8080'));
    assert.isUndefined(parseProxyUrl('file:///etc/passwd'));
    assert.isUndefined(parseProxyUrl('http://proxy.local'));
    assert.isUndefined(parseProxyUrl('nonsense'));
  });

  it('pencere konumu argümanı gidiş-dönüş', () => {
    const bounds = { x: -10, y: 20, width: 900, height: 700, maximized: true };
    assert.deepEqual(parseBoundsArg(['a', formatBoundsArg(bounds)]), bounds);
    assert.isUndefined(parseBoundsArg(['--mods-bounds=1,2,3']));
    assert.isUndefined(parseBoundsArg(['--mods-bounds=0,0,50,50,0']));
    assert.isUndefined(parseBoundsArg(['--mods-bounds=0,0,1e3,900,0']));
  });

  it('içe aktarma: şema, boyut ve taşınamaz anahtarlar', () => {
    const { values, skipped } = validateSettingsImport(
      JSON.stringify({
        theme: 'telegram-blue',
        'appearance.font-size': 15,
        'devtools.react-path': 'C:/x',
        'core.proxy-url': 'socks5://a:1',
        'BAD KEY': 1,
        'media.big': 'x'.repeat(70 * 1024),
      })
    );
    assert.deepEqual(values, {
      theme: 'telegram-blue',
      'appearance.font-size': 15,
    });
    assert.sameMembers(
      [...skipped],
      ['devtools.react-path', 'core.proxy-url', 'BAD KEY', 'media.big']
    );
    assert.throws(() => validateSettingsImport('[1]'));
    assert.throws(() => validateSettingsImport('{'));
    assert.throws(() => validateSettingsImport(' '.repeat(2 * 1024 * 1024)));
  });

  it('dışa aktarma yolları ve sürüm işaretini atlar', () => {
    assert.deepEqual(
      pickPortableSettings({
        theme: 'x',
        'appearance.background-file': 'a.png',
        'core.last-version': '8.38.0',
        'core.disabled-mods': ['a'],
      }),
      { theme: 'x', 'core.disabled-mods': ['a'] }
    );
  });

  it('ayar geçmişi: art arda aynı anahtar tek adım, başa dönen adım silinir', () => {
    let h = recordSettingChange([], {
      key: 'a.x',
      previous: undefined,
      next: 1,
    });
    h = recordSettingChange(h, { key: 'a.x', previous: 1, next: 2 });
    assert.deepEqual(h, [{ key: 'a.x', previous: undefined, next: 2 }]);
    h = recordSettingChange(h, { key: 'b.y', previous: false, next: true });
    assert.lengthOf(h, 2);
    h = recordSettingChange(h, { key: 'b.y', previous: true, next: false });
    assert.deepEqual(h, [{ key: 'a.x', previous: undefined, next: 2 }]);
    // Değişmeyen değer kaydedilmez; undefined ile null aynı sayılır.
    assert.lengthOf(
      recordSettingChange(h, { key: 'c.z', previous: undefined, next: null }),
      1
    );
    // Sınır: en eski adım düşer.
    let long: ReturnType<typeof recordSettingChange> = [];
    for (let i = 0; i < 5; i += 1) {
      long = recordSettingChange(
        long,
        { key: `k.${i}`, previous: 0, next: 1 },
        3
      );
    }
    assert.deepEqual(
      long.map(c => c.key),
      ['k.2', 'k.3', 'k.4']
    );
  });

  it('yeniden başlatma deseni: tam anahtar veya * önek', () => {
    const patterns = ['core.proxy-url', 'privacy.lock-*'];
    assert.isTrue(matchesSettingPattern('core.proxy-url', patterns));
    assert.isTrue(matchesSettingPattern('privacy.lock-idle', patterns));
    assert.isFalse(matchesSettingPattern('core.proxy-url-x', patterns));
    assert.isFalse(matchesSettingPattern('privacy.lock', patterns));
  });

  it('uyumluluk raporu doğrulanır ve kırpılır', () => {
    const report = parseCompatReport(
      '\uFEFF' +
        JSON.stringify({
          tag: 'v8.39.0',
          base: 'v8.38.0',
          createdAt: '2026-12-16T10:00:00Z',
          status: 'conflict',
          conflicts: [{ file: 'app/main.main.ts', hook: true }, { nope: 1 }],
          steps: [{ name: 'rebase', ok: false }],
          typeErrors: [{ file: 'ts/mods/media/x.ts', group: 'media' }],
          failedTests: [{ title: 'x\ny', group: '' }],
          incompatibleMods: ['media-x', 3, 'a'.repeat(100)],
          extra: '<script>',
        })
    );
    assert.deepEqual(report, {
      tag: 'v8.39.0',
      base: 'v8.38.0',
      createdAt: '2026-12-16T10:00:00Z',
      status: 'conflict',
      conflicts: [{ file: 'app/main.main.ts', hook: true }],
      steps: [{ name: 'rebase', ok: false }],
      typeErrors: [{ file: 'ts/mods/media/x.ts', group: 'media' }],
      failedTests: [{ title: 'x y', group: '' }],
      incompatibleMods: ['media-x', 'a'.repeat(64)],
    });
    assert.isNull(parseCompatReport('{'));
    assert.isNull(parseCompatReport('{"tag":"v1","status":"weird"}'));
    assert.isNull(parseCompatReport('[]'));
    assert.isNull(parseCompatReport('x'.repeat(300 * 1024)));
  });

  it('karantina: üç ardışık başlangıç hatası, başarıda sıfırlanır (65)', () => {
    const fail = (id: string) => ({ id, status: 'failed' });
    let state = applyStartResults(null, [], [fail('a'), fail('settings')]);
    assert.deepEqual(state.counts, { a: 1 });
    state = applyStartResults(state.counts, state.quarantined, [fail('a')]);
    assert.deepEqual(state.counts, { a: 2 });
    // Başarılı açılış sayacı sıfırlar.
    state = applyStartResults(state.counts, state.quarantined, [
      { id: 'a', status: 'ok' },
    ]);
    assert.deepEqual(state.counts, {});
    for (let i = 0; i < 3; i += 1) {
      state = applyStartResults(state.counts, state.quarantined, [
        fail('a'),
        fail('settings'),
      ]);
    }
    assert.deepEqual(state.quarantined, ['a']);
    assert.deepEqual(state.added, ['a']);
    assert.deepEqual(state.counts, {});
    // Diğer sürecin raporu bu sayaçlara dokunmaz; kapalı mod sayılmaz.
    const other = applyStartResults(
      { b: 2 },
      ['a'],
      [{ id: 'c', status: 'disabled' }]
    );
    assert.deepEqual(other.counts, { b: 2 });
    assert.deepEqual(other.quarantined, ['a']);
    // Bozuk depolanmış değerler yok sayılır.
    assert.deepEqual(applyStartResults({ x: 'a', y: -1 }, 'z', []).counts, {});
    assert.isFalse(isPortableSettingKey('core.quarantined'));
    assert.isFalse(isPortableSettingKey('core.start-errors'));
  });

  it('çökme yalnızca tek bekleyen moda yazılır, aksi halde sayaç', () => {
    assert.strictEqual(attributeCrash(['x']), 'x');
    assert.isUndefined(attributeCrash(['x', 'y']));
    assert.isUndefined(attributeCrash([]));
    assert.isUndefined(attributeCrash(null));
    assert.isUndefined(attributeCrash(['settings']));
    const at = '2026-01-01T00:00:00.000Z';
    let record = recordCrash(
      null,
      { kind: 'GPU', reason: 'crashed', at },
      undefined
    );
    record = recordCrash(record, { kind: 'renderer', reason: 'oom', at }, 'x');
    assert.deepEqual(record, {
      count: 2,
      lastKind: 'renderer',
      lastReason: 'oom',
      lastAt: at,
      attributed: ['x'],
    });
    assert.deepEqual(
      parseCrashRecord(JSON.parse(JSON.stringify(record))),
      record
    );
    assert.isNull(parseCrashRecord({ count: 0 }));
    assert.isNull(parseCrashRecord('x'));
  });

  it('izin kartı beyanı ve onay durumunu gösterir (61)', () => {
    assert.deepEqual(
      permissionCard('studio', ['studio:f'], 'fmn').map(i => [
        i.label,
        i.approved,
      ]),
      [
        ['Dosya', true],
        ['Mesaj', true],
        ['Ağ', false],
      ]
    );
    assert.deepEqual(permissionCard('calls.ptt', []), []);
    assert.isTrue(
      permissionCard('unknown-mod', []).every(i => !i.approved && i.detail)
    );
  });

  describe('group invites', () => {
    const toCode = (bytes: Uint8Array<ArrayBuffer>) =>
      Buffer.from(bytes)
        .toString('base64')
        .replaceAll('+', '-')
        .replaceAll('/', '_')
        .replace(/=+$/, '');
    const inner = [0x0a, 32, ...new Array(32).fill(7), 0x12, 16];
    const valid = toCode(
      new Uint8Array([0x0a, 52, ...inner, ...new Array(16).fill(9)])
    );

    it('accepts a well-formed invite and its links', () => {
      assert.deepEqual(checkInviteCode(valid), { ok: true, code: valid });
      for (const prefix of [
        'https://signal.group/#',
        'sgnl://signal.group/#',
        'SGNL://joingroup/#',
      ]) {
        assert.deepEqual(parseInviteText(`  ${prefix}${valid}\n`), {
          ok: true,
          code: valid,
        });
      }
    });

    it("accepts Signal's own encoding", () => {
      const bytes = Proto.GroupInviteLink.encode({
        contents: {
          contentsV1: {
            groupMasterKey: new Uint8Array(32).fill(200),
            inviteLinkPassword: new Uint8Array(16).fill(150),
          },
        },
      });
      const code = toCode(bytes);
      assert.deepEqual(checkInviteCode(code), { ok: true, code });
    });

    it('reports truncated invites', () => {
      for (const cut of [1, 5, 20, 40]) {
        const result = checkInviteCode(valid.slice(0, -cut));
        assert.deepEqual(result, { ok: false, problem: 'truncated' }, `${cut}`);
      }
    });

    it('reports invalid contents', () => {
      const bad = [
        'abc$def',
        toCode(new Uint8Array([0x08, 1])),
        toCode(new Uint8Array([0x0a, 2, 0x12, 0])),
        toCode(new Uint8Array([0x0a, 4, 0x0a, 1, 7, 0x12])),
        toCode(
          new Uint8Array([
            0x0a,
            36,
            0x0a,
            16,
            ...new Array(16).fill(1),
            0x12,
            16,
            ...new Array(16).fill(1),
          ])
        ),
        'A'.repeat(5000),
      ];
      for (const code of bad) {
        const result = checkInviteCode(code);
        assert.isFalse(result.ok, code.slice(0, 20));
      }
      assert.deepEqual(checkInviteCode(''), { ok: false, problem: 'empty' });
    });

    it('reports wrong schemes and non-invite text', () => {
      for (const text of [
        `http://signal.group/#${valid}`,
        `signal.group/#${valid}`,
        `sgnl://signal.group/${valid}`,
        `https://signal.group/x/#${valid}`,
      ]) {
        assert.deepEqual(parseInviteText(text), {
          ok: false,
          problem: 'scheme',
        });
      }
      assert.deepEqual(parseInviteText('merhaba'), {
        ok: false,
        problem: 'empty',
      });
      assert.deepEqual(parseInviteText(''), { ok: false, problem: 'empty' });
    });

    it('never echoes invite contents in messages', () => {
      for (const text of Object.values(INVITE_PROBLEM_TEXT)) {
        assert.notInclude(text, valid.slice(0, 8));
      }
    });
  });

  describe('switchState', () => {
    const base = {
      since: 1000,
      now: 2000,
      focusedAt: undefined,
      alive: true,
      launcherExited: false,
    };
    it('waits while the target starts', () => {
      assert.strictEqual(switchState(base), 'wait');
      assert.strictEqual(switchState({ ...base, focusedAt: 999 }), 'wait');
      // Hedef zaten açıktı: başlatıcı çıktı ama hedef yaşıyor.
      assert.strictEqual(
        switchState({ ...base, launcherExited: true }),
        'wait'
      );
    });
    it('finishes when the target is focused', () => {
      assert.strictEqual(switchState({ ...base, focusedAt: 1000 }), 'done');
      assert.strictEqual(
        switchState({
          ...base,
          focusedAt: 1500,
          alive: false,
          launcherExited: true,
        }),
        'done'
      );
    });
    it('fails fast when the target process is gone', () => {
      assert.strictEqual(
        switchState({ ...base, alive: false, launcherExited: true }),
        'failed'
      );
      assert.strictEqual(switchState({ ...base, alive: false }), 'wait');
    });
    it('times out instead of leaving the cover up', () => {
      assert.strictEqual(
        switchState({ ...base, now: 1000 + 30_000 }),
        'timeout'
      );
      assert.strictEqual(
        switchState({ ...base, now: 1100, timeoutMs: 100 }),
        'timeout'
      );
    });
  });
});

describe('mods/core startup recovery', () => {
  const base = {
    loaded: false,
    recovered: false,
    settingUp: false,
    packaged: true,
  };
  it('tamamlanmayan açılışı bir kez kurtarır', () => {
    assert.isTrue(shouldRecoverStartup(base));
    assert.isFalse(shouldRecoverStartup({ ...base, loaded: true }));
    assert.isFalse(shouldRecoverStartup({ ...base, recovered: true }));
  });
  it('kurulumdaki yeni hesaba ve geliştirmeye dokunmaz', () => {
    assert.isFalse(shouldRecoverStartup({ ...base, settingUp: true }));
    assert.isFalse(shouldRecoverStartup({ ...base, packaged: false }));
  });
});
