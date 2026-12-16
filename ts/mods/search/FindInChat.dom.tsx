// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- mod kodu Signal'e ait değil
// oxlint-disable signal-desktop/enforce-file-suffix -- IPC köprüsü (settings.sandbox.ts) bilinçli

// Sohbet içinde bul ve vurgula (57). Ctrl+F açık sohbette bir arama çubuğu
// açar; eşleşen mesajlar Signal'in kendi FTS aramasıyla (searchMessages)
// bulunur, aralarında Signal'in "mesaja git" akışıyla gezilir. Ekrandaki
// metin CSS Custom Highlight API ile vurgulanır (DOM'a dokunulmaz).
import { useEffect, useState } from 'react';
import type { JSX } from 'react';
import { createRoot } from 'react-dom/client';
import type { Root } from 'react-dom/client';

import { getSelectedConversationId } from '../../state/selectors/nav.std.ts';
import type { Mod } from '../runner.std.ts';
import { getModSetting } from '../settings.sandbox.ts';
import { FIND_IN_CHAT_KEY } from './form.std.ts';
import {
  MAX_FIND_QUERY_LENGTH,
  buildFindRegex,
  findTextRanges,
} from './highlight.std.ts';
import { goToMessage, withDataReader } from './run.dom.ts';

const HIGHLIGHT_NAME = 'mods-find';
const MESSAGE_TEXT_SELECTOR = '.module-message__text';

function applyHighlights(regex: RegExp | undefined): number {
  if (!regex) {
    CSS.highlights.delete(HIGHLIGHT_NAME);
    return 0;
  }
  const ranges: Array<Range> = [];
  for (const el of document.querySelectorAll(MESSAGE_TEXT_SELECTOR)) {
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      for (const [start, end] of findTextRanges(
        node.textContent ?? '',
        regex
      )) {
        const range = new Range();
        range.setStart(node, start);
        range.setEnd(node, end);
        ranges.push(range);
      }
    }
  }
  CSS.highlights.set(HIGHLIGHT_NAME, new Highlight(...ranges));
  return ranges.length;
}

type FindBarProps = Readonly<{
  conversationId: string;
  onClose: () => void;
}>;

function FindBar({ conversationId, onClose }: FindBarProps): JSX.Element {
  const [query, setQuery] = useState('');
  const [searched, setSearched] = useState<string>();
  const [ids, setIds] = useState<ReadonlyArray<string>>([]);
  const [index, setIndex] = useState(-1);
  const [busy, setBusy] = useState(false);

  // Zaman tüneli yeniden çizildikçe (kaydırma, yeni mesaj) vurguyu tazele.
  useEffect(() => {
    const regex = searched ? buildFindRegex(searched) : undefined;
    let frame = 0;
    const refresh = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => applyHighlights(regex));
    };
    refresh();
    const observer = new MutationObserver(refresh);
    observer.observe(document.body, {
      childList: true,
      subtree: true,
      characterData: true,
    });
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
      CSS.highlights.delete(HIGHLIGHT_NAME);
    };
  }, [searched]);

  const go = (nextIds: ReadonlyArray<string>, nextIndex: number) => {
    const messageId = nextIds[nextIndex];
    if (messageId) {
      setIndex(nextIndex);
      goToMessage(conversationId, messageId);
    }
  };

  const step = async (direction: 1 | -1) => {
    const trimmed = query.trim();
    if (!trimmed) {
      return;
    }
    if (trimmed !== searched) {
      setBusy(true);
      let nextIds: ReadonlyArray<string> = [];
      try {
        const results = await withDataReader(reader =>
          reader.searchMessages({
            query: trimmed,
            conversationId,
            filterByUnread: false,
          })
        );
        nextIds = results.map(r => r.id);
      } catch {
        // Arama hatası "Sonuç yok" olarak görünür; mesaj içeriği loglanmaz.
      }
      setBusy(false);
      setIds(nextIds);
      setSearched(trimmed);
      if (nextIds.length > 0) {
        go(nextIds, 0);
      } else {
        setIndex(-1);
      }
      return;
    }
    if (ids.length > 0) {
      // Sonuçlar yeniden eskiye; ileri = daha eski mesaj.
      go(ids, (index + direction + ids.length) % ids.length);
    }
  };

  let status = '';
  if (busy) {
    status = 'Aranıyor…';
  } else if (searched != null) {
    status = ids.length ? `${index + 1}/${ids.length}` : 'Sonuç yok';
  }

  return (
    <div className="ModsFindBar" role="search" aria-label="Sohbette bul">
      <input
        className="ModsDrawer__Input"
        aria-label="Sohbette ara"
        placeholder="Sohbette ara"
        value={query}
        maxLength={MAX_FIND_QUERY_LENGTH}
        onChange={e => setQuery(e.target.value)}
        onKeyDown={e => {
          if (e.key === 'Enter') {
            e.preventDefault();
            void step(e.shiftKey ? -1 : 1);
          } else if (e.key === 'Escape') {
            e.preventDefault();
            onClose();
          }
        }}
      />
      <span className="ModsFindBar__Status" role="status">
        {status}
      </span>
      <button
        type="button"
        className="ModsFindBar__Button"
        aria-label="Daha yeni eşleşme"
        onClick={() => step(-1)}
      >
        ↓
      </button>
      <button
        type="button"
        className="ModsFindBar__Button"
        aria-label="Daha eski eşleşme"
        onClick={() => step(1)}
      >
        ↑
      </button>
      <button
        type="button"
        className="ModsFindBar__Button"
        aria-label="Kapat"
        onClick={onClose}
      >
        ×
      </button>
    </div>
  );
}

function getOpenConversationId(): string | undefined {
  return getSelectedConversationId(window.reduxStore.getState());
}

export const findInChatMod: Mod = {
  id: 'search.find-in-chat',
  start() {
    if (typeof Highlight === 'undefined' || !CSS.highlights) {
      throw new Error('CSS Custom Highlight API yok');
    }

    let root: Root | undefined;
    let host: HTMLElement | undefined;
    let openFor: string | undefined;
    let unsubscribe: (() => void) | undefined;

    const close = () => {
      unsubscribe?.();
      unsubscribe = undefined;
      root?.unmount();
      host?.remove();
      root = undefined;
      host = undefined;
      openFor = undefined;
    };

    const open = (conversationId: string) => {
      if (openFor !== conversationId) {
        close();
        host = document.createElement('div');
        document.body.append(host);
        root = createRoot(host);
        openFor = conversationId;
        // Sohbet değişince çubuğu kapat; sonuçlar o sohbete ait.
        unsubscribe = window.reduxStore.subscribe(() => {
          if (getOpenConversationId() !== openFor) {
            close();
          }
        });
      }
      root?.render(<FindBar conversationId={conversationId} onClose={close} />);
      // İlk çizim eşzamansız; bir sonraki karede odakla.
      const target = host;
      requestAnimationFrame(() => {
        const input = target?.querySelector('input');
        input?.focus();
        input?.select();
      });
    };

    window.addEventListener(
      'keydown',
      event => {
        if (
          !getModSetting(FIND_IN_CHAT_KEY, false) ||
          !(event.ctrlKey || event.metaKey) ||
          event.shiftKey ||
          event.altKey ||
          event.key.toLowerCase() !== 'f'
        ) {
          return;
        }
        const conversationId = getOpenConversationId();
        if (!conversationId) {
          return;
        }
        event.preventDefault();
        event.stopImmediatePropagation();
        open(conversationId);
      },
      { capture: true }
    );
  },
};
