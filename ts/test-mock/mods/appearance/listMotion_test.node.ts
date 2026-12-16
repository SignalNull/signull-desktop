// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- mod kodu Signal'e ait değil
// oxlint-disable no-undef -- evaluate gövdeleri tarayıcıda çalışır

// Hareket stüdyosu liste ve gezinme maddeleri gerçek uygulamada:
// 103 sabit sohbet sürükle-bırak, Escape iptali, klavyeyle sıralama;
// 107 arama kutusu; 108 klasör geçişi (hızlı tıklama, dar liste);
// 109 başka cihazdan sabitleme; 110 sanallaştırılmış listede ardışık arşiv;
// 118 Sade profil. Ekran görüntüsü: MODS_SCREENSHOT_DIR.
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { assert } from 'chai';
import type { Page } from 'playwright';
import { v4 as generateUuid } from 'uuid';
import { Proto, StorageState } from '@signalapp/mock-server';
import type { PrimaryDevice } from '@signalapp/mock-server';

import * as durations from '../../../util/durations/index.std.ts';
import { uuidToBytes } from '../../../util/uuidToBytes.std.ts';
import { Bootstrap } from '../../bootstrap.node.ts';
import type { App } from '../../playwright.node.ts';
import { getLeftPane } from '../../helpers.node.ts';

const ITEM = '.module-conversation-list__item--contact-or-conversation';

function lastAci(contacts: ReadonlyArray<PrimaryDevice>): string {
  const last = contacts.at(-1);
  if (!last) throw new Error('kişi yok');
  return last.device.aci;
}

type Isolated = (expression: string) => Promise<unknown>;

// Signal ve modlar preload'un izole dünyasında çalışır (reduxStore orada).
async function isolatedWorld(page: Page): Promise<Isolated> {
  const cdp = await page.context().newCDPSession(page);
  const contexts = new Array<{ id: number; name: string }>();
  cdp.on('Runtime.executionContextCreated', ev => {
    contexts.push({ id: ev.context.id, name: ev.context.name });
  });
  await cdp.send('Runtime.enable');
  const world = contexts.find(c => c.name.includes('Isolated'));
  if (!world) throw new Error('izole bağlam yok');
  return async expression => {
    const { result, exceptionDetails } = await cdp.send('Runtime.evaluate', {
      expression,
      contextId: world.id,
      awaitPromise: true,
      returnByValue: true,
    });
    if (exceptionDetails) {
      throw new Error(exceptionDetails.exception?.description ?? 'hata');
    }
    return result.value;
  };
}

async function writeMods(
  bootstrap: Bootstrap,
  settings: Record<string, unknown>
): Promise<void> {
  await writeFile(
    join(bootstrap.getAbsoluteAttachmentPath(''), '..', 'mods.json'),
    JSON.stringify(settings)
  );
}

function storage(bootstrap: Bootstrap, pinned: number): StorageState {
  const { phone, contacts } = bootstrap;
  let state = StorageState.getEmpty().updateAccount({
    profileKey: phone.profileKey.serialize(),
    givenName: phone.profileName,
  });
  for (const contact of contacts) {
    state = state.addContact(contact, {
      whitelisted: true,
      identityKey: contact.publicKey.serialize(),
      profileKey: contact.profileKey.serialize(),
      givenName: contact.profileName,
    });
  }
  for (const contact of contacts.slice(0, pinned)) state = state.pin(contact);
  for (const [name, position, individual] of [
    ['Kişiler', 1, true],
    ['Gruplar', 2, false],
  ] as const) {
    state = state.addRecord({
      type: Proto.ManifestRecord.Identifier.Type.CHAT_FOLDER,
      record: {
        chatFolder: {
          id: uuidToBytes(generateUuid()),
          folderType: Proto.ChatFolderRecord.FolderType.CUSTOM,
          name,
          position,
          showOnlyUnread: false,
          showMutedChats: true,
          includeAllIndividualChats: individual,
          includeAllGroupChats: !individual,
          includedRecipients: [],
          excludedRecipients: [],
          deletedAtTimestampMs: 0n,
        },
      },
    });
  }
  return state;
}

describe('mods/appearance hareket', function (this: Mocha.Suite) {
  this.timeout(durations.MINUTE * 4);

  let bootstrap: Bootstrap;
  let app: App | undefined;

  afterEach(async function (this: Mocha.Context) {
    if (app) {
      await bootstrap.maybeSaveLogs(this.currentTest, app);
      await app.close();
    }
    app = undefined;
    await bootstrap.teardown();
  });

  it('Akıcı: sürükleme, klasör, sabitleme ve arşiv geçişleri', async () => {
    bootstrap = new Bootstrap({ contactCount: 30 });
    await bootstrap.init();
    // Test makinesinde uzun kareler bütçe molasını sık tetikler; geçişleri ölçmek için kapalı.
    await writeMods(bootstrap, {
      'studio.motion': { mode: 'Akıcı', budget: false },
    });
    await bootstrap.phone.setStorageState(storage(bootstrap, 3));
    app = await bootstrap.link();
    const page = await app.getWindow();
    // Test ortamı azaltılmış hareketi öykünüyor; geçişleri ölçmek için kapat.
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    const run = await isolatedWorld(page);
    const shot = async (name: string) => {
      const dir = process.env.MODS_SCREENSHOT_DIR;
      if (dir) await page.screenshot({ path: join(dir, `motion-${name}.png`) });
    };
    const leftPane = getLeftPane(page);
    await leftPane
      .getByRole('radio', { name: /^(Tüm sohbetler|All chats)/ })
      .first()
      .click();

    const { contacts, desktop } = bootstrap;
    for (const contact of contacts.slice(3)) {
      // oxlint-disable-next-line no-await-in-loop -- sıra önemli
      await contact.sendText(desktop, 'Merhaba ' + contact.profileName);
    }
    // Eşitlenen klasörler gelince Signal bazen başka klasörü seçiyor
    // (zamanlamaya bağlı); son mesaj görünene dek 'Tüm sohbetler'e dön.
    const all = leftPane
      .getByRole('radio', { name: /^(Tüm sohbetler|All chats)/ })
      .first();
    const newest = leftPane.getByTestId(lastAci(contacts));
    for (let i = 0; i < 20; i += 1) {
      // oxlint-disable-next-line no-await-in-loop -- yoklama
      if (await newest.isVisible()) break;
      // oxlint-disable-next-line no-await-in-loop -- yoklama
      await all.click();
      // oxlint-disable-next-line no-await-in-loop -- yoklama
      await page.waitForTimeout(500);
    }
    await newest.waitFor();

    // Animasyon sayacı: modların Element.prototype'ı izole dünyada.
    await run(`(() => {
      const probe = (window.__motion = { rows: 0, list: 0, collapse: 0 });
      const original = Element.prototype.animate;
      Element.prototype.animate = function (...args) {
        if (this.matches('[role=row]:has(> [role=gridcell])')) probe.rows += 1;
        if (this.matches('.module-conversation-list')) probe.list += 1;
        if (this.matches('.StudioCollapse')) probe.collapse += 1;
        return original.apply(this, args);
      };
    })()`);
    const probe = async () =>
      (await run('window.__motion')) as {
        rows: number;
        list: number;
        collapse: number;
      };
    const pins = async () =>
      (await run(
        'window.reduxStore.getState().items.pinnedConversationIds'
      )) as Array<string>;
    const selected = async () =>
      run('window.reduxStore.getState().conversations.selectedConversationId');

    // --- 103: sürükle-bırak -------------------------------------------------
    const initial = await pins();
    assert.lengthOf(initial, 3);
    const row = (id: string) => leftPane.locator(`${ITEM}[data-id="${id}"]`);
    const box = await row(initial[0] ?? '').boundingBox();
    assert.isNotNull(box);
    const x = (box?.x ?? 0) + 40;
    const y = (box?.y ?? 0) + (box?.height ?? 0) / 2;
    const h = box?.height ?? 72;
    await page.mouse.move(x, y);
    await page.mouse.down();
    for (let i = 1; i <= 8; i += 1) {
      // oxlint-disable-next-line no-await-in-loop -- işaretçi adımları
      await page.mouse.move(x, y + (h * 1.4 * i) / 8);
    }
    const shifted = await page.evaluate(
      sel =>
        [...document.querySelectorAll<HTMLElement>(sel)].map(
          el => getComputedStyle(el).translate
        ),
      '[data-studio-shift]'
    );
    assert.isTrue(
      shifted.some(t => t !== 'none' && t !== '0px'),
      'komşu satır yer açmalı'
    );
    await shot('1-drag');
    await page.mouse.up();
    let order = initial;
    for (let i = 0; i < 50 && order[0] === initial[0]; i += 1) {
      // oxlint-disable-next-line no-await-in-loop -- yoklama
      await page.waitForTimeout(100);
      // oxlint-disable-next-line no-await-in-loop -- yoklama
      order = await pins();
    }
    assert.deepEqual(order, [initial[1], initial[0], initial[2]]);
    assert.isUndefined(await selected(), 'bırakma tıklama sayılmamalı');

    // Escape iptali
    const second = await row(order[0] ?? '').boundingBox();
    const sx = (second?.x ?? 0) + 40;
    const sy = (second?.y ?? 0) + h / 2;
    await page.mouse.move(sx, sy);
    await page.mouse.down();
    for (let i = 1; i <= 6; i += 1) {
      // oxlint-disable-next-line no-await-in-loop -- işaretçi adımları
      await page.mouse.move(sx, sy + (h * 1.5 * i) / 6);
    }
    await page.keyboard.press('Escape');
    await page.mouse.up();
    await page.waitForTimeout(700);
    assert.deepEqual(await pins(), order);
    assert.isUndefined(await selected());
    assert.strictEqual(
      await page.locator('[data-studio-shift],[data-studio-dragging]').count(),
      0
    );

    // Klavye: odaktaki sabit sohbeti bir aşağı taşı.
    await row(order[0] ?? '').focus();
    await page.keyboard.press('Alt+Shift+ArrowDown');
    let keyed = order;
    for (let i = 0; i < 50 && keyed[0] === order[0]; i += 1) {
      // oxlint-disable-next-line no-await-in-loop -- yoklama
      await page.waitForTimeout(100);
      // oxlint-disable-next-line no-await-in-loop -- yoklama
      keyed = await pins();
    }
    assert.deepEqual(keyed, [order[1], order[0], order[2]]);
    await page
      .locator('.StudioLive', { hasText: 'sıraya taşındı' })
      .waitFor({ state: 'attached' });
    await page.waitForTimeout(600);

    // --- 109: başka cihazdan sabitleme kaldırma -----------------------------
    const before = await probe();
    const { phone } = bootstrap;
    const [, , third] = contacts as [
      PrimaryDevice,
      PrimaryDevice,
      PrimaryDevice,
    ];
    const synced = await phone.expectStorageState('sabitleme');
    await phone.setStorageState(synced.unpin(third));
    await phone.sendFetchStorage({ timestamp: bootstrap.getTimestamp() });
    let afterPins = await pins();
    for (let i = 0; i < 80 && afterPins.length === 3; i += 1) {
      // oxlint-disable-next-line no-await-in-loop -- yoklama
      await page.waitForTimeout(100);
      // oxlint-disable-next-line no-await-in-loop -- yoklama
      afterPins = await pins();
    }
    assert.lengthOf(afterPins, 2);
    await page.waitForTimeout(400);
    assert.isAbove((await probe()).rows, before.rows, 'senkronda FLIP');

    // --- 108: hızlı ardışık klasör geçişi ve dar liste ----------------------
    const listBefore = (await probe()).list;
    await leftPane.getByRole('radio', { name: 'Gruplar' }).click();
    await leftPane.getByRole('radio', { name: 'Kişiler' }).click();
    await leftPane
      .getByRole('radio', { name: /^(Tüm sohbetler|All chats)/ })
      .first()
      .click();
    await page.waitForTimeout(900);
    assert.isAtLeast((await probe()).list - listBefore, 2);
    const settled = await page
      .locator('.module-left-pane .module-conversation-list')
      .evaluate(el => {
        const style = getComputedStyle(el);
        return [style.translate, style.opacity];
      });
    assert.include(['none', '0px'], settled[0]);
    assert.strictEqual(settled[1], '1');

    // Sol paneli tutamaçtan sürükleyerek dar görünüme al (yalnız avatarlar).
    const handle = page.locator('.NavSidebar__DragHandle').first();
    const resize = async (dx: number) => {
      const grip = await handle.boundingBox();
      const gx = (grip?.x ?? 0) + (grip?.width ?? 0) / 2;
      const gy = (grip?.y ?? 0) + (grip?.height ?? 0) / 2;
      await page.mouse.move(gx, gy);
      await page.mouse.down();
      await page.mouse.move(gx + dx / 2, gy, { steps: 4 });
      await page.mouse.move(gx + dx, gy, { steps: 4 });
      await page.mouse.up();
    };
    await resize(-260);
    const trigger = leftPane.locator(
      '.module-left-pane__chatFolders [role=combobox]'
    );
    await trigger.waitFor();
    const narrowBefore = (await probe()).list;
    await trigger.click();
    await page.getByRole('option', { name: 'Kişiler' }).click();
    await page.waitForTimeout(600);
    assert.isAbove((await probe()).list, narrowBefore, 'dar görünümde geçiş');
    const overflow = await page
      .locator('.module-left-pane .module-conversation-list')
      .evaluate(el => {
        // Geçiş bitince liste panelin dışına taşmamalı.
        const pane = el.closest('.module-left-pane');
        return pane
          ? el.getBoundingClientRect().right -
              pane.getBoundingClientRect().right
          : 0;
      });
    assert.isAtMost(overflow, 0.5, 'dar listede yatay taşma olmamalı');
    await shot('2-narrow');
    await resize(260);
    await leftPane
      .getByRole('radio', { name: /^(Tüm sohbetler|All chats)/ })
      .first()
      .click();
    await page.waitForTimeout(600);

    // --- 103: klasör düğmesini sürükleyerek sırala ---------------------------
    const folderNames = async () =>
      (await run(`(() => {
        const s = window.reduxStore.getState().chatFolders.currentChatFolders;
        return Object.values(s.lookup ?? {})
          .sort((a, b) => a.position - b.position)
          .map(f => f.name);
      })()`)) as Array<string>;
    const people = await leftPane
      .getByRole('radio', { name: 'Kişiler' })
      .boundingBox();
    const groups = await leftPane
      .getByRole('radio', { name: 'Gruplar' })
      .boundingBox();
    const fy = (people?.y ?? 0) + (people?.height ?? 0) / 2;
    const fx = (people?.x ?? 0) + (people?.width ?? 0) / 2;
    const tx = (groups?.x ?? 0) + (groups?.width ?? 0) * 0.8;
    const namesBefore = await folderNames();
    await page.mouse.move(fx, fy);
    await page.mouse.down();
    await page.mouse.move((fx + tx) / 2, fy, { steps: 4 });
    await page.mouse.move(tx, fy, { steps: 4 });
    await page.mouse.up();
    let namesAfter = namesBefore;
    for (
      let i = 0;
      i < 50 && namesAfter.join() === namesBefore.join();
      i += 1
    ) {
      // oxlint-disable-next-line no-await-in-loop -- yoklama
      await page.waitForTimeout(100);
      // oxlint-disable-next-line no-await-in-loop -- yoklama
      namesAfter = await folderNames();
    }
    assert.isBelow(
      namesAfter.indexOf('Gruplar'),
      namesAfter.indexOf('Kişiler'),
      'klasör sırası değişmeli'
    );
    await page.waitForTimeout(800);
    assert.strictEqual(
      await page.locator('[data-studio-shift],[data-studio-dragging]').count(),
      0
    );
    await leftPane
      .getByRole('radio', { name: /^(Tüm sohbetler|All chats)/ })
      .first()
      .click();
    await page.waitForTimeout(400);

    // --- 110: sanallaştırılmış listede hızlı ardışık arşiv -----------------
    const archive = (await run(`(() => {
      const state = window.reduxStore.getState();
      const pinned = new Set(state.items.pinnedConversationIds);
      const list = document.querySelector('#LeftPane .module-conversation-list').getBoundingClientRect();
      const items = [...document.querySelectorAll('#LeftPane ${ITEM}[data-id]')];
      const rendered = new Set(items.map(el => el.dataset.id));
      // Görünür alandaki satırlar (overscan hariç), ekran sırasıyla.
      const visible = items
        .filter(el => {
          const r = el.getBoundingClientRect();
          return r.top >= list.top && r.bottom <= list.bottom && !pinned.has(el.dataset.id);
        })
        .slice(0, 3)
        .map(el => el.dataset.id);
      const hidden = Object.values(state.conversations.conversationLookup).find(
        c => c.type === 'direct' && c.activeAt && !pinned.has(c.id) && !c.isArchived && !rendered.has(c.id)
      );
      return { visible, hidden: hidden?.id ?? null };
    })()`)) as { visible: Array<string>; hidden: string | null };
    assert.lengthOf(archive.visible, 3);
    assert.isNotNull(archive.hidden, 'ekran dışı satır olmalı');
    const archiveBefore = await probe();
    await run(`(() => {
      for (const id of ${JSON.stringify([
        archive.visible[0],
        archive.hidden,
        archive.visible[1],
        archive.visible[2],
      ])}) window.reduxActions.conversations.onArchive(id);
      return true;
    })()`);
    await page.waitForTimeout(1200);
    const after = await probe();
    assert.isAbove(after.collapse, archiveBefore.collapse, 'yer daralmalı');
    assert.isAbove(after.rows, archiveBefore.rows, 'satırlar kaymalı');
    const layout = await page.evaluate(sel => {
      const rows = [...document.querySelectorAll<HTMLElement>(sel)];
      return {
        placeholders: document.querySelectorAll('.StudioCollapse').length,
        moving: rows.filter(r => {
          const t = getComputedStyle(r).translate;
          return t !== 'none' && t !== '0px';
        }).length,
        boxes: rows
          .map(r => r.getBoundingClientRect())
          .filter(r => r.height > 0)
          .map(r => [r.top, r.bottom]),
      };
    }, '#LeftPane .module-conversation-list [role=row]:has(> [role=gridcell])');
    assert.strictEqual(layout.placeholders, 0);
    assert.strictEqual(layout.moving, 0);
    const sorted = [...layout.boxes].sort((a, b) => (a[0] ?? 0) - (b[0] ?? 0));
    sorted.slice(1).forEach((rect, i) => {
      assert.isAtMost(
        sorted[i]?.[1] ?? 0,
        (rect[0] ?? 0) + 0.5,
        'üst üste satır'
      );
    });
    const counts = await Promise.all(
      archive.visible.map(id => row(id).count())
    );
    assert.deepEqual(counts, [0, 0, 0]);
    await shot('3-archived');

    // --- 107: arama kutusu ---------------------------------------------------
    const search = leftPane.locator('.LeftPaneSearchInput input');
    const margin = () =>
      leftPane
        .locator('.LeftPaneSearchInput.module-SearchInput__container')
        .evaluate(el =>
          Number.parseFloat(getComputedStyle(el).marginInlineEnd)
        );
    const rest = await margin();
    await search.focus();
    await page.waitForTimeout(700);
    const open = await margin();
    assert.isBelow(open, rest - 10, 'odakta genişlemeli');
    await search.evaluate(el => (el as HTMLInputElement).blur());
    await page.waitForTimeout(700);
    assert.closeTo(await margin(), rest, 0.5, 'boşken daralmalı');
    await search.fill('Merhaba');
    await search.evaluate(el => (el as HTMLInputElement).blur());
    await page.waitForTimeout(700);
    assert.closeTo(await margin(), open, 0.5, 'içerik varken geniş kalmalı');
  });

  it('Sade: Signal geçişleri ve yumuşak kaydırma susar', async () => {
    bootstrap = new Bootstrap({ contactCount: 20 });
    await bootstrap.init();
    await writeMods(bootstrap, { 'studio.motion': { mode: 'Sade' } });
    app = await bootstrap.link();
    const page = await app.getWindow();
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    const run = await isolatedWorld(page);
    const { contacts, desktop } = bootstrap;
    for (const contact of contacts) {
      // oxlint-disable-next-line no-await-in-loop -- sıra önemli
      await contact.sendText(desktop, 'Selam');
    }
    await getLeftPane(page).getByTestId(lastAci(contacts)).waitFor();
    await page.waitForFunction(
      () => document.documentElement.dataset.studio === 'Sade'
    );
    const duration = await page
      .locator(`#LeftPane ${ITEM}`)
      .first()
      .evaluate(el => getComputedStyle(el).transitionDuration);
    assert.match(duration, /^(1e-05s|0\.00001s|0s)/);
    const instant = await run(`(() => {
      const list = document.querySelector('#LeftPane .module-conversation-list');
      list.scrollTo({ top: 200, behavior: 'smooth' });
      return list.scrollTop;
    })()`);
    assert.isAbove(Number(instant), 0, 'yumuşak kaydırma anında olmalı');
  });
});
