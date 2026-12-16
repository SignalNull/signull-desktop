// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- mod kodu Signal'e ait değil

// Sohbet listesi ve mod paneli geçişleri (Akıcı profil):
// 108 klasör geçişi: seçili klasör Redux'ta değişince (düğme, dar görünümdeki
//     açılır liste, klavye) liste sıradaki yöne kayar; ardışık seçimde geçiş
//     o anki konumdan devam eder.
// 109 sabit satır hareketi, 110 arşiv geçişi: sabit sohbet listesi veya arşiv
//     durumu nereden değişirse değişsin (menü, kısayol, sürükleme, başka cihaz)
//     görünen satırlar FLIP ile yeni yerine kayar, arşivlenen satırın yeri
//     daralır. Konumlar offsetTop ile (kaydırmadan ve süren animasyondan
//     bağımsız) tutulur; sanallaştırılmış listede ekrandan çıkan satır yok sayılır.
// 120 yan panel ve bölüm geçişleri ortak handoff yardımcısıyla kesilebilir.
import type { StateType } from '../../state/reducer.preload.ts';
import { CurrentChatFolders } from '../../types/CurrentChatFolders.std.ts';
import { curve, fluid, handoff, motion, stop } from './transition.dom.ts';
import { parseTranslate } from './transition.std.ts';

export function whenStore(fn: (store: typeof window.reduxStore) => void): void {
  const store = window.reduxStore as typeof window.reduxStore | undefined;
  if (store) fn(store);
  else setTimeout(() => whenStore(fn), 500);
}

export function sortedFolderIds(state: StateType): Array<string> {
  return CurrentChatFolders.toSortedArray(
    state.chatFolders.currentChatFolders
  ).map(folder => folder.id);
}

export function leftList(): HTMLElement | null {
  return document.querySelector<HTMLElement>(
    '.module-left-pane .module-conversation-list'
  );
}

function bindFolders(store: typeof window.reduxStore): void {
  let last = store.getState().chatFolders.selectedChatFolderId;
  store.subscribe(() => {
    const state = store.getState();
    const next = state.chatFolders.selectedChatFolderId;
    if (next === last) return;
    const order = sortedFolderIds(state);
    const from = order.indexOf(last ?? '');
    const to = order.indexOf(next ?? '');
    last = next;
    if (from < 0 || to < 0 || !fluid()) return;
    const sign = Math.sign(to - from);
    requestAnimationFrame(() => {
      const list = leftList();
      if (!list) return;
      // Dar listede (yalnız avatarlar) kayma genişliğe göre küçülür, taşmaz.
      const shift =
        (sign * Math.round(Math.min(32, list.clientWidth * 0.08) * 10)) / 10;
      const vertical =
        document.querySelector('.ModsChatlistFolders--vertical > *') != null;
      handoff('folder', list, [
        {
          translate: vertical ? `0px ${shift}px` : `${shift}px 0px`,
          opacity: 0.5,
        },
        { translate: '0px 0px', opacity: 1 },
      ]);
    });
  });
}

type Slot = Readonly<{
  row: HTMLElement;
  /** Satır kaldırılınca offsetParent null olur; ölçerken saklanır. */
  parent: Element | null;
  top: number;
  left: number;
  width: number;
  height: number;
  conversation: boolean;
}>;

function bindRows(store: typeof window.reduxStore): void {
  let list: HTMLElement | null = null;
  let rows = new Map<string, Slot>();
  let last: StateType = store.getState();
  let armedUntil = 0;
  const observer = new MutationObserver(settle);

  function view(state: StateType): string {
    return [
      state.conversations.showArchived,
      state.chatFolders.selectedChatFolderId,
      state.search.query,
      state.search.searchConversationId,
      state.conversations.composer?.step,
    ].join('|');
  }

  /** Sabitleme veya görünen bir satırın arşiv/sabit durumu değişti mi? */
  function relevant(prev: StateType, next: StateType): boolean {
    if (view(prev) !== view(next)) return false;
    if (prev.items.pinnedConversationIds !== next.items.pinnedConversationIds)
      return true;
    const a = prev.conversations.conversationLookup;
    const b = next.conversations.conversationLookup;
    if (a === b) return false;
    for (const id of rows.keys()) {
      const before = a[id];
      const after = b[id];
      if (
        before !== after &&
        (before?.isArchived !== after?.isArchived ||
          before?.isPinned !== after?.isPinned)
      )
        return true;
    }
    return false;
  }

  function measure(): Map<string, Slot> {
    const next = new Map<string, Slot>();
    if (!list) return next;
    for (const row of list.querySelectorAll<HTMLElement>(
      // Sanal ızgaranın iç kabı da role=row taşır; yalnız satırlar.
      '[role=row]:has(> [role=gridcell])'
    )) {
      const id = row.querySelector<HTMLElement>('[data-id]')?.dataset.id;
      next.set(id ?? 'r:' + row.textContent, {
        row,
        parent: row.offsetParent,
        top: row.offsetTop,
        left: row.offsetLeft,
        width: row.offsetWidth,
        height: row.offsetHeight,
        conversation: id != null,
      });
    }
    return next;
  }

  function collapse(slot: Slot): void {
    const { parent } = slot;
    if (!list || !(parent instanceof HTMLElement) || !parent.isConnected) {
      return;
    }
    const box = parent.getBoundingClientRect();
    const bounds = list.getBoundingClientRect();
    const top = box.top + parent.clientTop + slot.top - parent.scrollTop;
    if (top + slot.height <= bounds.top || top >= bounds.bottom) return;
    const placeholder = document.createElement('div');
    placeholder.className = 'StudioCollapse';
    Object.assign(placeholder.style, {
      left: box.left + parent.clientLeft + slot.left + 'px',
      top: top + 'px',
      width: slot.width + 'px',
      height: slot.height + 'px',
    });
    document.body.append(placeholder);
    const animation = placeholder.animate(
      [
        { scale: '1 1', opacity: 1 },
        { scale: '1 0', opacity: 0 },
      ],
      { duration: motion.config.duration, easing: curve(motion.config) }
    );
    animation.onfinish = () => placeholder.remove();
    animation.oncancel = () => placeholder.remove();
  }

  function play(old: Map<string, Slot>, next: Map<string, Slot>): void {
    for (const [id, slot] of old) {
      if (next.has(id) || !slot.conversation) continue;
      // Ekran dışındaki satırlar ölçülmedi: yalnız görünen satır daralır.
      collapse(slot);
    }
    for (const [id, slot] of next) {
      const before = old.get(id);
      if (!before) continue;
      // Sürüklemenin bıraktığı satır kendi konumundan devam eder.
      const [, current] = parseTranslate(getComputedStyle(slot.row).translate);
      slot.row.style.removeProperty('translate');
      slot.row.removeAttribute('data-studio-shift');
      slot.row.removeAttribute('data-studio-dragging');
      const dy = before.top - slot.top + current;
      if (Math.abs(dy) < 1) {
        stop(slot.row);
        continue;
      }
      handoff('row:' + id, slot.row, [
        { translate: `0px ${dy}px` },
        { translate: '0px 0px' },
      ]);
    }
  }

  /** DOM değişti: süren bir durum değişikliği varsa satırları oturt. */
  function settle(): void {
    if (!list) return;
    const next = measure();
    // react-virtualized satırı kaldırıp konumları sonraki işlemede
    // güncelleyebilir: pencere boyunca her parti kendi kaymasını oynatır.
    if (performance.now() < armedUntil && fluid()) play(rows, next);
    rows = next;
  }

  function connect(): void {
    const next = motion.config.mode === 'Akıcı' ? leftList() : null;
    if (next === list) return;
    observer.disconnect();
    list = next;
    // Redux değişikliği sırasında bağlanırsa DOM henüz eski: "önce" konumları.
    rows = measure();
    if (!list) return;
    observer.observe(list, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ['style', 'data-id'],
    });
  }

  store.subscribe(() => {
    const state = store.getState();
    if (state === last) return;
    connect();
    // Durum değişti; React DOM'u bu görevin sonunda günceller.
    if (list && relevant(last, state)) {
      armedUntil = performance.now() + 600;
    }
    last = state;
  });
  connect();
}

/** 120. Yan panel ve ayar bölümü açılışı (CSS yerine kesilebilir geçiş). */
let drawerDuration: number | undefined;
export function setNextDrawerDuration(ms: number): void {
  drawerDuration = ms;
}

function bindPanels(): void {
  let page: Element | null = null;
  const sections = new MutationObserver(records => {
    for (const record of records) {
      for (const node of record.addedNodes) {
        if (node instanceof HTMLElement && node.matches('.ModsPage__Scroll'))
          enterSection(node);
      }
    }
  });
  function enterSection(el: Element): void {
    if (!fluid()) return;
    handoff('section', el, [
      { translate: '0px 14px', opacity: 0.4 },
      { translate: '0px 0px', opacity: 1 },
    ]);
  }
  function enterDrawer(panel: Element): void {
    const duration = drawerDuration;
    drawerDuration = undefined;
    if (!fluid()) return;
    handoff(
      'drawer',
      panel,
      [{ translate: '-100% 0px' }, { translate: '0% 0px' }],
      { duration }
    );
  }
  new MutationObserver(records => {
    for (const record of records) {
      for (const node of record.addedNodes) {
        if (!(node instanceof HTMLElement)) continue;
        const panel = node.matches('.ModsDrawer')
          ? node
          : node.querySelector('.ModsDrawer');
        if (panel) enterDrawer(panel);
      }
    }
    const next = document.querySelector('.ModsPage');
    if (next !== page) {
      sections.disconnect();
      page = next;
      if (page) {
        sections.observe(page, { childList: true, subtree: true });
        const scroll = page.querySelector('.ModsPage__Scroll');
        if (scroll) enterSection(scroll);
      }
    }
  }).observe(document.body, { childList: true });
}

export function bindListMotion(): void {
  whenStore(store => {
    bindFolders(store);
    bindRows(store);
  });
  bindPanels();
}
