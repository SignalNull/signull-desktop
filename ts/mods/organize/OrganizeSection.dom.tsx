// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- mod kodu Signal'e ait değil

// Yan panel "Düzenleme" bölümü: 12, 36, 38, 39.
import { useId, useState } from 'react';
import type { FormEvent, JSX, ReactNode } from 'react';
import { useSelector } from 'react-redux';

import { AxoSwitch } from '../../axo/AxoSwitch.dom.tsx';
import type { StateType } from '../../state/reducer.preload.ts';
import { getSelectedConversationId } from '../../state/selectors/nav.std.ts';
import {
  closeModSection,
  registerModSection,
  useModSetting,
} from '../registry.dom.ts';
import {
  MAX_SNIPPETS,
  MAX_SNIPPET_TEXT,
  SETTINGS,
  SNIPPET_TRIGGER,
  sanitizeChatColors,
  sanitizeSnippets,
  sanitizeStarred,
} from './logic.std.ts';
import type { ChatColors } from './logic.std.ts';

function Toggle({
  setting,
  title,
  hint,
  children,
}: {
  setting: string;
  title: string;
  hint: string;
  children?: ReactNode;
}): JSX.Element {
  const [enabled, setEnabled] = useModSetting(setting, false);
  const id = useId();
  return (
    <section className="ModsSection OrganizeSection__Group">
      <div className="OrganizeSection__Row">
        <label className="ModsSection__Label" htmlFor={id}>
          {title}
        </label>
        <AxoSwitch.Root
          id={id}
          checked={enabled}
          onCheckedChange={next => setEnabled(next)}
        />
      </div>
      <p className="ModsDrawer__Hint">{hint}</p>
      {enabled && children}
    </section>
  );
}

const COLOR_FIELDS: ReadonlyArray<[keyof ChatColors, string, string]> = [
  ['background', 'Arka plan', '#ffffff'],
  ['incoming', 'Gelen balon', '#e9e9e9'],
  ['outgoing', 'Giden balon', '#2c6bed'],
];

function ChatThemeEditor(): JSX.Element {
  const conversationId = useSelector(getSelectedConversationId);
  const title = useSelector((state: StateType) =>
    conversationId
      ? state.conversations.conversationLookup[conversationId]?.title
      : undefined
  );
  const [raw, setRaw] = useModSetting<Record<string, unknown>>(
    SETTINGS.chatThemes,
    {}
  );
  if (!conversationId) {
    return (
      <p className="ModsDrawer__Hint">Renk vermek için önce bir sohbet aç.</p>
    );
  }
  const current = sanitizeChatColors(raw[conversationId]);
  const save = (next: ChatColors | undefined) => {
    const all = { ...raw };
    if (next && Object.keys(next).length) {
      all[conversationId] = next;
    } else {
      delete all[conversationId];
    }
    void setRaw(all);
  };
  return (
    <div className="OrganizeSection__Box">
      <p className="ModsSection__Label">Bu sohbet: {title ?? '—'}</p>
      <div className="OrganizeSection__Colors">
        {COLOR_FIELDS.map(([key, label, fallback]) => (
          <label key={key} className="OrganizeSection__Color">
            <input
              type="color"
              value={current[key] ?? fallback}
              onChange={e => save({ ...current, [key]: e.target.value })}
            />
            {label}
            {current[key] ? '' : ' (Signal)'}
          </label>
        ))}
      </div>
      <button
        type="button"
        className="ModsDrawer__Button ModsDrawer__Button--secondary"
        onClick={() => save(undefined)}
      >
        Sıfırla
      </button>
    </div>
  );
}

function previewOf(
  messages: StateType['conversations']['messagesLookup'],
  id: string
): string {
  const body =
    messages[id]?.body ?? window.MessageCache.getById(id)?.get('body');
  if (!body) {
    return 'Mesaj';
  }
  return body.length > 80 ? `${body.slice(0, 80)}…` : body;
}

function StarredList(): JSX.Element {
  const [raw, setRaw] = useModSetting<unknown>(SETTINGS.starred, []);
  const conversations = useSelector(
    (s: StateType) => s.conversations.conversationLookup
  );
  const messages = useSelector(
    (s: StateType) => s.conversations.messagesLookup
  );
  const list = sanitizeStarred(raw);
  if (!list.length) {
    return (
      <p className="ModsDrawer__Hint">
        Henüz yıldızlı mesaj yok. Mesaj menüsünden “Yıldızla” de.
      </p>
    );
  }
  return (
    <ul className="OrganizeSection__List" aria-label="Yıldızlı mesajlar">
      {list.map(item => (
        <li key={item.id} className="OrganizeSection__Item">
          <button
            type="button"
            className="OrganizeSection__ItemMain"
            onClick={() => {
              window.reduxActions.conversations.showConversation({
                conversationId: item.conversationId,
                messageId: item.id,
              });
              closeModSection();
            }}
          >
            <span className="OrganizeSection__ItemTitle">
              {conversations[item.conversationId]?.title ?? 'Sohbet'}
              {' · '}
              {new Date(item.sentAt).toLocaleString('tr-TR')}
            </span>
            <span className="ModsDrawer__Hint">
              {previewOf(messages, item.id)}
            </span>
          </button>
          <button
            type="button"
            className="ModsDrawer__Button ModsDrawer__Button--secondary"
            aria-label="Yıldızı kaldır"
            onClick={() => setRaw(list.filter(s => s.id !== item.id))}
          >
            Kaldır
          </button>
        </li>
      ))}
    </ul>
  );
}

function SnippetEditor(): JSX.Element {
  const [raw, setRaw] = useModSetting<unknown>(SETTINGS.snippets, {});
  const snippets = sanitizeSnippets(raw);
  const [trigger, setTrigger] = useState('');
  const [text, setText] = useState('');
  const [error, setError] = useState('');
  const triggerId = useId();
  const textId = useId();

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const key = trigger.replace(/^\//, '');
    if (!SNIPPET_TRIGGER.test(key)) {
      setError('Kısayol: harf, rakam, - veya _ (en fazla 32).');
      return;
    }
    if (!text.trim() || text.length > MAX_SNIPPET_TEXT) {
      setError(`Metin 1-${MAX_SNIPPET_TEXT} karakter olmalı.`);
      return;
    }
    if (
      !Object.hasOwn(snippets, key) &&
      Object.keys(snippets).length >= MAX_SNIPPETS
    ) {
      setError(`En fazla ${MAX_SNIPPETS} kısayol.`);
      return;
    }
    await setRaw({ ...snippets, [key]: text });
    setTrigger('');
    setText('');
    setError('');
  };

  return (
    <div className="OrganizeSection__Box">
      <ul className="OrganizeSection__List" aria-label="Kısayollar">
        {Object.entries(snippets).map(([key, value]) => (
          <li key={key} className="OrganizeSection__Item">
            <span className="OrganizeSection__ItemMain">
              <span className="OrganizeSection__ItemTitle">/{key}</span>
              <span className="ModsDrawer__Hint">{value}</span>
            </span>
            <button
              type="button"
              className="ModsDrawer__Button ModsDrawer__Button--secondary"
              aria-label={`/${key} kısayolunu sil`}
              onClick={() => {
                void setRaw(
                  Object.fromEntries(
                    Object.entries(snippets).filter(([k]) => k !== key)
                  )
                );
              }}
            >
              Sil
            </button>
          </li>
        ))}
      </ul>
      <form className="ModsDrawer__AddForm" onSubmit={submit}>
        <label className="ModsDrawer__Hint" htmlFor={triggerId}>
          Kısayol (ör. adres)
        </label>
        <input
          id={triggerId}
          className="ModsDrawer__Input"
          value={trigger}
          maxLength={33}
          onChange={e => setTrigger(e.target.value)}
        />
        <label className="ModsDrawer__Hint" htmlFor={textId}>
          Yerine yazılacak metin
        </label>
        <textarea
          id={textId}
          className="ModsDrawer__Input"
          value={text}
          rows={2}
          maxLength={MAX_SNIPPET_TEXT}
          onChange={e => setText(e.target.value)}
        />
        <button type="submit" className="ModsDrawer__Button">
          Kısayol ekle
        </button>
        {error && (
          <p className="ModsDrawer__Error" role="alert">
            {error}
          </p>
        )}
      </form>
    </div>
  );
}

function OrganizeSection(): JSX.Element {
  return (
    <div className="OrganizeSection">
      <Toggle
        setting={SETTINGS.chatThemeEnabled}
        title="Sohbet başına renkler"
        hint="Açık sohbetin arka plan ve balon renklerini sadece o sohbet için değiştirir."
      >
        <ChatThemeEditor />
      </Toggle>
      <Toggle
        setting={SETTINGS.bulkEnabled}
        title="Toplu seçim"
        hint="Sohbet listesinde Ctrl+tık ile birden çok sohbet seç; alttaki çubuktan okundu işaretle, sustur veya arşivle. Esc seçimi temizler."
      />
      <Toggle
        setting={SETTINGS.starsEnabled}
        title="Yıldızlı mesajlar"
        hint="Mesaj menüsüne “Yıldızla” ekler. Yıldızlar sadece bu cihazda tutulur."
      >
        <StarredList />
      </Toggle>
      <Toggle
        setting={SETTINGS.snippetsEnabled}
        title="Metin kısayolları"
        hint="Mesaj kutusunda /kısayol yazıp Boşluk veya Tab'a bas, metinle değişir. @bahsetme ve :emoji tamamlama Signal'de zaten var."
      >
        <SnippetEditor />
      </Toggle>
    </div>
  );
}

registerModSection({
  id: 'organize',
  title: 'Düzenleme',
  icon: 'folder',
  order: 400,
  render: () => <OrganizeSection />,
});
