// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- mod kodu Signal'e ait değil

import { assert } from 'chai';

import {
  MAX_THEME_BYTES,
  compileThemeCss,
  hexToColorRef,
  isSafeCssColor,
  parseThemeJson,
  themeFileName,
  themeSchema,
  titleBarColors,
  uniqueThemeName,
} from '../../mods/theme.std.ts';
import amoledBlack from '../../mods/themes/amoled-black.json' with { type: 'json' };
import sepia from '../../mods/themes/sepia.json' with { type: 'json' };
import instaRose from '../../mods/themes/insta-rose.json' with { type: 'json' };
import sienna from '../../mods/themes/sienna.json' with { type: 'json' };
import whatsappJade from '../../mods/themes/whatsapp-jade.json' with { type: 'json' };
import telegramBlue from '../../mods/themes/telegram-blue.json' with { type: 'json' };

describe('mods/theme', () => {
  it('güvenli renkleri kabul eder', () => {
    for (const value of [
      '#3390EC',
      'rgb(0 0 0 / 40%)',
      'color-mix(in srgb, #fff 70%, transparent)',
      'light-dark(#fff, #000)',
      'transparent',
    ]) {
      assert.isTrue(isSafeCssColor(value), value);
    }
  });

  it('dışarı istek atabilen veya kural kaçıran değerleri reddeder', () => {
    for (const value of [
      'url(https://evil.example/x.png)',
      'image-set("x.png" 1x)',
      '#fff; background: url(x)',
      'red } body { display: none',
      'var(--x)',
      'expression(alert(1))',
      '"#fff"',
    ]) {
      assert.isFalse(isSafeCssColor(value), value);
    }
  });

  it('bilinmeyen alanları reddeder', () => {
    assert.isFalse(themeSchema.safeParse({ name: 'x', css: 'body{}' }).success);
    assert.isFalse(
      themeSchema.safeParse({ name: 'x', light: { foo: '#fff' } }).success
    );
  });

  it('Telegram Blue geçerli ve beklenen CSS üretir', () => {
    const theme = themeSchema.parse(telegramBlue);
    const css = compileThemeCss(theme);
    assert.include(css, 'body.light-theme {');
    assert.include(css, '--axo-color-surface-message-outgoing: #EFFDDE');
    assert.include(css, 'body.dark-theme .module-message__container--outgoing');
    assert.include(css, 'background: #2B5278 !important');
    assert.include(css, 'border-radius: 14px');
    assert.include(css, 'border-end-end-radius: 4px');
    assert.include(css, 'margin-block: 10px');
  });

  it('boş tema sadece başlık yorumu üretir', () => {
    assert.strictEqual(
      compileThemeCss({ name: 'Boş */ x' }),
      '/* signal-mods tema: Boş  x */\n'
    );
  });

  it('AMOLED ve Sepya geçerli; AMOLED iki modda da saf siyah', () => {
    themeSchema.parse(sepia);
    const css = compileThemeCss(themeSchema.parse(amoledBlack));
    assert.include(
      css,
      'body.light-theme {\n  --axo-color-surface-primary: #000000'
    );
    assert.include(
      css,
      'body.dark-theme {\n  --axo-color-surface-primary: #000000'
    );
  });

  it('gelen/giden yazı, saat ve bağlantı renklerini ayrı uygular', () => {
    const css = compileThemeCss({
      name: 'x',
      dark: {
        incomingText: '#111111',
        incomingMeta: '#222222',
        outgoingText: '#333333',
        outgoingLink: '#444444',
      },
    });
    const s = 'body.dark-theme .module-message__container';
    assert.include(
      css,
      `${s}--incoming .module-message__text {\n  color: #111111`
    );
    // bağlantı rengi verilmemişse yazı rengini alır
    assert.include(
      css,
      `${s}--incoming .module-message__text a {\n  color: #111111`
    );
    assert.include(css, '--axo-color-label-secondary: #222222');
    assert.include(
      css,
      `${s}--outgoing .module-message__text {\n  color: #333333`
    );
    assert.include(
      css,
      `${s}--outgoing .module-message__text a {\n  color: #444444`
    );
    assert.include(
      css,
      '--axo-color-label-secondary-oncolor: color-mix(in srgb, #333333 70%, transparent)'
    );
    assert.isFalse(
      themeSchema.safeParse({ name: 'x', light: { outgoingLink: 'url(x)' } })
        .success
    );
  });

  it('içe aktarmada boyut, JSON ve şemayı denetler', () => {
    assert.isTrue(parseThemeJson(JSON.stringify(telegramBlue)).ok);
    assert.isFalse(parseThemeJson('{').ok);
    assert.isFalse(parseThemeJson('{"name":"x","css":"body{}"}').ok);
    assert.isFalse(
      parseThemeJson(`{"name":"x","author":"${'a'.repeat(MAX_THEME_BYTES)}"}`)
        .ok
    );
  });

  it('ad ve dosya adı çakışmasında yeni ad üretir', () => {
    assert.strictEqual(uniqueThemeName('Sepya', ['AMOLED']), 'Sepya');
    assert.strictEqual(uniqueThemeName('Sepya', ['sepya']), 'Sepya (2)');
    assert.strictEqual(
      uniqueThemeName('Sepya', ['Sepya', 'Sepya (2)']),
      'Sepya (3)'
    );
    assert.lengthOf(uniqueThemeName('x'.repeat(64), ['x'.repeat(64)]), 64);
    assert.strictEqual(themeFileName('Işıklı Gölge', []), 'isikli-golge.json');
    assert.strictEqual(
      themeFileName('Işıklı Gölge', ['isikli-golge.json']),
      'isikli-golge-2.json'
    );
    assert.strictEqual(themeFileName('../../x', []), 'x.json');
    assert.strictEqual(themeFileName('***', []), 'tema.json');
  });

  it('hex rengi Windows COLORREF değerine çevirir', () => {
    assert.strictEqual(hexToColorRef('#517DA2'), 0xa27d51);
    assert.strictEqual(hexToColorRef('#fff'), 0xffffff);
    assert.isUndefined(hexToColorRef('rgb(0 0 0)'));
    assert.isUndefined(hexToColorRef(undefined));
  });
});

describe('mods/theme titleBarColors', () => {
  it('başlık rengini ve başlık yazı rengini kullanır', () => {
    assert.deepEqual(
      titleBarColors({ header: '#517DA2', headerText: '#FFFFFF' }),
      { caption: '#517DA2', text: '#FFFFFF' }
    );
  });

  it('başlık yoksa yüzeye, o da yoksa zemine düşer', () => {
    assert.strictEqual(
      titleBarColors({ surface: '#17212B' }).caption,
      '#17212B'
    );
    assert.strictEqual(
      titleBarColors({ background: '#0E1621' }).caption,
      '#0E1621'
    );
  });

  it('yazı rengi yoksa zemine göre okunur rengi seçer', () => {
    assert.strictEqual(titleBarColors({ header: '#000000' }).text, '#FFFFFF');
    assert.strictEqual(titleBarColors({ header: '#FFFFFF' }).text, '#000000');
    assert.strictEqual(titleBarColors({ header: '#F4ECD8' }).text, '#000000');
  });

  it('hex olmayan renkleri atlar, hiç yoksa boş döner', () => {
    assert.strictEqual(
      titleBarColors({ header: 'rgb(0 0 0)', surface: '#123456' }).caption,
      '#123456'
    );
    assert.deepEqual(titleBarColors(undefined), {});
    assert.deepEqual(titleBarColors({ header: 'light-dark(#fff, #000)' }), {});
  });
});

describe('Mod temalarında okunabilirlik', () => {
  function luminance(hex: string): number {
    const channel = (offset: number) => {
      const value = Number.parseInt(hex.slice(offset, offset + 2), 16) / 255;
      return value <= 0.04045
        ? value / 12.92
        : ((value + 0.055) / 1.055) ** 2.4;
    };
    return 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5);
  }
  for (const theme of [telegramBlue, whatsappJade, instaRose, sienna]) {
    for (const mode of ['light', 'dark'] as const) {
      it(theme.name + ' / ' + mode + ' metin kontrastı en az 4.5:1', () => {
        themeSchema.parse(theme);
        const c = theme[mode];
        for (const [bg, ...labels] of [
          [c.header, c.headerText],
          [c.background, c.text, c.secondaryText],
          [c.surface, c.text, c.secondaryText, c.accent],
          [c.incomingBubble, c.incomingText, c.incomingMeta, c.incomingLink],
          [c.outgoingBubble, c.outgoingText, c.outgoingMeta, c.outgoingLink],
        ] as const) {
          const a = luminance(bg) + 0.05;
          for (const label of labels) {
            const b = luminance(label) + 0.05;
            assert.isAtLeast(
              Math.max(a, b) / Math.min(a, b),
              4.5,
              bg + ' / ' + label
            );
          }
        }
      });
    }
  }
});
