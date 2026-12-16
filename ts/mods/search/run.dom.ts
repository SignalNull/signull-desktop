// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- mod kodu Signal'e ait değil

// Renderer tarafı: Signal'in SQL kanalı (DataReader) ve "mesaja git" akışı.
import type { ClientReadableInterface } from '../../sql/Interface.std.ts';
import { MAX_RESULTS } from './query.std.ts';
import type { AdvancedSearchQuery, AdvancedSearchRow } from './query.std.ts';
import { filterByRegex } from './regex.std.ts';

/**
 * Client.dom.ts yüklenirken window.IPC'ye dokunur; mod kodu önyüklemede ondan
 * önce yüklendiği için statik import uygulamayı açılışta kırar. Tembel yükle.
 */
export async function withDataReader<T>(
  fn: (reader: ClientReadableInterface) => Promise<T>
): Promise<T> {
  const { DataReader } = await import('../../sql/Client.dom.ts');
  // DataReader her özellik için (then dahil) fonksiyon döndüren bir Proxy;
  // Promise'ten döndürülürse thenable sanılır ve asılı kalır.
  return fn(DataReader);
}

export type SearchOutcome = Readonly<{
  rows: ReadonlyArray<AdvancedSearchRow>;
  /** Regex süre bütçesi veya tarama sınırı yüzünden sonuçlar eksik olabilir. */
  partial: boolean;
}>;

export async function runAdvancedSearch(
  query: AdvancedSearchQuery,
  regex: RegExp | undefined
): Promise<SearchOutcome> {
  const rows = await withDataReader(reader => reader.modsAdvancedSearch(query));
  if (!regex) {
    return { rows, partial: false };
  }
  const { matches, truncated } = filterByRegex(rows, row => row.body, regex, {
    maxResults: MAX_RESULTS,
  });
  return {
    rows: matches,
    partial: truncated || rows.length >= query.limit,
  };
}

export type ContextMessage = Readonly<{
  id: string;
  body: string;
  sentAt: number | undefined;
  outgoing: boolean;
  sourceServiceId: string | undefined;
}>;

export type MessageContext = Readonly<{
  before: ReadonlyArray<ContextMessage>;
  after: ReadonlyArray<ContextMessage>;
}>;

export const CONTEXT_SIZE = 3;

/** Önceki/sonraki 3 mesaj (54); Signal'in sayfalama sorgularını kullanır. */
export async function getMessageContext(
  row: AdvancedSearchRow
): Promise<MessageContext> {
  const options = {
    conversationId: row.conversationId,
    messageId: row.id,
    receivedAt: row.receivedAt ?? undefined,
    sentAt: row.sentAt ?? undefined,
    includeStoryReplies: false,
    storyId: undefined,
    limit: CONTEXT_SIZE,
  };
  const [older, newer] = await withDataReader(reader =>
    Promise.all([
      reader.getOlderMessagesByConversation(options),
      reader.getNewerMessagesByConversation(options),
    ])
  );
  const toContext = (m: (typeof older)[number]): ContextMessage => ({
    id: m.id,
    body: m.body ?? '',
    sentAt: m.sent_at,
    outgoing: m.type === 'outgoing',
    sourceServiceId: m.sourceServiceId,
  });
  // İkisi de zaman sırasında döner (Signal eskileri kendisi ters çevirir).
  return { before: older.map(toContext), after: newer.map(toContext) };
}

export function senderName(
  type: string,
  sourceServiceId: string | null | undefined
): string {
  if (type === 'outgoing') {
    return 'Sen';
  }
  return (
    (sourceServiceId &&
      window.ConversationController.get(sourceServiceId)?.getTitle()) ||
    'Bilinmeyen'
  );
}

export function conversationTitle(conversationId: string): string {
  return (
    window.ConversationController.get(conversationId)?.getTitle() ??
    'Bilinmeyen sohbet'
  );
}

export function formatDate(ms: number | null | undefined): string {
  return ms ? new Date(ms).toLocaleString('tr-TR') : '';
}

/** Signal'in arama sonucuna tıklama akışı (MessageSearchResult ile aynı). */
export function goToMessage(conversationId: string, messageId: string): void {
  const actions = window.reduxActions?.conversations;
  if (!actions) {
    throw new Error('reduxActions.conversations yok');
  }
  actions.showConversation({ conversationId, messageId });
}

/**
 * Mod panelinin üst üste iki diyaloğunu (bölüm + yan panel) kapatır.
 * Radix katmanları document'teki Escape'i dinler; her olay en üsttekini kapatır.
 */
export async function closeModDialogs(): Promise<void> {
  for (let i = 0; i < 2; i += 1) {
    if (!document.querySelector('[role="dialog"]')) {
      return;
    }
    document.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })
    );
    // oxlint-disable-next-line no-await-in-loop -- React'in katmanı kaldırmasını bekle
    await new Promise(resolve => setTimeout(resolve, 50));
  }
}
