// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- mod kodu Signal'e ait değil

// Yan panel "Gelişmiş arama" bölümü (52-56) ve bul-vurgula anahtarı (57).
import { useId, useMemo, useState } from 'react';
import type { JSX } from 'react';

import { AxoSwitch } from '../../axo/AxoSwitch.dom.tsx';
import { isMe } from '../../util/whatTypeOfConversation.dom.ts';
import { registerModSection, useModSetting } from '../registry.dom.ts';
import {
  EMPTY_FORM,
  FIND_IN_CHAT_KEY,
  SAVED_SEARCHES_KEY,
  formToQuery,
  parseSavedSearches,
  removeSavedSearch,
  upsertSavedSearch,
} from './form.std.ts';
import type { SearchForm } from './form.std.ts';
import { FILE_KINDS } from './query.std.ts';
import type { AdvancedSearchRow, FileKind } from './query.std.ts';
import {
  closeModDialogs,
  conversationTitle,
  formatDate,
  getMessageContext,
  goToMessage,
  runAdvancedSearch,
  senderName,
} from './run.dom.ts';
import type { ContextMessage, MessageContext } from './run.dom.ts';

const PREVIEW_LENGTH = 240;

function preview(body: string | null | undefined): string {
  if (!body) {
    return '(metin yok)';
  }
  return body.length > PREVIEW_LENGTH
    ? `${body.slice(0, PREVIEW_LENGTH)}…`
    : body;
}

function useSenderOptions(): ReadonlyArray<{ id: string; title: string }> {
  return useMemo(
    () =>
      window.ConversationController.getAll()
        .filter(c => c.get('type') === 'private' && !isMe(c.attributes))
        .flatMap(c => {
          const serviceId = c.getServiceId();
          return serviceId ? [{ id: serviceId, title: c.getTitle() }] : [];
        })
        .sort((a, b) => a.title.localeCompare(b.title, 'tr')),
    []
  );
}

function AdvancedSearchSection(): JSX.Element {
  const id = useId();
  const [findInChat, setFindInChat] = useModSetting(FIND_IN_CHAT_KEY, false);
  const [savedRaw, setSaved] = useModSetting<unknown>(SAVED_SEARCHES_KEY, []);
  const saved = useMemo(() => parseSavedSearches(savedRaw), [savedRaw]);
  const senders = useSenderOptions();

  const [form, setForm] = useState<SearchForm>(EMPTY_FORM);
  const [saveName, setSaveName] = useState('');
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [results, setResults] = useState<ReadonlyArray<AdvancedSearchRow>>();
  const [partial, setPartial] = useState(false);

  const update = <K extends keyof SearchForm>(key: K, value: SearchForm[K]) => {
    setError(undefined);
    setForm(prev => ({ ...prev, [key]: value }));
  };

  const search = async (next: SearchForm) => {
    const built = formToQuery(next);
    if (!built.ok) {
      setError(built.error);
      return;
    }
    setError(undefined);
    setBusy(true);
    try {
      const outcome = await runAdvancedSearch(built.query, built.regex);
      setResults(outcome.rows);
      setPartial(outcome.partial);
    } catch {
      setError('Arama başarısız oldu');
    }
    setBusy(false);
  };

  return (
    <div className="ModsSection">
      <div className="ModsSearch__SwitchRow">
        <span id={`${id}-find`}>Sohbet içinde bul ve vurgula (Ctrl+F)</span>
        <AxoSwitch.Root
          labelledby={`${id}-find`}
          checked={findInChat}
          onCheckedChange={setFindInChat}
        />
      </div>

      <form
        className="ModsSearch__Form"
        aria-label="Gelişmiş arama formu"
        onSubmit={e => {
          e.preventDefault();
          void search(form);
        }}
      >
        <label className="ModsSection__Label" htmlFor={`${id}-text`}>
          Metin
        </label>
        <input
          id={`${id}-text`}
          className="ModsDrawer__Input"
          value={form.text}
          maxLength={500}
          onChange={e => update('text', e.target.value)}
        />

        <label className="ModsSection__Label" htmlFor={`${id}-regex`}>
          Regex
        </label>
        <div className="ModsDrawer__AddFormRow">
          <input
            id={`${id}-regex`}
            className="ModsDrawer__Input ModsSearch__Mono"
            value={form.regex}
            maxLength={200}
            spellCheck={false}
            onChange={e => update('regex', e.target.value)}
          />
          <label className="ModsSearch__Inline">
            <input
              type="checkbox"
              checked={form.caseSensitive}
              onChange={e => update('caseSensitive', e.target.checked)}
            />
            Aa
            <span className="ModsDrawer__SrOnly">büyük/küçük harf duyarlı</span>
          </label>
        </div>

        <div className="ModsSearch__Grid">
          <label htmlFor={`${id}-sender`}>Gönderen</label>
          <select
            id={`${id}-sender`}
            className="ModsDrawer__Input"
            value={form.sender}
            onChange={e => update('sender', e.target.value)}
          >
            <option value="">Herkes</option>
            <option value="me">Ben</option>
            {senders.map(s => (
              <option key={s.id} value={s.id}>
                {s.title}
              </option>
            ))}
          </select>

          <label htmlFor={`${id}-from`}>Başlangıç</label>
          <input
            id={`${id}-from`}
            type="date"
            className="ModsDrawer__Input"
            value={form.from}
            onChange={e => update('from', e.target.value)}
          />

          <label htmlFor={`${id}-to`}>Bitiş</label>
          <input
            id={`${id}-to`}
            type="date"
            className="ModsDrawer__Input"
            value={form.to}
            onChange={e => update('to', e.target.value)}
          />

          <label htmlFor={`${id}-file`}>Dosya türü</label>
          <select
            id={`${id}-file`}
            className="ModsDrawer__Input"
            value={form.fileKind}
            onChange={e => update('fileKind', e.target.value as FileKind | '')}
          >
            <option value="">Hepsi</option>
            {Object.entries(FILE_KINDS).map(([kind, { label }]) => (
              <option key={kind} value={kind}>
                {label}
              </option>
            ))}
          </select>
        </div>

        <div className="ModsDrawer__AddFormRow">
          <button type="submit" className="ModsDrawer__Button" disabled={busy}>
            {busy ? 'Aranıyor…' : 'Ara'}
          </button>
          <button
            type="button"
            className="ModsDrawer__Button ModsDrawer__Button--secondary"
            onClick={() => {
              setForm(EMPTY_FORM);
              setResults(undefined);
              setError(undefined);
            }}
          >
            Temizle
          </button>
        </div>
        <p className="ModsDrawer__Hint">
          Regex, metin alanı doluysa onun sonuçlarında; boşsa son 5000 mesajda
          çalışır.
        </p>
      </form>

      <div className="ModsDrawer__AddFormRow">
        <input
          className="ModsDrawer__Input"
          aria-label="Arama adı"
          placeholder="Arama adı"
          value={saveName}
          maxLength={60}
          onChange={e => setSaveName(e.target.value)}
        />
        <button
          type="button"
          className="ModsDrawer__Button ModsDrawer__Button--secondary"
          disabled={!saveName.trim()}
          onClick={async () => {
            await setSaved(
              upsertSavedSearch(saved, { name: saveName.trim(), form })
            );
            setSaveName('');
          }}
        >
          Aramayı kaydet
        </button>
      </div>

      {saved.length > 0 && (
        <ul className="ModsSearch__Saved" aria-label="Kayıtlı aramalar">
          {saved.map(s => (
            <li key={s.name}>
              <button
                type="button"
                className="ModsSearch__Chip"
                onClick={() => {
                  setForm(s.form);
                  void search(s.form);
                }}
              >
                {s.name}
              </button>
              <button
                type="button"
                className="ModsSearch__ChipRemove"
                aria-label={`${s.name} kaydını sil`}
                onClick={() => setSaved(removeSavedSearch(saved, s.name))}
              >
                ×
              </button>
            </li>
          ))}
        </ul>
      )}

      {error && (
        <p className="ModsDrawer__Error" role="alert">
          {error}
        </p>
      )}

      {results && (
        <section aria-label="Arama sonuçları">
          <p className="ModsDrawer__Hint" role="status">
            {results.length} sonuç
            {partial && ' (tarama sınırına ulaşıldı, sonuçlar eksik olabilir)'}
          </p>
          <ul className="ModsSearch__Results">
            {results.map(row => (
              <ResultItem key={row.id} row={row} />
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

function ResultItem({ row }: { row: AdvancedSearchRow }): JSX.Element {
  const [context, setContext] = useState<MessageContext | 'loading'>();

  return (
    <li className="ModsSearch__Result">
      <button
        type="button"
        className="ModsSearch__ResultMain"
        onClick={async () => {
          await closeModDialogs();
          goToMessage(row.conversationId, row.id);
        }}
      >
        <span className="ModsSearch__ResultMeta">
          {conversationTitle(row.conversationId)} ·{' '}
          {senderName(row.type, row.sourceServiceId)} · {formatDate(row.sentAt)}
        </span>
        <span className="ModsSearch__ResultBody">{preview(row.body)}</span>
      </button>
      <button
        type="button"
        className="ModsSearch__ContextToggle"
        aria-expanded={context != null && context !== 'loading'}
        onClick={async () => {
          if (context) {
            setContext(undefined);
            return;
          }
          setContext('loading');
          try {
            setContext(await getMessageContext(row));
          } catch {
            setContext(undefined);
          }
        }}
      >
        {context ? 'Bağlamı gizle' : 'Bağlamı göster'}
      </button>
      {context === 'loading' && <p className="ModsDrawer__Hint">Yükleniyor…</p>}
      {context && context !== 'loading' && (
        <ol className="ModsSearch__Context" aria-label="Bağlam">
          {context.before.map(m => (
            <ContextLine key={m.id} message={m} />
          ))}
          <li className="ModsSearch__ContextLine ModsSearch__ContextLine--hit">
            <b>{senderName(row.type, row.sourceServiceId)}:</b>{' '}
            {preview(row.body)}
          </li>
          {context.after.map(m => (
            <ContextLine key={m.id} message={m} />
          ))}
        </ol>
      )}
    </li>
  );
}

function ContextLine({ message }: { message: ContextMessage }): JSX.Element {
  return (
    <li className="ModsSearch__ContextLine">
      <b>
        {senderName(
          message.outgoing ? 'outgoing' : 'incoming',
          message.sourceServiceId
        )}
        :
      </b>{' '}
      {preview(message.body)}
    </li>
  );
}

registerModSection({
  id: 'search',
  title: 'Gelişmiş arama',
  icon: 'search',
  order: 500,
  render: () => <AdvancedSearchSection />,
});
