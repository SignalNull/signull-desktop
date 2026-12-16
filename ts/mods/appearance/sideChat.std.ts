// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- mod kodu Signal'e ait değil

// 161: ikinci sohbet panelinin saf mantığı (sayfa birleştirme, satır metni).

export const SIDE_PAGE = 50;

export type SideRowSource = Readonly<{
  id: string;
  type?: string;
  body?: string;
  bodyRanges?: ReadonlyArray<unknown>;
  attachments?: ReadonlyArray<unknown>;
  deletedForEveryone?: boolean;
  isErased?: boolean;
  isViewOnce?: boolean;
  sourceServiceId?: string;
  sent_at?: number;
  received_at?: number;
}>;

export type SideRow = Readonly<{
  id: string;
  outgoing: boolean;
  text: string;
  sourceServiceId: string | undefined;
  sentAt: number | undefined;
  receivedAt: number | undefined;
}>;

/** Yalnız gelen/giden mesajlar; biçimli ve tek seferlik içerik açılmaz. */
export function toSideRow(m: SideRowSource): SideRow | undefined {
  if (m.type !== 'incoming' && m.type !== 'outgoing') return undefined;
  let text: string;
  if (m.deletedForEveryone || m.isErased) text = 'Bu mesaj silindi';
  else if (m.isViewOnce) text = 'Tek seferlik medya';
  else if (m.bodyRanges?.length) text = 'Biçimli mesaj, ana alanda aç';
  else {
    const body = m.body?.trim() ?? '';
    const files = m.attachments?.length ?? 0;
    text = body;
    if (files) text = body ? '[Ek] ' + body : '[Ek]';
  }
  if (!text) return undefined;
  return {
    id: m.id,
    outgoing: m.type === 'outgoing',
    text,
    sourceServiceId: m.sourceServiceId,
    sentAt: m.sent_at,
    receivedAt: m.received_at,
  };
}

function order(a: SideRow, b: SideRow): number {
  return (
    (a.receivedAt ?? 0) - (b.receivedAt ?? 0) ||
    (a.sentAt ?? 0) - (b.sentAt ?? 0)
  );
}

/** Kimliğe göre birleştirir (düzenleme/silme yeni hâli alır), zaman sırasında döner. */
export function mergeRows(
  current: ReadonlyArray<SideRow>,
  incoming: ReadonlyArray<SideRow>
): Array<SideRow> {
  const byId = new Map(current.map(row => [row.id, row]));
  for (const row of incoming) byId.set(row.id, row);
  return Array.from(byId.values()).sort(order);
}
