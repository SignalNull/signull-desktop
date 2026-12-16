// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- mod kodu Signal'e ait değil

import { assert } from 'chai';

import {
  CHAT_MENU,
  DEFAULT_LAYOUT,
  MESSAGE_MENU,
  NAV,
  hideCss,
  iconPack,
  isStrained,
  loadingCss,
  modsButtonPlace,
  moveNav,
  normalizeOrder,
  orderedVisible,
  parseLayout,
  percentile,
  shouldSavePower,
  visibleNav,
  wallpaperCssUrl,
  wallpaperSvg,
  WALLS,
} from '../../../mods/appearance/layout/model.std.ts';

describe('mods/appearance düzen modeli', () => {
  it('varsayılan Signal düzenini korur', () => {
    assert.deepEqual(DEFAULT_LAYOUT.nav, [...NAV]);
    assert.deepEqual(DEFAULT_LAYOUT.menu, [...MESSAGE_MENU]);
    assert.deepEqual(DEFAULT_LAYOUT.chatMenu, [...CHAT_MENU]);
    assert.equal(modsButtonPlace(DEFAULT_LAYOUT), 'before');
    assert.equal(DEFAULT_LAYOUT.power, 'Normal');
    assert.equal(hideCss(DEFAULT_LAYOUT.hide), '');
    assert.equal(loadingCss('Signal'), '');
  });

  it('ilk sürümün kaydını taşır', () => {
    const layout = parseLayout({
      nav: ['Calls', 'Chats', 'Stories', 'Settings'],
      menu: ['copy', 'select', 'speak', 'pin', 'star', 'info', 'delete'],
      hidden: ['Stories', 'speak', 'avatars', 'Chats'],
      mobile: true,
      wall: 'Hareketli',
      side: 'Alt',
    });
    assert.deepEqual(layout.nav, [
      'Mods',
      'Calls',
      'Chats',
      'Stories',
      'Settings',
    ]);
    // Eski sıra korunur, yeni öğeler varsayılan komşusunun yanına girer.
    assert.deepEqual(layout.menu.slice(0, 9), [
      'download',
      'reply',
      'sticker',
      'react',
      'replyPrivately',
      'endPoll',
      'forward',
      'edit',
      'copy',
    ]);
    assert.deepEqual(layout.navHidden, ['Stories']); // Sohbetler kilitli
    assert.deepEqual(layout.menuHidden, ['speak']);
    assert.deepEqual(layout.hide, ['avatars']);
    assert.equal(layout.narrow, 'Otomatik');
    assert.equal(layout.wall, 'Noktalar');
    assert.isTrue(layout.wallMotion);
    assert.equal(layout.side, 'Alt');
  });

  it('bozuk alanlar diğerlerini silmez', () => {
    const layout = parseLayout({
      side: 'Yukarı',
      width: 99999,
      nav: 'x',
      hide: ['send', 'lock', 'mic', 'composer'],
      reaction: '👍',
    });
    assert.equal(layout.side, 'Sol');
    assert.equal(layout.width, 0);
    assert.deepEqual(layout.nav, [...NAV]);
    assert.deepEqual(layout.hide, ['mic']); // izin listesi dışındakiler atılır
    assert.equal(layout.reaction, '👍');
    assert.deepEqual(parseLayout('çöp'), DEFAULT_LAYOUT);
  });

  it('sıralama yardımcıları', () => {
    assert.deepEqual(normalizeOrder(['c', 'x', 'a', 'a'], ['a', 'b', 'c']), [
      'c',
      'a',
      'b',
    ]);
    const nav = [...NAV];
    // Mod paneli düğmesi sadece başta veya sonda durabilir.
    assert.deepEqual(moveNav(nav, 0, 2), [
      'Chats',
      'Calls',
      'Stories',
      'Settings',
      'Mods',
    ]);
    assert.deepEqual(moveNav(nav, 2, 0), [
      'Mods',
      'Calls',
      'Chats',
      'Stories',
      'Settings',
    ]);
    const after = { ...DEFAULT_LAYOUT, nav: moveNav(nav, 0, 4) };
    assert.equal(modsButtonPlace(after), 'after');
    assert.equal(
      modsButtonPlace({ ...DEFAULT_LAYOUT, navHidden: ['Mods'] }),
      'hidden'
    );
    const hidden = { ...DEFAULT_LAYOUT, navHidden: ['Calls' as const] };
    assert.deepEqual(visibleNav(hidden, 'Chats'), [
      'Chats',
      'Stories',
      'Settings',
    ]);
    // Aktif sekme gizli olsa da görünür kalır (kullanıcı kaybolmaz).
    assert.include(visibleNav(hidden, 'Calls'), 'Calls');
    assert.deepEqual(orderedVisible(['a', 'b', 'c'], ['b']), ['a', 'c']);
  });

  it('gizleme CSS yalnızca izinli seçicileri üretir', () => {
    const css = hideCss(['headerCall', 'fun', 'mic', 'times']);
    assert.include(css, 'display:none');
    // Düğmeler odaklanınca görünür kalır (erişilebilirlik).
    assert.include(css, ':not(:focus-within){position:absolute');
    assert.include(css, '.module-ConversationHeader button:has(');
    assert.include(css, '.CompositionArea button:has(');
    assert.notInclude(css, 'send');
  });

  it('duvar kâğıtları yerel, dış kaynaksız SVG', () => {
    for (const wall of WALLS) {
      const svg = wallpaperSvg(wall);
      if (wall === 'Kapalı') {
        assert.isUndefined(svg);
        assert.equal(wallpaperCssUrl(wall), 'none');
        continue;
      }
      assert.match(svg ?? '', /^<svg [^>]+>.*<\/svg>$/);
      assert.notMatch(svg ?? '', /href|https?:\/\/(?!www\.w3\.org)|<script/);
      assert.match(wallpaperCssUrl(wall), /^url\("data:image\/svg\+xml,/);
    }
    // Kararlı: aynı desen her seferinde aynı.
    assert.equal(wallpaperSvg('Karalama'), wallpaperSvg('Karalama'));
  });

  it('güç kararı ölçüme dayanır ve histerezislidir', () => {
    const calm = { lagP95: 10, longTaskMs: 0, dropRatio: 0, heapRatio: 0.2 };
    const busy = { lagP95: 90, longTaskMs: 0, dropRatio: 0, heapRatio: 0.2 };
    const middle = { ...calm, lagP95: 40 };
    assert.isFalse(isStrained(calm, false));
    assert.isTrue(isStrained(busy, false));
    assert.isFalse(isStrained(middle, false)); // girmek için yetmez
    assert.isTrue(isStrained(middle, true)); // çıkmak için de yetmez
    const base = { batterySaver: false, onBattery: false, strained: false };
    assert.isFalse(shouldSavePower({ ...base, mode: 'Normal' }));
    assert.isTrue(shouldSavePower({ ...base, mode: 'Tasarruf' }));
    assert.isFalse(shouldSavePower({ ...base, mode: 'Uyarlanabilir' }));
    assert.isTrue(
      shouldSavePower({ ...base, mode: 'Uyarlanabilir', strained: true })
    );
    assert.isTrue(
      shouldSavePower({
        ...base,
        mode: 'Normal',
        batterySaver: true,
        onBattery: true,
      })
    );
    assert.equal(percentile([5, 1, 9, 3], 0.95), 9);
    assert.equal(percentile([], 0.95), 0);
  });

  it('tema başına simge paketi', () => {
    assert.equal(iconPack(DEFAULT_LAYOUT, 'telegram-blue'), 'Signal');
    const auto = { ...DEFAULT_LAYOUT, themeIcons: true };
    assert.equal(iconPack(auto, 'telegram-blue'), 'Dolu');
    assert.equal(iconPack(auto, 'none'), 'Signal');
    assert.equal(
      iconPack(
        { ...auto, packs: { 'telegram-blue': 'Minimal' } },
        'telegram-blue'
      ),
      'Minimal'
    );
  });

  it('yükleme ekranı CSS renkleri ve stili', () => {
    const css = loadingCss('Halka', {
      background: 'rgb(1, 2, 3)',
      text: 'rgb(4, 5, 6)',
      accent: 'rgb(7, 8, 9)',
    });
    assert.include(css, 'background-color:rgb(1, 2, 3)');
    assert.include(css, 'layoutSpin');
    assert.include(loadingCss('Nabız'), 'var(--axo-color-fill-accent)');
    assert.include(loadingCss('Sade'), 'visibility:hidden');
  });
});
