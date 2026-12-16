// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- bağımsız mod
// oxlint-disable no-undef -- page.evaluate gövdeleri tarayıcıda çalışır

// Hareket stüdyosu gerçek uygulamada: gönderim uçuşu (81), kayıt kilidi (88,
// sahte MediaStream), fotoğraf açılışı (89), spoiler (94), avatar (102), yüzen
// oynatıcı (114). Ekran görüntüsü için: MODS_SCREENSHOT_DIR=<klasör>; her
// efekt %40'ta dondurulup çekilir.
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { assert } from 'chai';
import { expect } from 'playwright/test';
import type { Locator, Page } from 'playwright';
import { EMPTY_DATA_MESSAGE, Proto } from '@signalapp/mock-server';
import type { Group, PrimaryDevice } from '@signalapp/mock-server';
import { AUDIO_MPEG, VIDEO_MP4 } from '../../../types/MIME.std.ts';
import * as durations from '../../../util/durations/index.std.ts';
import { Bootstrap } from '../../bootstrap.node.ts';
import type { App } from '../../playwright.node.ts';
import {
  clickOnConversation,
  createGroup,
  getLeftPane,
  getLoadedImagesInside,
  getMessageInTimelineByTimestamp,
  getTimeline,
  getTimelineMessageWithText,
  sendTextMessage,
  typeIntoInput,
  waitForEnabledComposer,
} from '../../helpers.node.ts';

const FIXTURES = join(__dirname, '..', '..', '..', '..', 'fixtures');

type Entry = { el: Element; frames: Array<Keyframe> };
type Logged = { __motion: Array<Entry> };
type Run = <A extends Array<unknown>, R>(
  fn: (...args: A) => R,
  ...args: A
) => Promise<Awaited<R>>;

/**
 * Signal ve modlar preload'un izole dünyasında çalışır: Redux, IPC ve
 * Element.prototype orada. Fonksiyon kaynağı o bağlamda çalıştırılır.
 */
async function isolated(page: Page): Promise<Run> {
  const cdp = await page.context().newCDPSession(page);
  const contexts = new Array<{ id: number; name: string }>();
  cdp.on('Runtime.executionContextCreated', ev => {
    contexts.push({ id: ev.context.id, name: ev.context.name });
  });
  await cdp.send('Runtime.enable');
  const world = contexts.find(c => c.name.includes('Isolated'));
  if (!world) throw new Error('izole bağlam yok');
  const run: Run = async (fn, ...args) => {
    const { result, exceptionDetails } = await cdp.send('Runtime.evaluate', {
      // tsx adlı fonksiyonlara __name ekler; sayfada karşılığı yok.
      expression: `(globalThis.__name ??= f => f, (${fn.toString()})(...${JSON.stringify(args)}))`,
      contextId: world.id,
      awaitPromise: true,
      returnByValue: true,
    });
    if (exceptionDetails) {
      throw new Error(
        exceptionDetails.exception?.description ?? exceptionDetails.text
      );
    }
    return result.value;
  };
  // Element.animate çağrılarını kaydet: efektler kısa, yoklama kaçırabilir.
  await run(() => {
    const w = window as unknown as Logged;
    w.__motion = [];
    const original = Element.prototype.animate;
    Element.prototype.animate = function patched(this: Element, ...rest) {
      const [frames] = rest;
      w.__motion.push({
        el: this,
        frames: Array.isArray(frames) ? frames : [],
      });
      return original.apply(this, rest);
    };
  });
  return run;
}

function mark(run: Run): Promise<number> {
  return run(() => (window as unknown as Logged).__motion.length);
}

async function waitMotion(
  run: Run,
  selector: string,
  since: number
): Promise<void> {
  await expect
    .poll(
      () =>
        run(
          (sel, from) =>
            (window as unknown as Logged).__motion
              .slice(from)
              .some(e => e.el.matches(sel)),
          selector,
          since
        ),
      { timeout: 5000, message: `efekt bekleniyor: ${selector}` }
    )
    .toBe(true);
}

describe('mods/appearance hareket stüdyosu', function (this: Mocha.Suite) {
  this.timeout(durations.MINUTE * 6);

  let bootstrap: Bootstrap;
  let app: App;
  let group: Group;

  beforeEach(async () => {
    bootstrap = new Bootstrap();
    await bootstrap.init();
    await writeFile(
      join(bootstrap.getAbsoluteAttachmentPath(''), '..', 'mods.json'),
      JSON.stringify({
        'studio.motion': { mode: 'Akıcı', duration: 650, budget: false },
      })
    );
    // Grup, masaüstü storage'a yazmadan önce kurulmalı (mock sunucu kısıtı).
    const [friend, second] = bootstrap.contacts as [
      PrimaryDevice,
      PrimaryDevice,
    ];
    group = await createGroup(
      bootstrap.phone,
      [friend, second],
      'Hareket grubu'
    );
    app = await bootstrap.link();
  });

  afterEach(async function (this: Mocha.Context) {
    await bootstrap.maybeSaveLogs(this.currentTest, app);
    await app.close();
    await bootstrap.teardown();
  });

  it('mesaj ve medya hareketleri', async () => {
    const { contacts, desktop } = bootstrap;
    const [friend, second] = contacts as [PrimaryDevice, PrimaryDevice];
    const page = await app.getWindow();
    const run = await isolated(page);
    const shotDir = process.env.MODS_SCREENSHOT_DIR;
    const shot = async (name: string) => {
      if (shotDir) {
        await page.screenshot({ path: join(shotDir, `motion-${name}.png`) });
      }
    };
    /** Seçiciye uyan çalışan efektleri %40'ta dondurur, çeker, bitirir. */
    const freeze = async (name: string, selector: string) => {
      const count = await run(sel => {
        const list = document.getAnimations().filter(a => {
          const target = (a.effect as KeyframeEffect | null)?.target;
          return (
            target instanceof Element &&
            target.matches(sel) &&
            a.playState === 'running'
          );
        });
        for (const a of list) {
          a.pause();
          a.currentTime = Number(a.effect?.getTiming().duration) * 0.4;
        }
        return list.length;
      }, selector);
      await shot(name);
      await run(() =>
        document
          .getAnimations()
          .forEach(a => a.playState === 'paused' && a.finish())
      );
      return count;
    };

    await sendTextMessage({
      from: friend,
      to: { group, members: [friend, second] },
      text: 'Grup açıldı',
      desktop,
    });

    // --- Gelen içerik: alıntı, spoiler, sesli mesaj, GIF, video ---
    await friend.sendText(desktop, 'Alıntılanacak mesaj');
    const hidden = 'gizli kelime '.repeat(24).trim();
    const spoilerBody = `Başlangıç ${hidden} son`;
    const spoilerTime = bootstrap.getTimestamp();
    await friend.sendRaw(
      desktop,
      {
        content: {
          dataMessage: {
            ...EMPTY_DATA_MESSAGE,
            body: spoilerBody,
            bodyRanges: [
              {
                start: 'Başlangıç '.length,
                length: hidden.length,
                associatedValue: { style: Proto.BodyRange.Style.SPOILER },
              },
            ],
            timestamp: BigInt(spoilerTime),
          },
        },
        pniSignatureMessage: null,
        senderKeyDistributionMessage: null,
      },
      { timestamp: spoilerTime }
    );
    const voice = await bootstrap.encryptAndStoreAttachmentOnCDN(
      await readFile(join(FIXTURES, 'incompetech-com-Agnus-Dei-X.mp3')),
      AUDIO_MPEG
    );
    const voiceTime = bootstrap.getTimestamp();
    await sendTextMessage({
      from: friend,
      to: desktop,
      desktop,
      text: undefined,
      attachments: [
        { ...voice, flags: Proto.AttachmentPointer.Flags.VOICE_MESSAGE },
      ],
      timestamp: voiceTime,
    });
    const gif = await bootstrap.encryptAndStoreAttachmentOnCDN(
      await readFile(join(FIXTURES, 'cat-gif.mp4')),
      VIDEO_MP4
    );
    const gifTime = bootstrap.getTimestamp();
    await sendTextMessage({
      from: friend,
      to: desktop,
      desktop,
      text: 'GIF',
      attachments: [
        {
          ...gif,
          flags: Proto.AttachmentPointer.Flags.GIF,
          width: 400,
          height: 300,
        },
      ],
      timestamp: gifTime,
    });
    const video = await bootstrap.encryptAndStoreAttachmentOnCDN(
      await readFile(join(FIXTURES, 'ghost-kitty.mp4')),
      VIDEO_MP4
    );
    const videoTime = bootstrap.getTimestamp();
    await sendTextMessage({
      from: friend,
      to: desktop,
      desktop,
      text: 'Video',
      attachments: [{ ...video, width: 568, height: 320 }],
      timestamp: videoTime,
    });

    await clickOnConversation(page, friend);
    await getMessageInTimelineByTimestamp(page, videoTime).waitFor();
    // Test ortamı azaltılmış hareketle açılır: hiçbir efekt oynamamalı.
    const reduced = await mark(run);
    const firstInput = await waitForEnabledComposer(page);
    await typeIntoInput(firstInput, 'Sessiz gönderim', '');
    await firstInput.press('Enter');
    await getTimelineMessageWithText(page, 'Sessiz gönderim').waitFor();
    await page.waitForTimeout(500);
    assert.equal(await mark(run), reduced, 'azaltılmış harekette efekt yok');

    await page.emulateMedia({ reducedMotion: 'no-preference' });
    const env = await run(() => ({
      hidden: document.hidden,
      reduce: matchMedia('(prefers-reduced-motion: reduce)').matches,
      studio: document.documentElement.dataset.studio,
    }));
    assert.deepEqual(env, { hidden: false, reduce: false, studio: 'Akıcı' });

    // --- 81: gönderim uçuşu ---
    const flight = async (name: string, text: string) => {
      const since = await mark(run);
      const input = await waitForEnabledComposer(page);
      await typeIntoInput(input, text, '');
      await input.press('Enter');
      await waitMotion(run, '.module-message__container--outgoing', since);
      await freeze(`81-${name}`, '.module-message__container--outgoing');
      const ok = await run(
        (from, needle) =>
          (window as unknown as Logged).__motion
            .slice(from)
            .filter(e => e.el.matches('.module-message__container--outgoing'))
            .every(e => (e.el.textContent ?? '').includes(needle.slice(0, 20))),
        since,
        text
      );
      assert.isTrue(ok, `${name}: uçan balon yeni mesaj olmalı`);
      await getTimelineMessageWithText(page, text.slice(0, 20)).waitFor();
    };
    await flight('tek-satir', 'Tek satır');
    await flight(
      'uzun',
      'Uzun metin ' + 'satır kıran uzun bir cümle '.repeat(30)
    );

    const sendPhoto = async (name: string, file: string, text: string) => {
      await page
        .getByTestId('attachfile-input')
        .setInputFiles([join(FIXTURES, file)]);
      await page
        .locator('.module-attachments__rail .module-image[data-loaded]')
        .waitFor();
      await flight(name, text);
      await expect(
        getLoadedImagesInside(getTimelineMessageWithText(page, text))
      ).toHaveCount(1);
    };
    await sendPhoto('ekli-dikey', '50x1000-teal.jpeg', 'Dikey görsel');
    await sendPhoto('ekli-yatay', '1000x50-green.jpeg', 'Yatay görsel');
    await sendPhoto('ekli-kucuk', 'kitten-1-64-64.jpg', 'Küçük görsel');

    const quoted = await getTimelineMessageWithText(page, 'Alıntılanacak mesaj')
      .locator('xpath=ancestor::*[@data-message-id][1]')
      .getAttribute('data-message-id');
    assert.ok(quoted);
    await run(id => {
      const holder = document.querySelector('[id^="conversation-"]');
      const conversationId = holder?.id.slice('conversation-'.length);
      if (conversationId)
        void window.reduxActions.composer.setQuoteByMessageId(
          conversationId,
          id
        );
    }, quoted);
    await page.locator('.CompositionArea .module-quote').first().waitFor();
    await flight('alintili', 'Alıntılı yanıt');

    // --- 89: fotoğraf açılışı farklı oranlarda ---
    const lightbox = page.locator('#lightbox');
    const openPhoto = async (name: string, message: Locator) => {
      await message.scrollIntoViewIfNeeded();
      const tile = message.locator('.module-image').first();
      // GIF zaman çizelgesinde <video> olarak oynar.
      await message
        .locator(
          'img.module-image__image[data-loaded="true"], .module-image video'
        )
        .first()
        .waitFor();
      await tile.evaluate(el => el.setAttribute('data-motion-tile', ''));
      const since = await mark(run);
      await tile.click();
      await waitMotion(run, '.Lightbox__object', since);
      // İlk karede görünen (kırpılmış, ölçeklenmiş) kutu küçük görselle örtüşür.
      const start = await run(() => {
        const a = document.getAnimations().find(x => {
          const t = (x.effect as KeyframeEffect | null)?.target;
          return t instanceof Element && t.matches('.Lightbox__object');
        });
        const el = (a?.effect as KeyframeEffect | undefined)?.target;
        if (!a || !el) return undefined;
        a.pause();
        a.currentTime = 0;
        const box = el.getBoundingClientRect();
        const clip = getComputedStyle(el).clipPath;
        // inset(0px round r) gibi kısaltılmış biçimde ikinci değer yok.
        const [top = 0, side = top] = (
          clip.split('round')[0]?.match(/-?[\d.]+/g) ?? []
        ).map(Number);
        // offsetWidth tam sayıya yuvarlar; gerçek genişlik gerekir.
        const scale = box.width / parseFloat(getComputedStyle(el).width);
        const tileEl = document.querySelector('[data-motion-tile]');
        const from = tileEl?.getBoundingClientRect();
        tileEl?.removeAttribute('data-motion-tile');
        const result = {
          source: from
            ? {
                x: from.left,
                y: from.top,
                width: from.width,
                height: from.height,
              }
            : undefined,
          left: box.left + side * scale,
          top: box.top + top * scale,
          width: box.width - 2 * side * scale,
          height: box.height - 2 * top * scale,
        };
        a.play();
        return result;
      });
      assert.ok(start?.source, `${name}: açılış efekti yok`);
      const { source } = start;
      assert.closeTo(start.left, source.x, 3, `${name}: sol`);
      assert.closeTo(start.top, source.y, 3, `${name}: üst`);
      assert.closeTo(start.width, source.width, 3, `${name}: genişlik`);
      assert.closeTo(start.height, source.height, 3, `${name}: yükseklik`);
      await freeze(`89-${name}`, '.Lightbox__object');
      await page.keyboard.press('Escape');
      await lightbox.waitFor({ state: 'hidden' });
    };
    await openPhoto('dikey', getTimelineMessageWithText(page, 'Dikey görsel'));
    await openPhoto('yatay', getTimelineMessageWithText(page, 'Yatay görsel'));
    await openPhoto('kucuk', getTimelineMessageWithText(page, 'Küçük görsel'));
    await openPhoto('gif', getMessageInTimelineByTimestamp(page, gifTime));
    await openPhoto('video', getMessageInTimelineByTimestamp(page, videoTime));

    // --- 94: satır kıran spoiler dokunulan noktadan açılır ---
    const spoilerMessage = getMessageInTimelineByTimestamp(page, spoilerTime);
    await spoilerMessage.scrollIntoViewIfNeeded();
    const spoiler = spoilerMessage.locator(
      '[data-spoiler][aria-expanded=false]'
    );
    const lines = await spoiler.evaluate(el =>
      Array.from(el.getClientRects(), r => ({
        x: r.left + r.width / 2,
        y: r.top + r.height / 2,
      }))
    );
    assert.isAbove(lines.length, 1, 'spoiler birden çok satıra yayılmalı');
    const tap = lines[1];
    assert.ok(tap);
    let since = await mark(run);
    await page.mouse.click(tap.x, tap.y);
    await waitMotion(run, '[data-spoiler]', since);
    const center = await run(
      (from, x, y) => {
        const entry = (window as unknown as Logged).__motion
          .slice(from)
          .find(e => e.el.matches('[data-spoiler]'));
        if (!entry) return undefined;
        const box = entry.el.getBoundingClientRect();
        const first = String(entry.frames[0]?.clipPath ?? '');
        const [, cx = 0, cy = 0] = (first.match(/-?[\d.]+/g) ?? []).map(Number);
        return { dx: box.left + cx - x, dy: box.top + cy - y };
      },
      since,
      tap.x,
      tap.y
    );
    assert.ok(center);
    assert.closeTo(center.dx, 0, 1);
    assert.closeTo(center.dy, 0, 1);
    await freeze('94-spoiler', '[data-spoiler]');
    await expect(spoiler).toHaveCount(0);

    // --- 102: başlıktan profil paneline paylaşılan avatar ---
    const avatar = async (name: string) => {
      const header = page.locator('.module-ConversationHeader__header__avatar');
      await header.waitFor();
      const before = await mark(run);
      await header.click();
      await waitMotion(run, '.StudioAvatarGhost', before);
      await freeze(`102-${name}`, '.StudioAvatarGhost');
      const target = page.locator('.ConversationDetailsHeader .module-Avatar');
      await expect(target).toBeVisible();
      await expect(page.locator('.StudioAvatarGhost')).toHaveCount(0);
      const [ghost, land] = await run(from => {
        const entry = (window as unknown as Logged).__motion
          .slice(from)
          .find(e => e.el.matches('.StudioAvatarGhost'));
        const real = document
          .querySelector('.ConversationDetailsHeader .module-Avatar')
          ?.getBoundingClientRect();
        const ghostEl = entry?.el as HTMLElement | undefined;
        return [
          ghostEl
            ? {
                x: parseFloat(ghostEl.style.left),
                y: parseFloat(ghostEl.style.top),
              }
            : undefined,
          real ? { x: real.left, y: real.top } : undefined,
        ];
      }, before);
      assert.ok(ghost && land, `${name}: hayalet ve hedef`);
      assert.closeTo(ghost.x, land.x, 2, `${name}: yatay varış`);
      assert.closeTo(ghost.y, land.y, 2, `${name}: dikey varış`);
      await page.locator('.ConversationPanel__header__back-button').click();
      await target.waitFor({ state: 'detached' });
    };
    await avatar('kisi');

    // --- 88: basılı tut, yukarı kilitle, sola iptal (sahte mikrofon) ---
    await run(() => {
      const ipc = window.IPC as unknown as Record<string, unknown>;
      ipc.getMediaPermissions = async () => true;
      ipc.getMediaAccessStatus = async () => 'granted';
      navigator.mediaDevices.getUserMedia = async () => {
        const context = new AudioContext();
        const tone = context.createOscillator();
        const sink = context.createMediaStreamDestination();
        tone.connect(sink);
        tone.start();
        return sink.stream;
      };
    });
    const recorder = page.locator('.RecordingComposer');
    const audioCount = () =>
      getTimeline(page)
        .locator('.module-message--outgoing .module-message__audio-attachment')
        .count();
    const pressMic = async () => {
      const mic = page.locator('.AudioCapture button');
      const box = await mic.boundingBox();
      assert.ok(box);
      const x = box.x + box.width / 2;
      const y = box.y + box.height / 2;
      await page.mouse.move(x, y);
      await page.mouse.down();
      await recorder.waitFor();
      return { x, y };
    };

    // Basılı tut + yukarı: kilitlenir, bırakınca kayıt sürer.
    let start = await pressMic();
    await page.locator('.StudioMicLock').waitFor();
    await shot('88-basili');
    await page.mouse.move(start.x, start.y - 60, { steps: 6 });
    await page.locator('.StudioMicLock--locked').waitFor();
    await shot('88-kilitli');
    await page.mouse.up();
    await page.waitForTimeout(400);
    await expect(recorder).toBeVisible();
    await recorder.getByRole('button').first().click();
    await recorder.waitFor({ state: 'detached' });

    // Basılı tut + sola: iptal, mesaj gitmez.
    const sentBefore = await audioCount();
    start = await pressMic();
    await page.mouse.move(start.x - 130, start.y, { steps: 6 });
    await recorder.waitFor({ state: 'detached' });
    await page.mouse.up();
    await page.waitForTimeout(400);
    await expect(recorder).toHaveCount(0);
    assert.equal(
      await audioCount(),
      sentBefore,
      'iptal edilen kayıt gitmemeli'
    );

    // Basılı tut + bırak: gönderilir.
    start = await pressMic();
    await page.waitForTimeout(700);
    await page.mouse.up();
    await recorder.waitFor({ state: 'detached' });
    await expect.poll(audioCount, { timeout: 10_000 }).toBe(sentBefore + 1);

    // Kısa dokunuş: Signal'in eller serbest kaydı aynen kalır.
    await page.locator('.AudioCapture button').click();
    await recorder.waitFor();
    await page.waitForTimeout(400);
    await expect(recorder).toBeVisible();
    await recorder.getByRole('button').first().click();
    await recorder.waitFor({ state: 'detached' });

    // --- 114: oynatılan mesaj görünür alandan çıkınca mini oynatıcı ---
    const voiceMessage = getMessageInTimelineByTimestamp(page, voiceTime);
    await voiceMessage.scrollIntoViewIfNeeded();
    await voiceMessage
      .getByRole('button', { name: 'Ses eklentisini oynat' })
      .click();
    const player = page.locator('.MiniPlayer--flow');
    await page.waitForTimeout(800);
    await expect(player).toHaveCount(0);
    since = await mark(run);
    // Sesli mesaj eski: en alta inince görünür alandan çıkar.
    await getTimeline(page).evaluate(el =>
      el.scrollTo({ top: el.scrollHeight })
    );
    await player.waitFor();
    await expect(voiceMessage).not.toBeInViewport();
    await shot('114-gorunur');
    await voiceMessage.scrollIntoViewIfNeeded();
    await waitMotion(run, '.MiniPlayer--flow', since);
    await freeze('114-cikis', '.MiniPlayer--flow');
    await expect(player).toHaveCount(0);

    // --- 102 grup ve not-to-self, 81 grup ---
    await getLeftPane(page).locator(`[data-testid="${group.id}"]`).click();
    await getTimelineMessageWithText(page, 'Grup açıldı').waitFor();
    await flight('grup', 'Gruba yanıt');
    await avatar('grup');

    await run(() => {
      const id = window.ConversationController.getOurConversationIdOrThrow();
      window.reduxActions.conversations.showConversation({
        conversationId: id,
      });
    });
    await page
      .locator('.module-ConversationHeader__header__info__title')
      .filter({ hasText: 'Kendime Not' })
      .waitFor();
    await avatar('not');
  });
});
