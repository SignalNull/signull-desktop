// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- mod kodu Signal'e ait değil

// Signal bileşenlerine MOD HOOK ile takılan küçük arayüz parçaları. Metinler
// React ile basılır (HTML olarak değil).
import { useEffect, useState } from 'react';
import type { JSX, ReactNode } from 'react';

import { formatFileSize } from '../../util/formatFileSize.std.ts';
import {
  getPrivacyVault,
  isActivityEnabled,
  isDeletedEnabled,
  usePrivacyStore,
} from './store.std.ts';
import { describeActivity } from './vault.std.ts';

export function useNow(intervalMs: number): number {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(id);
  }, [intervalMs]);
  return now;
}

/** Message.dom.tsx: silinen mesaj yerine saklanan orijinal metin. */
export function ModsDeletedCopy({
  messageId,
  fallback,
}: Readonly<{ messageId: string; fallback: ReactNode }>): JSX.Element {
  const copy = usePrivacyStore(() =>
    isDeletedEnabled() ? getPrivacyVault().deleted[messageId] : undefined
  );
  if (!copy) {
    return <>{fallback}</>;
  }
  return (
    <span className="ModsDeletedCopy">
      <span className="ModsDeletedCopy__Label">
        Karşı taraf bu mesajı sildi
      </span>
      {copy.body && <span className="ModsDeletedCopy__Body">{copy.body}</span>}
      {copy.attachments.map((a, index) => (
        // oxlint-disable-next-line react/no-array-index-key -- sabit liste
        <span key={index} className="ModsDeletedCopy__Attachment">
          {`Ek: ${a.fileName ?? a.contentType}${
            a.size == null ? '' : ` (${formatFileSize(a.size)})`
          }`}
        </span>
      ))}
    </span>
  );
}

/** ConversationHeader.dom.tsx: 1:1 sohbette bu cihazın gördüğü son etkinlik. */
export function ModsLastActivity({
  conversationId,
}: Readonly<{ conversationId: string }>): JSX.Element | null {
  const latest = usePrivacyStore(() =>
    isActivityEnabled()
      ? getPrivacyVault().activity[conversationId]?.[0]
      : undefined
  );
  const now = useNow(30 * 1000);
  if (!latest) {
    return null;
  }
  return (
    <div
      className="ModsLastActivity"
      title="Son etkinlik (bu cihazın gördüğü). Signal çevrimiçi bilgisi paylaşmaz; bu, bu cihaza gelen mesaj, yazıyor ve okundu bilgilerinden çıkarılır."
    >
      {`Son etkinlik: ${describeActivity(latest, now)}`}
    </div>
  );
}
