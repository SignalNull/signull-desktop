// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- mod kodu Signal'e ait değil

// 103. Sabitlenen sohbetleri ve klasör düğmelerini sürükle-bırak ve klavyeyle
// (odaktayken Alt+Shift+Ok) yeniden sıralama. Hareket stüdyosu açıkken
// (Akıcı veya Sade) çalışır. Akıcı'da komşular yer açarak kayar, bırakınca
// öğe yeni yerine FLIP ile oturur; Sade'de ve azaltılmış harekette anında.
// Kenara yaklaşınca liste kayar (yalnız sıralanan öğelerin aralığında, ki
// sanallaştırılmış liste satırı DOM'dan atmasın). Escape sürüklemeyi iptal eder.
import { getConversationLookup } from '../../state/selectors/conversations.dom.ts';
import type { StateType } from '../../state/reducer.preload.ts';
import type { ChatFolderId } from '../../types/ChatFolder.std.ts';
import { animate, fluid, handoff, motion } from './transition.dom.ts';
import {
  dropIndex,
  edgeSpeed,
  moveItem,
  parseTranslate,
  reorderSubset,
} from './transition.std.ts';
import { sortedFolderIds } from './listMotion.dom.ts';

type Axis = 'x' | 'y';

type ReorderList = Readonly<{
  name: string;
  /** Sıralanabilir öğe (odak/işaretçi hedefi) ya da null. */
  item: (target: Element) => HTMLElement | null;
  /** Aynı listedeki öğeler, görünen sırayla. */
  items: (source: HTMLElement) => Array<HTMLElement>;
  ids: (items: ReadonlyArray<HTMLElement>) => Array<string> | undefined;
  commit: (ids: ReadonlyArray<string>) => void;
  /** Kaydırılan kutu (satır sarmalayıcısı). */
  box: (item: HTMLElement) => HTMLElement;
  axis: (source: HTMLElement) => Axis;
  label: (item: HTMLElement) => string;
  /** Bırakınca kendi FLIP'ini yapar; yoksa listMotion (109) üstlenir. */
  flip: boolean;
  focus: (id: string, items: ReadonlyArray<HTMLElement>) => HTMLElement | null;
}>;

function store(): StateType | undefined {
  return (
    window.reduxStore as typeof window.reduxStore | undefined
  )?.getState();
}

function inInbox(state: StateType): boolean {
  return (
    !state.conversations.showArchived &&
    state.conversations.composer == null &&
    !state.search.query &&
    !state.search.searchConversationId
  );
}

const PIN_ITEM =
  '.module-left-pane .module-conversation-list__item--contact-or-conversation[data-id]';

function rowOf(item: HTMLElement): HTMLElement {
  return item.closest<HTMLElement>('[role=row]') ?? item;
}

const pinned: ReorderList = {
  name: 'Sabitlenen sohbet',
  item(target) {
    const el = target.closest<HTMLElement>(PIN_ITEM);
    const state = store();
    if (!el?.dataset.id || !state || !inInbox(state)) return null;
    return state.items.pinnedConversationIds?.includes(el.dataset.id)
      ? el
      : null;
  },
  items() {
    const ids = new Set(store()?.items.pinnedConversationIds ?? []);
    return Array.from(document.querySelectorAll<HTMLElement>(PIN_ITEM))
      .filter(el => ids.has(el.dataset.id ?? ''))
      .sort((a, b) => rowOf(a).offsetTop - rowOf(b).offsetTop);
  },
  ids(items) {
    return items.map(el => el.dataset.id ?? '');
  },
  commit(visible) {
    const full = store()?.items.pinnedConversationIds ?? [];
    const next = reorderSubset(full, visible);
    const model = window.ConversationController.get(next[0]);
    if (!model) throw new Error('Sabit sohbet bulunamadı');
    // Signal'in sabitleme yolu: öğe deposu + hesap kaydı eşitlemesi.
    model.writePinnedConversations(next);
  },
  box: rowOf,
  axis: () => 'y',
  label(item) {
    const state = store();
    const id = item.dataset.id ?? '';
    return (state && getConversationLookup(state)[id]?.title) || 'Sohbet';
  },
  flip: false,
  focus(id) {
    return document.querySelector<HTMLElement>(
      `${PIN_ITEM}[data-id="${CSS.escape(id)}"]`
    );
  },
};

const FOLDER_ITEM = '.ModsChatlistFolders [role=radio]';

const folders: ReorderList = {
  name: 'Klasör',
  item(target) {
    return target.closest<HTMLElement>(FOLDER_ITEM);
  },
  items(source) {
    const root = source.closest('[role=group]') ?? source.parentElement;
    return root
      ? Array.from(root.querySelectorAll<HTMLElement>('[role=radio]'))
      : [];
  },
  ids(items) {
    const state = store();
    const order = state ? sortedFolderIds(state) : [];
    return order.length === items.length ? order : undefined;
  },
  commit(ids) {
    window.reduxActions.chatFolders.updateChatFoldersPositions(
      ids as ReadonlyArray<ChatFolderId>
    );
  },
  box: item => item,
  axis(source) {
    return source.closest('.ModsChatlistFolders--vertical') ? 'y' : 'x';
  },
  label: item => item.textContent?.trim() || 'Klasör',
  flip: true,
  focus: (_id, items) => items[0] ?? null,
};

const LISTS = [pinned, folders];

function scrollerOf(el: HTMLElement, axis: Axis): HTMLElement | null {
  for (let node = el.parentElement; node; node = node.parentElement) {
    const style = getComputedStyle(node);
    const overflow = axis === 'y' ? style.overflowY : style.overflowX;
    if (overflow === 'auto' || overflow === 'scroll') return node;
  }
  return null;
}

let live: HTMLElement | undefined;
function announce(text: string): void {
  if (!live) {
    live = document.createElement('span');
    live.className = 'StudioLive';
    live.setAttribute('role', 'status');
    live.setAttribute('aria-live', 'polite');
    document.body.append(live);
  }
  live.textContent = '';
  // Aynı metin art arda okunsun.
  requestAnimationFrame(() => {
    if (live) live.textContent = text;
  });
}

function enabled(): boolean {
  return motion.config.mode !== 'Kapalı';
}

type Drag = {
  list: ReorderList;
  source: HTMLElement;
  pointer: number;
  x: number;
  y: number;
  moved: boolean;
  items: Array<HTMLElement>;
  axis: Axis;
  scroller: HTMLElement | null;
  scroll0: number;
  starts: Array<number>;
  sizes: Array<number>;
  from: number;
  to: number;
  step: number;
  last: { x: number; y: number };
  frame: number;
};

function swallowClick(): void {
  const block = (e: Event) => {
    e.preventDefault();
    e.stopPropagation();
  };
  document.addEventListener('click', block, { capture: true, once: true });
  setTimeout(() => document.removeEventListener('click', block, true), 0);
}

function clear(el: HTMLElement): void {
  el.style.removeProperty('translate');
  el.removeAttribute('data-studio-shift');
  el.removeAttribute('data-studio-dragging');
}

/** Bırakılan öğeleri DOM sırası değişince (React düğümleri taşır) yerine oturt. */
function settleAfterCommit(boxes: ReadonlyArray<HTMLElement>): void {
  const visual = new Map(boxes.map(el => [el, el.getBoundingClientRect()]));
  const root = boxes[0]?.closest('[role=group]') ?? boxes[0]?.parentElement;
  let done = false;
  function finish(): void {
    if (done) return;
    done = true;
    observer.disconnect();
    for (const [el, old] of visual) {
      if (!el.isConnected) continue;
      clear(el);
      const box = el.getBoundingClientRect();
      const dx = old.left - box.left;
      const dy = old.top - box.top;
      if (Math.abs(dx) + Math.abs(dy) >= 1)
        animate(
          el,
          [{ translate: `${dx}px ${dy}px` }, { translate: '0px 0px' }],
          motion.config,
          {
            resume: false,
          }
        );
    }
  }
  const before = Array.from(root?.querySelectorAll('[role=radio]') ?? []);
  // Rozet sayısı gibi değişiklikler değil, yalnız sıra değişince oturt.
  const observer = new MutationObserver(() => {
    const now = Array.from(root?.querySelectorAll('[role=radio]') ?? []);
    if (now.some((el, i) => el !== before[i])) finish();
  });
  if (root) observer.observe(root, { childList: true, subtree: true });
  // Sıra değişmezse (ör. yazma hatası) yine de toparla.
  setTimeout(finish, 1500);
}

function bindReorder(): void {
  let drag: Drag | undefined;

  type Measure = Pick<Drag, 'scroll0' | 'starts' | 'sizes' | 'step'>;
  function measure(d: Drag): Measure {
    const scroll = scrollOf(d);
    const starts: Array<number> = [];
    const sizes: Array<number> = [];
    for (const el of d.items) {
      const box = d.list.box(el).getBoundingClientRect();
      starts.push((d.axis === 'y' ? box.top : box.left) + scroll);
      sizes.push(d.axis === 'y' ? box.height : box.width);
    }
    const a = starts[0] ?? 0;
    const b = starts[1];
    const gap = b === undefined ? 0 : Math.max(0, b - a - (sizes[0] ?? 0));
    return { scroll0: scroll, starts, sizes, step: (sizes[d.from] ?? 0) + gap };
  }

  function scrollOf(d: Drag): number {
    if (!d.scroller) return 0;
    return d.axis === 'y' ? d.scroller.scrollTop : d.scroller.scrollLeft;
  }

  /** Öğeleri kaydırır, bırakılacak sırayı döndürür. */
  function layout(d: Drag): number {
    const delta =
      (d.axis === 'y' ? d.last.y - d.y : d.last.x - d.x) +
      scrollOf(d) -
      d.scroll0;
    const min = (d.starts[0] ?? 0) - (d.starts[d.from] ?? 0);
    const lastIndex = d.items.length - 1;
    const max =
      (d.starts[lastIndex] ?? 0) +
      (d.sizes[lastIndex] ?? 0) -
      (d.starts[d.from] ?? 0) -
      (d.sizes[d.from] ?? 0);
    const offset = Math.max(min, Math.min(max, delta));
    const centers = d.starts.map((s, i) => s + (d.sizes[i] ?? 0) / 2);
    const start = (d.starts[d.from] ?? 0) + offset;
    const to = dropIndex(
      centers,
      d.from,
      start,
      start + (d.sizes[d.from] ?? 0)
    );
    d.items.forEach((el, i) => {
      const box = d.list.box(el);
      let shift = 0;
      // Kaynak işaretçinin altında kalır (liste kaysa da), komşular yer açar.
      if (i === d.from) shift = offset;
      else if (i > d.from && i <= to) shift = -d.step;
      else if (i < d.from && i >= to) shift = d.step;
      box.setAttribute(
        i === d.from ? 'data-studio-dragging' : 'data-studio-shift',
        ''
      );
      box.style.setProperty(
        'translate',
        d.axis === 'y' ? `0px ${shift}px` : `${shift}px 0px`
      );
    });
    return to;
  }

  function autoScroll(): void {
    const d = drag;
    if (!d?.moved || !d.scroller) return;
    const rect = d.scroller.getBoundingClientRect();
    const pointer = d.axis === 'y' ? d.last.y : d.last.x;
    let speed =
      d.axis === 'y'
        ? edgeSpeed(pointer, rect.top, rect.bottom)
        : edgeSpeed(pointer, rect.left, rect.right);
    // Yalnız sıralanan öğelerin aralığında kaydır (içerik koordinatları).
    const view =
      d.axis === 'y' ? d.scroller.clientHeight : d.scroller.clientWidth;
    const top = (d.axis === 'y' ? rect.top : rect.left) + scrollOf(d);
    const lastIndex = d.items.length - 1;
    const first = d.starts[0] ?? top;
    const end = (d.starts[lastIndex] ?? 0) + (d.sizes[lastIndex] ?? 0);
    if (speed < 0) speed = Math.max(speed, Math.min(0, first - top));
    if (speed > 0) speed = Math.min(speed, Math.max(0, end - (top + view)));
    if (speed !== 0) {
      if (d.axis === 'y') d.scroller.scrollTop += speed;
      else d.scroller.scrollLeft += speed;
      d.to = layout(d);
    }
    d.frame = requestAnimationFrame(autoScroll);
  }

  function reset(animateBack: boolean): void {
    const d = drag;
    drag = undefined;
    if (!d) return;
    cancelAnimationFrame(d.frame);
    for (const el of d.items) {
      const box = d.list.box(el);
      if (animateBack && fluid()) {
        const [x, y] = parseTranslate(getComputedStyle(box).translate);
        clear(box);
        if (x || y)
          handoff('reorder:' + d.items.indexOf(el), box, [
            { translate: `${x}px ${y}px` },
            { translate: '0px 0px' },
          ]);
      } else {
        clear(box);
      }
    }
  }

  function commit(
    list: ReorderList,
    items: Array<HTMLElement>,
    from: number,
    to: number,
    item: HTMLElement
  ): string | undefined {
    const ids = list.ids(items);
    if (!ids || from === to || to < 0 || to >= ids.length) return undefined;
    const next = moveItem(ids, from, to);
    const moving = ids[from];
    list.commit(next);
    announce(`${list.name} ${list.label(item)} ${to + 1}. sıraya taşındı`);
    return moving;
  }

  document.addEventListener(
    'pointerdown',
    e => {
      if (drag) reset(false);
      if (!enabled() || e.button !== 0 || !e.isPrimary) return;
      if (!(e.target instanceof Element)) return;
      for (const list of LISTS) {
        const source = list.item(e.target);
        if (!source) continue;
        drag = {
          list,
          source,
          pointer: e.pointerId,
          x: e.clientX,
          y: e.clientY,
          moved: false,
          items: [],
          axis: list.axis(source),
          scroller: null,
          scroll0: 0,
          starts: [],
          sizes: [],
          from: -1,
          to: -1,
          step: 0,
          last: { x: e.clientX, y: e.clientY },
          frame: 0,
        };
        return;
      }
    },
    true
  );

  document.addEventListener(
    'pointermove',
    e => {
      const d = drag;
      if (!d || e.pointerId !== d.pointer) return;
      d.last = { x: e.clientX, y: e.clientY };
      if (!d.moved) {
        if (Math.hypot(e.clientX - d.x, e.clientY - d.y) < 6) return;
        d.items = d.list.items(d.source);
        d.from = d.items.indexOf(d.source);
        if (d.from < 0 || d.items.length < 2) {
          drag = undefined;
          return;
        }
        d.moved = true;
        d.scroller = scrollerOf(d.list.box(d.source), d.axis);
        Object.assign(d, measure(d));
        d.frame = requestAnimationFrame(autoScroll);
      }
      e.preventDefault();
      d.to = layout(d);
    },
    true
  );

  document.addEventListener(
    'pointerup',
    e => {
      const d = drag;
      if (!d || e.pointerId !== d.pointer) return;
      if (!d.moved) {
        drag = undefined;
        return;
      }
      swallowClick();
      cancelAnimationFrame(d.frame);
      const { list, items, from, to } = d;
      if (from === to) {
        reset(true);
        return;
      }
      drag = undefined;
      const boxes = items.map(el => list.box(el));
      const keep = fluid();
      if (keep && list.flip) settleAfterCommit(boxes);
      else if (!keep) boxes.forEach(clear);
      // Akıcı ve flip'siz liste: satırlar listMotion (109) tarafından oturtulur;
      // durum değişmezse süre dolunca toparlanır.
      if (keep && !list.flip)
        setTimeout(
          () =>
            boxes.forEach(
              el =>
                el.isConnected &&
                (el.hasAttribute('data-studio-shift') ||
                  el.hasAttribute('data-studio-dragging')) &&
                clear(el)
            ),
          1500
        );
      const { source } = d;
      try {
        commit(list, items, from, to, source);
      } catch {
        boxes.forEach(clear);
        announce('Sıralama kaydedilemedi');
      }
    },
    true
  );

  document.addEventListener(
    'pointercancel',
    e => {
      if (drag && e.pointerId === drag.pointer) reset(true);
    },
    true
  );
  window.addEventListener('blur', () => reset(true));

  document.addEventListener(
    'keydown',
    e => {
      if (e.key === 'Escape' && drag) {
        const { moved } = drag;
        reset(true);
        if (moved) {
          swallowClick();
          e.preventDefault();
          e.stopPropagation();
          announce('Sürükleme iptal edildi');
        }
        return;
      }
      const step = { ArrowUp: -1, ArrowLeft: -1, ArrowDown: 1, ArrowRight: 1 }[
        e.key
      ];
      if (!step || !e.altKey || !e.shiftKey || e.ctrlKey || e.metaKey) return;
      if (!enabled() || !(e.target instanceof Element)) return;
      for (const list of LISTS) {
        const item = list.item(e.target);
        if (!item) continue;
        // Signal'in okunmamış sohbet kısayolu ve ok tuşu gezinmesi çalışmasın.
        e.preventDefault();
        e.stopPropagation();
        const items = list.items(item);
        const from = items.indexOf(item);
        const to = from + step;
        if (from < 0 || to < 0 || to >= items.length) {
          announce(`${list.name} zaten ${to < 0 ? 'ilk' : 'son'} sırada`);
          return;
        }
        try {
          const id = commit(list, items, from, to, item);
          if (!id) return;
          // React düğümü taşıyınca odak kaybolmasın.
          const started = performance.now();
          const refocus = () => {
            const target =
              list === folders ? item : list.focus(id, list.items(item));
            const lost =
              document.activeElement == null ||
              document.activeElement === document.body;
            if (target?.isConnected && lost) {
              target.focus();
            }
            if (performance.now() - started < 1000)
              requestAnimationFrame(refocus);
          };
          requestAnimationFrame(refocus);
        } catch {
          announce('Sıralama kaydedilemedi');
        }
        return;
      }
    },
    true
  );

  document.addEventListener(
    'focusin',
    e => {
      if (!enabled() || !(e.target instanceof Element)) return;
      for (const list of LISTS) {
        const item = list.item(e.target);
        if (!item || item.hasAttribute('aria-keyshortcuts')) continue;
        item.setAttribute(
          'aria-keyshortcuts',
          list.axis(item) === 'y'
            ? 'Alt+Shift+ArrowUp Alt+Shift+ArrowDown'
            : 'Alt+Shift+ArrowLeft Alt+Shift+ArrowRight'
        );
      }
    },
    true
  );
}

export { bindReorder };
