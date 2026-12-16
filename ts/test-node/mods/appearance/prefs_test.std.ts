// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- mod kodu Signal'e ait değil

import { assert } from 'chai';

import { sniffImage } from '../../../mods/appearance/image.std.ts';
import {
  DEFAULTS,
  KEY,
  buildAttributes,
  buildCss,
  isShoulderActive,
  readPrefs,
} from '../../../mods/appearance/prefs.std.ts';
import {
  getModHourCyclePreference,
  isModRelativeTime,
  setModTimeFormat,
} from '../../../mods/appearance/timeFormat.std.ts';
import { HourCyclePreference } from '../../../types/I18N.std.ts';
import { HOUR } from '../../../util/durations/index.std.ts';

const read = (values: Record<string, unknown>) => readPrefs(key => values[key]);

describe('mods/appearance', () => {
  it('ayar yoksa her şey kapalı, CSS boş, öznitelik yok', () => {
    const prefs = read({});
    assert.deepEqual(prefs, DEFAULTS);
    assert.strictEqual(buildCss(prefs, null), '');
    assert.isTrue(
      Object.values(buildAttributes(prefs)).every(value => value == null)
    );
  });

  it('güvensiz değerleri reddeder', () => {
    const prefs = read({
      [KEY.fontFamily]: 'evil',
      [KEY.fontCustom]: 'Arial"; } body { background: url(x)',
      [KEY.fontSize]: 9999,
      [KEY.lineHeight]: 'x',
      [KEY.tickColor]: 'url(https://example.com)',
      [KEY.backgroundFile]: '../../secret.png',
      [KEY.shoulderIds]: ['ok-id', 'a"]{}', 42],
      [KEY.typing]: 'spin',
      [KEY.font]: 'true',
    });
    assert.strictEqual(prefs.fontFamily, 'system-ui');
    assert.strictEqual(prefs.fontCustom, '');
    assert.strictEqual(prefs.fontSize, 24);
    assert.strictEqual(prefs.lineHeight, DEFAULTS.lineHeight);
    assert.strictEqual(prefs.tickColor, DEFAULTS.tickColor);
    assert.isNull(prefs.backgroundFile);
    assert.deepEqual(prefs.shoulderIds, ['ok-id']);
    assert.strictEqual(prefs.typing, 'signal');
    assert.isFalse(prefs.font);
  });

  it('yazı tipi, tik ve arka plan değişkenlerini üretir', () => {
    const prefs = read({
      [KEY.font]: true,
      [KEY.fontFamily]: 'custom',
      [KEY.fontCustom]: 'Comic Sans MS',
      [KEY.fontSize]: 16,
      [KEY.ticks]: true,
      [KEY.tickColor]: '#ff0000',
      [KEY.tickShape]: 'dots',
      [KEY.background]: true,
      [KEY.backgroundFile]: 'background-1.png',
      [KEY.backgroundBlur]: 10,
      [KEY.backgroundDim]: 30,
    });
    const css = buildCss(prefs, 'blob:file:///1234-abcd');
    assert.include(css, '--mods-font-family: "Comic Sans MS"');
    assert.include(css, '--mods-font-size: 16px;');
    assert.include(css, '--mods-tick-color: #ff0000;');
    assert.include(css, '--mods-bg-image: url("blob:file:///1234-abcd");');
    assert.include(css, '--mods-bg-blur: 10px;');
    assert.include(css, '--mods-bg-dim: 0.3;');
    assert.notInclude(buildCss(prefs, 'https://evil'), 'evil');
    const attrs = buildAttributes(prefs);
    assert.strictEqual(attrs['data-mods-ticks'], 'dots');
    assert.strictEqual(attrs['data-mods-background'], '');
  });

  it('omuz sörfü: listedeki sohbetler için seçici üretir', () => {
    const prefs = read({
      [KEY.shoulder]: true,
      [KEY.shoulderIds]: ['abc-123'],
    });
    assert.include(buildCss(prefs, null), '[data-id="abc-123"]');
    assert.isTrue(isShoulderActive(prefs, 'abc-123'));
    assert.isFalse(isShoulderActive(prefs, 'other'));
    assert.isFalse(isShoulderActive({ ...prefs, shoulder: false }, 'abc-123'));
  });

  it('saat biçimi ve göreli zaman', () => {
    setModTimeFormat({ hourCycle: 'system', relativeTime: false });
    assert.isUndefined(getModHourCyclePreference());
    assert.isFalse(isModRelativeTime(2 * HOUR));

    setModTimeFormat({ hourCycle: '24', relativeTime: true });
    assert.strictEqual(
      getModHourCyclePreference(),
      HourCyclePreference.Prefer24
    );
    assert.isTrue(isModRelativeTime(2 * HOUR));
    assert.isFalse(isModRelativeTime(25 * HOUR));
    setModTimeFormat({ hourCycle: 'system', relativeTime: false });
  });

  it('resim türünü içerikten tanır', () => {
    const png = new Uint8Array([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
    ]);
    const webp = new Uint8Array([
      0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50,
    ]);
    const gif = new TextEncoder().encode('GIF89a');
    assert.strictEqual(sniffImage(png)?.mime, 'image/png');
    assert.strictEqual(sniffImage(webp)?.ext, 'webp');
    assert.strictEqual(sniffImage(gif)?.ext, 'gif');
    assert.isNull(sniffImage(new TextEncoder().encode('<svg>')));
  });
});
