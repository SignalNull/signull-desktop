// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- mod kodu Signal'e ait değil
// oxlint-disable signal-desktop/enforce-file-suffix -- Signal ana penceresi, settings.sandbox köprüsü

// 1. Ana navigasyon (NavTabs MOD HOOK): sekme sırası, gizleme, mod paneli
// düğmesinin yeri, yönelim (alt çubukta yatay ok tuşları), fareyle sürükleme
// ve klavyeyle sıralama (sekme odaktayken Alt+Shift+Ok). 6: dar görünümde
// geri düğmesi. Geniş ekranda hızlı erişim sütunu.
import { Fragment, useEffect, useState } from 'react';
import type { JSX, ReactNode } from 'react';
import type { Store } from 'redux';

import { ModsNavButton } from '../../drawer/ModsDrawer.dom.tsx';
import { openModSection, useModSections } from '../../registry.dom.ts';
import { setModSetting } from '../../settings.sandbox.ts';
import type { StateType } from '../../../state/reducer.preload.ts';
import { getSelectedConversationId } from '../../../state/selectors/nav.std.ts';
import {
  LAYOUT_KEY,
  NAV,
  modsButtonPlace,
  moveNav,
  visibleNav,
} from './model.std.ts';
import type { NavId } from './model.std.ts';
import { currentLayout, useLayout } from './state.dom.ts';

export const NAV_NAMES: Readonly<Record<NavId, string>> = {
  Mods: 'Mod paneli',
  Chats: 'Sohbetler',
  Calls: 'Aramalar',
  Stories: 'Hikâyeler',
  Settings: 'Ayarlar',
};

type TabId = Exclude<NavId, 'Mods'>;

let announce: (text: string) => void = () => undefined;

function tabOf(node: EventTarget | null): HTMLElement | null {
  return node instanceof Element
    ? node.closest<HTMLElement>('.NavTabs__TabList .NavTabs__Item')
    : null;
}
const TAB_CLASS: Readonly<Record<TabId, string>> = {
  Chats: 'NavTabs__Item--Chats',
  Calls: 'NavTabs__Item--Calls',
  Stories: 'NavTabs__Item--Stories',
  Settings: 'NavTabs__Item--Settings',
};
function idOf(el: Element | null): TabId | undefined {
  return NAV.find(
    (id): id is TabId =>
      id !== 'Mods' && el?.classList.contains(TAB_CLASS[id]) === true
  );
}

async function moveTab(id: TabId, to: TabId): Promise<void> {
  const layout = currentLayout();
  const nav = moveNav(
    layout.nav,
    layout.nav.indexOf(id),
    layout.nav.indexOf(to)
  );
  await setModSetting(LAYOUT_KEY, { ...layout, nav });
  const position = visibleNav({ ...layout, nav }, id).indexOf(id) + 1;
  announce(`${NAV_NAMES[id]} ${position}. sıraya taşındı`);
}

/** Pointer ile sürükle-bırak ve klavyeyle sıralama, belge düzeyinde. */
function useReorder(active: string): void {
  useEffect(() => {
    let source: HTMLElement | null = null;
    let target: HTMLElement | null = null;
    let x = 0;
    let y = 0;
    let moved = false;
    function reset(): void {
      document
        .querySelectorAll<HTMLElement>('[data-studio-shift]')
        .forEach(el => {
          el.removeAttribute('data-studio-shift');
          el.style.removeProperty('translate');
        });
      source = null;
      target?.classList.remove('LayoutTarget');
      target = null;
      moved = false;
    }
    function start(e: PointerEvent): void {
      reset();
      if (e.button !== 0) return;
      source = tabOf(e.target);
      x = e.clientX;
      y = e.clientY;
    }
    function over(e: PointerEvent): void {
      if (!source || (Math.hypot(e.clientX - x, e.clientY - y) < 5 && !moved))
        return;
      moved = true;
      target?.classList.remove('LayoutTarget');
      target = tabOf(document.elementFromPoint(e.clientX, e.clientY));
      target?.classList.add('LayoutTarget');
      if (
        document.documentElement.dataset.studio !== 'Akıcı' ||
        matchMedia('(prefers-reduced-motion: reduce)').matches
      )
        return;
      const tabs = Array.from(
        document.querySelectorAll<HTMLElement>(
          '.NavTabs__TabList .NavTabs__Item'
        )
      );
      const from = tabs.findIndex(t => t === source);
      const to = tabs.findIndex(t => t === target);
      const horizontal =
        source.parentElement &&
        getComputedStyle(source.parentElement).flexDirection === 'row';
      tabs.forEach((el, i) => {
        const shift =
          from >= 0 &&
          to >= 0 &&
          i >= Math.min(from, to) &&
          i <= Math.max(from, to) &&
          i !== from
            ? Math.sign(from - to) * 10
            : 0;
        el.setAttribute('data-studio-shift', '');
        el.style.setProperty(
          'translate',
          horizontal ? shift + 'px 0' : '0 ' + shift + 'px'
        );
      });
    }
    function drop(e: PointerEvent): void {
      const from = idOf(source);
      const to = idOf(target);
      if (moved && from && to && from !== to) {
        e.preventDefault();
        void moveTab(from, to);
      }
      reset();
    }
    function key(e: KeyboardEvent): void {
      // 103. Escape sürüklemeyi iptal eder, sekmeler yerine döner.
      if (e.key === 'Escape' && source && moved) {
        e.preventDefault();
        e.stopPropagation();
        reset();
        announce('Sürükleme iptal edildi');
        return;
      }
      const tab = tabOf(e.target);
      const id = idOf(tab);
      const step = { ArrowUp: -1, ArrowLeft: -1, ArrowDown: 1, ArrowRight: 1 }[
        e.key
      ];
      if (!id || !e.altKey || !e.shiftKey || !step) return;
      // react-aria'nın ok tuşu gezinmesi çalışmasın.
      e.preventDefault();
      e.stopPropagation();
      const visible = visibleNav(currentLayout(), active);
      const to = visible[visible.indexOf(id) + step];
      if (!to) return;
      void (async () => {
        await moveTab(id, to);
        // Yeniden sıralamada odak kaybolmasın.
        requestAnimationFrame(() =>
          document
            .querySelector<HTMLElement>(`.NavTabs__TabList .${TAB_CLASS[id]}`)
            ?.focus()
        );
      })();
    }
    document.addEventListener('pointerdown', start, true);
    document.addEventListener('pointermove', over, true);
    document.addEventListener('pointerup', drop, true);
    document.addEventListener('pointercancel', reset, true);
    document.addEventListener('keydown', key, true);
    window.addEventListener('blur', reset);
    return () => {
      reset();
      document.removeEventListener('pointerdown', start, true);
      document.removeEventListener('pointermove', over, true);
      document.removeEventListener('pointerup', drop, true);
      document.removeEventListener('pointercancel', reset, true);
      document.removeEventListener('keydown', key, true);
      window.removeEventListener('blur', reset);
    };
  }, [active]);
}

export type Navigation = Readonly<{
  orientation: 'vertical' | 'horizontal';
  order: (items: Record<TabId, ReactNode>) => ReactNode;
  mods: (place: 'before' | 'after') => ReactNode;
}>;

export function useNavigation(active: string): Navigation {
  const [layout] = useLayout();
  useReorder(active);
  const place = modsButtonPlace(layout);
  return {
    orientation: layout.side === 'Alt' ? 'horizontal' : 'vertical',
    order: items =>
      visibleNav(layout, active).map(id => (
        <Fragment key={id}>{items[id]}</Fragment>
      )),
    mods: where => (where === place ? <ModsNavButton /> : null),
  };
}

function BackButton(): JSX.Element | null {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const store = window.reduxStore as Store<StateType> | undefined;
    if (!store) return;
    const update = () =>
      setOpen(getSelectedConversationId(store.getState()) != null);
    update();
    return store.subscribe(update);
  }, []);
  return open ? (
    <button
      type="button"
      className="LayoutBack"
      aria-label="Sohbet listesine dön"
      onClick={() =>
        window.reduxActions.conversations.showConversation({
          conversationId: undefined,
        })
      }
    />
  ) : null;
}

/** NavTabs MOD HOOK'unun sonunda: hızlı erişim, geri düğmesi, duyurular. */
export function LayoutRail(): JSX.Element {
  const [layout] = useLayout();
  const sections = useModSections();
  const [message, setMessage] = useState('');
  useEffect(() => {
    announce = setMessage;
    return () => {
      announce = () => undefined;
    };
  }, []);
  return (
    <>
      <span className="LayoutLive" role="status" aria-live="polite">
        {message}
      </span>
      {layout.narrow !== 'Kapalı' && <BackButton />}
      {layout.wide && (
        <aside className="LayoutRail" aria-label="Hızlı erişim">
          <strong>Hızlı erişim</strong>
          {sections.map(s => (
            <button
              key={s.id}
              type="button"
              onClick={() => openModSection(s.id)}
            >
              {s.title}
            </button>
          ))}
        </aside>
      )}
    </>
  );
}
