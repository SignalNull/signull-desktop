// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- mod kodu Signal'e ait değil
// oxlint-disable signal-desktop/enforce-file-suffix -- IPC köprüsü (settings.sandbox.ts) bilinçli

// 'organize' renderer modları: sohbet başına tema (12), toplu seçim (36),
// metin kısayolları (39). Hepsi varsayılan kapalı; Signal dosyasına dokunmaz.
import { useSyncExternalStore } from 'react';
import type { JSX } from 'react';
import { createRoot } from 'react-dom/client';
import Quill from '@signalapp/quill-cjs';
import { MuteExpiration } from '@signalapp/types';

import { getSelectedConversationId } from '../../state/selectors/nav.std.ts';
import type { Mod } from '../runner.std.ts';
import { getModSetting, subscribeModSettings } from '../settings.sandbox.ts';
import {
  SETTINGS,
  compileChatThemeCss,
  findSnippet,
  sanitizeSnippets,
} from './logic.std.ts';

function requireStore() {
  const { reduxStore, reduxActions } = window;
  if (!reduxStore || !reduxActions?.conversations) {
    throw new Error('organize: window.reduxStore/reduxActions yok');
  }
  return { reduxStore, conversations: reduxActions.conversations };
}

// Modlar DOMContentLoaded'da başlar; Signal store'u biraz sonra kurar.
async function waitForStore(): Promise<ReturnType<typeof requireStore>> {
  const deadline = Date.now() + 5 * 60_000;
  while (!window.reduxStore || !window.reduxActions?.conversations) {
    if (Date.now() > deadline) {
      return requireStore(); // açık hata fırlatır
    }
    // oxlint-disable-next-line no-await-in-loop
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  return requireStore();
}

function styleElement(id: string): HTMLStyleElement {
  const style = document.createElement('style');
  style.id = id;
  document.head.append(style);
  return style;
}

// --- 12. Sohbet başına tema -------------------------------------------------

const chatThemeMod: Mod = {
  id: 'organize.chat-theme',
  async start() {
    const { reduxStore } = await waitForStore();
    const style = styleElement('signal-mods-organize-chat-theme');
    let last = '';
    const apply = () => {
      const id = getSelectedConversationId(reduxStore.getState());
      const enabled = getModSetting(SETTINGS.chatThemeEnabled, false);
      const themes = getModSetting<Record<string, unknown>>(
        SETTINGS.chatThemes,
        {}
      );
      const css =
        enabled && id && Object.hasOwn(themes, id)
          ? compileChatThemeCss(themes[id])
          : '';
      if (css !== last) {
        last = css;
        style.textContent = css;
      }
    };
    reduxStore.subscribe(apply);
    subscribeModSettings(apply);
    apply();
  },
};

// --- 36. Toplu seçim --------------------------------------------------------

let selected: ReadonlySet<string> = new Set();
const selectionListeners = new Set<() => void>();

function setSelection(next: ReadonlySet<string>): void {
  selected = next;
  selectionListeners.forEach(fn => fn());
}

function BulkBar(): JSX.Element | null {
  const ids = useSyncExternalStore(
    fn => {
      selectionListeners.add(fn);
      return () => selectionListeners.delete(fn);
    },
    () => selected
  );
  if (ids.size === 0) {
    return null;
  }
  const run = (action: (id: string) => unknown) => {
    for (const id of ids) {
      try {
        action(id);
      } catch {
        // Silinmiş/yüklenmemiş sohbet: diğerlerine devam et.
      }
    }
    setSelection(new Set());
  };
  const { conversations } = requireStore();
  return (
    <div
      className="OrganizeBulkBar"
      role="toolbar"
      aria-label="Toplu sohbet işlemleri"
    >
      <span className="OrganizeBulkBar__Count">{ids.size} sohbet seçili</span>
      <button
        type="button"
        className="ModsDrawer__Button"
        onClick={() => run(id => conversations.markConversationRead(id))}
      >
        Okundu işaretle
      </button>
      <button
        type="button"
        className="ModsDrawer__Button"
        onClick={() =>
          run(id => conversations.setMuteExpiration(id, MuteExpiration.ALWAYS))
        }
      >
        Sustur
      </button>
      <button
        type="button"
        className="ModsDrawer__Button"
        onClick={() => run(id => conversations.onArchive(id))}
      >
        Arşivle
      </button>
      <button
        type="button"
        className="ModsDrawer__Button ModsDrawer__Button--secondary"
        onClick={() => setSelection(new Set())}
      >
        Vazgeç
      </button>
    </div>
  );
}

const ROW_CLASS = '.module-conversation-list__item--contact-or-conversation';
const ROW_SELECTOR = `${ROW_CLASS}[data-id]`;

const bulkSelectMod: Mod = {
  id: 'organize.bulk-select',
  async start() {
    const { reduxStore } = await waitForStore();
    const style = styleElement('signal-mods-organize-bulk');
    const host = document.createElement('div');
    document.body.append(host);
    createRoot(host).render(<BulkBar />);

    selectionListeners.add(() => {
      style.textContent = [...selected]
        .map(
          id =>
            `${ROW_CLASS}[data-id="${CSS.escape(id)}"] ` +
            '{ background: var(--axo-color-fill-selected) !important; ' +
            'box-shadow: inset 3px 0 0 var(--axo-color-fill-accent); }'
        )
        .join('\n');
    });
    subscribeModSettings(() => {
      if (!getModSetting(SETTINGS.bulkEnabled, false) && selected.size) {
        setSelection(new Set());
      }
    });

    // Ctrl/Cmd+tık: sohbeti açmak yerine seçime ekle/çıkar. Capture fazında
    // window'da yakalanır; React'in kök dinleyicisine hiç ulaşmaz.
    window.addEventListener(
      'click',
      event => {
        if (
          !(event.ctrlKey || event.metaKey) ||
          !getModSetting(SETTINGS.bulkEnabled, false) ||
          !(event.target instanceof Element)
        ) {
          return;
        }
        const id = event.target.closest(ROW_SELECTOR)?.getAttribute('data-id');
        const { conversationLookup } = reduxStore.getState().conversations;
        if (!id || !Object.hasOwn(conversationLookup, id)) {
          return;
        }
        event.preventDefault();
        event.stopPropagation();
        const next = new Set(selected);
        if (!next.delete(id)) {
          next.add(id);
        }
        setSelection(next);
      },
      true
    );
    window.addEventListener('keydown', event => {
      if (event.key === 'Escape' && selected.size) {
        setSelection(new Set());
      }
    });
  },
};

// --- 39. Metin kısayolları --------------------------------------------------

const snippetsMod: Mod = {
  id: 'organize.snippets',
  start() {
    if (typeof Quill.find !== 'function') {
      throw new Error('organize: Quill.find yok');
    }
    window.addEventListener(
      'keydown',
      event => {
        if (
          (event.key !== ' ' && event.key !== 'Tab') ||
          event.ctrlKey ||
          event.metaKey ||
          event.altKey ||
          event.isComposing ||
          !getModSetting(SETTINGS.snippetsEnabled, false) ||
          !(event.target instanceof Element)
        ) {
          return;
        }
        const container = event.target.closest('.ql-container');
        const quill = container ? Quill.find(container) : null;
        if (!(quill instanceof Quill)) {
          return;
        }
        const range = quill.getSelection();
        if (!range || range.length > 0) {
          return;
        }
        const before = quill.getText(
          Math.max(0, range.index - 64),
          Math.min(range.index, 64)
        );
        const match = findSnippet(
          before,
          sanitizeSnippets(getModSetting(SETTINGS.snippets, {}))
        );
        if (!match) {
          return;
        }
        const start = range.index - match.length;
        // Tetik içinde emoji gibi gömülü öğe varsa getText kısalır: dokunma.
        if (quill.getText(start, match.length) !== before.slice(match.start)) {
          return;
        }
        event.preventDefault();
        event.stopPropagation();
        const text = event.key === ' ' ? `${match.text} ` : match.text;
        quill.deleteText(start, match.length, 'user');
        quill.insertText(start, text, 'user');
        quill.setSelection(start + text.length, 0, 'user');
      },
      true
    );
  },
};

export const organizeMods: ReadonlyArray<Mod> = [
  chatThemeMod,
  bulkSelectMod,
  snippetsMod,
];
