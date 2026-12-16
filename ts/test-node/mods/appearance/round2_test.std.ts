// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- mod kodu Signal'e ait değil

import { assert } from 'chai';

import {
  getModContactNameColor,
  getModReducedMotion,
  hashString,
  setModNameColors,
  setModReducedMotion,
  subscribeModReducedMotion,
} from '../../../mods/appearance/hooks.std.ts';
import {
  isValidIconSize,
  sniffIcon,
} from '../../../mods/appearance/image.std.ts';
import {
  KEY,
  badgeTextColor,
  buildAttributes,
  buildCss,
  readPrefs,
} from '../../../mods/appearance/prefs.std.ts';
import { ContactNameColors } from '../../../types/ContactNameColor.std.ts';

const read = (values: Record<string, unknown>) => readPrefs(key => values[key]);

describe('mods/appearance 2. tur', () => {
  it('avatar, rozet, kaydırma, önizleme öznitelikleri', () => {
    const prefs = read({
      [KEY.avatarShape]: 'rounded',
      [KEY.avatarSizeList]: 80,
      [KEY.avatarSizeTimeline]: 150,
      [KEY.listNoAvatar]: true,
      [KEY.scrollbar]: 'thin',
      [KEY.badge]: true,
      [KEY.badgeColor]: '#ffff00',
      [KEY.badgeShape]: 'dot',
      [KEY.linkPreview]: 'title',
    });
    const attrs = buildAttributes(prefs);
    assert.strictEqual(attrs['data-mods-avatar-shape'], 'rounded');
    assert.strictEqual(attrs['data-mods-scrollbar'], 'thin');
    assert.strictEqual(attrs['data-mods-badge'], 'dot');
    assert.strictEqual(attrs['data-mods-link-preview'], 'title');
    assert.strictEqual(attrs['data-mods-list-no-avatar'], '');
    const css = buildCss(prefs, null);
    assert.include(css, '--mods-avatar-zoom-list: 0.8;');
    assert.include(css, '--mods-avatar-zoom-timeline: 1.5;');
    assert.include(css, '--mods-badge-color: #ffff00;');
    assert.include(css, '--mods-badge-text: #000000;');
  });

  it('güvensiz/aralık dışı değerleri reddeder', () => {
    const prefs = read({
      [KEY.avatarShape]: 'star',
      [KEY.avatarSizeList]: 999,
      [KEY.avatarSizeTimeline]: -5,
      [KEY.scrollbar]: 'x; } body {',
      [KEY.badge]: true,
      [KEY.badgeColor]: 'url(http://x)',
      [KEY.linkPreview]: 1,
      [KEY.appIconFile]: '../../evil.png',
      [KEY.trayIconFile]: 'tray-icon-1.ico',
    });
    assert.strictEqual(prefs.avatarShape, 'circle');
    assert.strictEqual(prefs.avatarSizeList, 125);
    assert.strictEqual(prefs.avatarSizeTimeline, 50);
    assert.strictEqual(prefs.scrollbar, 'signal');
    assert.strictEqual(prefs.badgeColor, '#2c6bed');
    assert.strictEqual(prefs.linkPreview, 'signal');
    assert.isNull(prefs.appIconFile);
    assert.strictEqual(prefs.trayIconFile, 'tray-icon-1.ico');
    assert.strictEqual(badgeTextColor('#2c6bed'), '#ffffff');
  });

  it('isim rengi kişiye bağlı, kapalıyken Signal davranışı', () => {
    const aci = '8c78cd2a-16ff-427d-83dc-1a5e36ce713d';
    setModNameColors(false);
    assert.isUndefined(getModContactNameColor(aci));
    setModNameColors(true);
    const color = getModContactNameColor(aci);
    assert.include(ContactNameColors, color);
    assert.strictEqual(getModContactNameColor(aci), color);
    assert.isUndefined(getModContactNameColor(undefined));
    // Bilinen değer: algoritma değişirse kullanıcıların renkleri kayar.
    assert.strictEqual(hashString('a'), 7 * 31 + 97);
    setModNameColors(false);
  });

  it('otomatik oynatma bayrağı aboneleri uyarır', () => {
    let calls = 0;
    const off = subscribeModReducedMotion(() => {
      calls += 1;
    });
    setModReducedMotion(true);
    setModReducedMotion(true);
    assert.isTrue(getModReducedMotion());
    setModReducedMotion(false);
    off();
    assert.strictEqual(calls, 2);
  });

  it('ikon türünü içerikten ve boyutu sınırlardan doğrular', () => {
    const png = new Uint8Array([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
    ]);
    const ico = new Uint8Array(22);
    ico.set([0, 0, 1, 0, 1, 0]);
    const noImages = new Uint8Array(22);
    noImages.set([0, 0, 1, 0, 0, 0]);
    assert.strictEqual(sniffIcon(png), 'png');
    assert.strictEqual(sniffIcon(ico), 'ico');
    assert.isNull(sniffIcon(noImages));
    assert.isNull(sniffIcon(new TextEncoder().encode('GIF89a')));
    assert.isTrue(isValidIconSize({ width: 256, height: 256 }));
    assert.isFalse(isValidIconSize({ width: 8, height: 8 }));
    assert.isFalse(isValidIconSize({ width: 4096, height: 256 }));
  });
});
