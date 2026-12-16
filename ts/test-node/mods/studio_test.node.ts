// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- bağımsız mod
import {
  permissionReview,
  withPermissionGate,
} from '../../mods/core/permissions.std.ts';
import { isPortableSettingKey } from '../../mods/core/core.std.ts';
import { batteryPolicy } from '../../mods/appearance/battery.std.ts';
import { strict as assert } from 'node:assert';
import collection from '../../mods/themes/signull.json' with { type: 'json' };
import { themeSchema, compileThemeCss } from '../../mods/theme.std.ts';
import { sealSettings, openSettings } from '../../mods/core/backup.node.ts';
describe('SigNull', () => {
  it('yeni erişimler tek tek onaylanır ve yedeğe girmez', () => {
    assert.equal(isPortableSettingKey('core.permission-grants'), false);
    assert.deepEqual(permissionReview('studio', ['studio:f'], 'fmn').pending, [
      { label: 'Ağ', key: 'studio:n' },
    ]);
    assert.deepEqual(
      [
        ...withPermissionGate(
          [{ id: 'new' }, { id: 'studio' }],
          new Set(['off']),
          []
        ),
      ],
      ['off', 'new']
    );
    assert.equal(
      withPermissionGate([{ id: 'new' }], new Set(), [
        'new:f',
        'new:m',
        'new:n',
      ]).size,
      0
    );
  });
  it('pil eşiği ve şarj durumu', () => {
    assert.equal(
      batteryPolicy(20, { level: 0.2, charging: false }, false),
      true
    );
    assert.equal(
      batteryPolicy(20, { level: 0.21, charging: false }, true),
      false
    );
    assert.equal(
      batteryPolicy(40, { level: 0.1, charging: true }, true),
      false
    );
    assert.equal(batteryPolicy(0, undefined, true), false);
    assert.equal(batteryPolicy(20, undefined, true), true);
  });
  it('20 temayı iki modda derler', () => {
    assert.equal(Object.keys(collection).length, 20);
    for (const entry of Object.values(collection)) {
      const theme = themeSchema.parse(entry);
      const css = compileThemeCss(theme);
      assert.ok(
        css.includes(entry.dark.background) &&
          css.includes(entry.light.background)
      );
    }
  });
  it('yedek doğru parolayla açılır, değişikliği ve yanlış parolayı reddeder', async () => {
    const pass = 'Deneme parolası';
    const data = '{"theme":"orman"}';
    const blob = await sealSettings(data, pass);
    assert.equal(await openSettings(blob, pass), data);
    await assert.rejects(openSettings(blob, pass + 'x'));
    blob[40] = 99 - (blob[40] ?? 0);
    await assert.rejects(openSettings(blob, pass));
  });
});
