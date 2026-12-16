// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- bağımsız mod
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type JSX,
} from 'react';
import { useSelector } from 'react-redux';
import type { StateType } from '../../state/reducer.preload.ts';
import { createLogger } from '../../logging/log.std.ts';
import { useModSetting } from '../registry.dom.ts';
import { shouldHoldSend } from './hooks.std.ts';
import { useRecipient } from './recipient.dom.tsx';
import {
  subscribeSecureChats,
  getSecureChats,
} from '../security/lock/secureChats.dom.ts';
import { senderName, withDataReader } from '../search/run.dom.ts';
import {
  SIDE_PAGE,
  mergeRows,
  toSideRow,
  type SideRow,
} from './sideChat.std.ts';

const log = createLogger('mods:side-chat');

export function SideChat({
  selected,
}: {
  selected: string | undefined;
}): JSX.Element | null {
  const [enabled] = useModSetting('studio.split', false);
  const [present] = useModSetting('studio.present', false);
  const [shoulder] = useModSetting('appearance.shoulder', false);
  if (!enabled || present || shoulder || !selected) return null;
  return <Preview selected={selected} />;
}

async function loadPage(
  conversationId: string,
  before: SideRow | undefined
): Promise<Array<SideRow>> {
  const messages = await withDataReader(reader =>
    reader.getOlderMessagesByConversation({
      conversationId,
      includeStoryReplies: false,
      storyId: undefined,
      limit: SIDE_PAGE,
      messageId: before?.id,
      receivedAt: before?.receivedAt,
      sentAt: before?.sentAt,
    })
  );
  return messages.flatMap(m => toSideRow(m) ?? []);
}

function History({
  id,
  version,
  group,
}: {
  id: string;
  version: string;
  group: boolean;
}): JSX.Element {
  const [rows, setRows] = useState<ReadonlyArray<SideRow>>([]);
  const [more, setMore] = useState(true);
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');
  const list = useRef<HTMLOListElement>(null);
  const stick = useRef(true);
  // Yeni mesaj, düzenleme veya silmede en yeni sayfa yeniden okunur ve birleştirilir.
  useEffect(() => {
    // version: son mesaj veya zaman damgası değişince yeniden oku.
    if (!version) return undefined;
    let alive = true;
    void (async () => {
      try {
        const page = await loadPage(id, undefined);
        if (!alive) return;
        setRows(old => mergeRows(old, page));
        setState('ready');
      } catch {
        if (!alive) return;
        log.warn('ikinci sohbet geçmişi okunamadı');
        setState('error');
      }
    })();
    return () => {
      alive = false;
    };
  }, [id, version]);
  useLayoutEffect(() => {
    const el = list.current;
    if (el && stick.current && rows.length) el.scrollTop = el.scrollHeight;
  }, [rows]);
  async function loadMore(): Promise<void> {
    const oldest = rows[0];
    if (!oldest) return;
    stick.current = false;
    try {
      const page = await loadPage(id, oldest);
      if (page.length < SIDE_PAGE) setMore(false);
      setRows(old => mergeRows(old, page));
    } catch {
      log.warn('ikinci sohbetin eski mesajları okunamadı');
      setState('error');
    }
  }
  return (
    <>
      {more && rows.length >= SIDE_PAGE && (
        <button type="button" onClick={loadMore}>
          Daha fazla yükle
        </button>
      )}
      <ol
        ref={list}
        className="StudioSide__History"
        aria-label="İkinci sohbet geçmişi"
        onScroll={e => {
          const el = e.currentTarget;
          stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 24;
        }}
      >
        {rows.map(row => (
          <li
            key={row.id}
            dir="auto"
            className={
              row.outgoing
                ? 'StudioSide__Row StudioSide__Row--outgoing'
                : 'StudioSide__Row'
            }
          >
            {group && !row.outgoing && (
              <b>{senderName('incoming', row.sourceServiceId)}: </b>
            )}
            {row.text}
          </li>
        ))}
      </ol>
      {state === 'loading' && <small role="status">Yükleniyor</small>}
      {state === 'error' && <small role="status">Geçmiş okunamadı</small>}
      {state === 'ready' && !rows.length && <small>Mesaj yok</small>}
    </>
  );
}

function Preview({ selected }: { selected: string }): JSX.Element | null {
  const [id, pin] = useState<string>();
  const [draft, edit] = useState('');
  const secure = useSyncExternalStore(subscribeSecureChats, getSecureChats);
  const chat = useSelector(
    (state: StateType) => state.conversations.conversationLookup[id ?? selected]
  );
  // Ana yazma alanıyla aynı benzer ad denetimi ve gönderim onayı.
  const recipient = useRecipient(id ?? selected);
  const [armed, arm] = useState(false);
  if (!id) {
    if (
      !chat ||
      secure.hide.includes(selected) ||
      secure.cover.includes(selected)
    )
      return null;
    return (
      <button type="button" className="StudioPin" onClick={() => pin(selected)}>
        Yan yana
      </button>
    );
  }
  const allowed =
    chat && !secure.hide.includes(id) && !secure.cover.includes(id);
  const canSend =
    chat != null &&
    chat.acceptedMessageRequest &&
    !chat.isBlocked &&
    !chat.left &&
    !(chat.announcementsOnly && !chat.areWeAdmin);
  function send(): void {
    const message = draft.trim();
    if (!id || !message || recipient.blocked) return;
    if (shouldHoldSend() && !armed) {
      arm(true);
      return;
    }
    arm(false);
    try {
      // Signal'in yazma alanıyla aynı yol: ön kontroller ve gönderim kuyruğu.
      window.reduxActions.composer.sendMultiMediaMessage(id, { message });
      edit('');
    } catch {
      log.warn('ikinci sohbetten gönderilemedi');
    }
  }
  return (
    <aside className="StudioSide" aria-label="İkinci sohbet">
      <button
        type="button"
        onClick={() => {
          pin(undefined);
          edit('');
        }}
      >
        Kapat ve taslağı sil
      </button>
      {allowed && (
        <>
          <strong dir="auto">{chat.title}</strong>
          <button
            type="button"
            disabled={selected === id}
            onClick={() =>
              window.reduxActions.conversations.showConversation({
                conversationId: id,
              })
            }
          >
            Ana alanda aç
          </button>
          <History
            key={id}
            id={id}
            group={chat.type === 'group'}
            version={
              String(chat.timestamp ?? 0) +
              ':' +
              (chat.lastMessage && !chat.lastMessage.deletedForEveryone
                ? chat.lastMessage.text
                : 'deleted')
            }
          />
          <label>
            Geçici taslak
            <textarea
              dir="auto"
              maxLength={8192}
              rows={4}
              value={draft}
              disabled={!canSend}
              onChange={e => {
                arm(false);
                edit(e.currentTarget.value);
              }}
            />
          </label>
          {recipient.banner}
          <button
            type="button"
            disabled={!canSend || !draft.trim() || recipient.blocked}
            onClick={send}
          >
            {armed ? 'Göndermeyi onayla' : 'Gönder'}
          </button>
          <small>
            {canSend
              ? 'Gönderilmeyen taslak yalnızca bu panelde kalır; paneli kapattığında veya sunum moduna geçtiğinde silinir.'
              : 'Bu sohbete buradan gönderilemiyor; ana alanda aç.'}
          </small>
        </>
      )}
    </aside>
  );
}
