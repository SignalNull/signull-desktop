// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- bağımsız mod

// Ayarlar sayfasındaki mini sohbet maketi: sohbet listesi satırı, gelen ve
// giden balon, yazma alanı. Gerçek Signal sınıflarını kullanır; böylece tema
// (theme.std.ts, body.*-theme kapsamı) ve görünüm modlarının CSS'i (html[data-*])
// buna da uygulanır, ayar değişince anında görünür. Metinler sabit, sahte.
import type { CSSProperties, JSX } from 'react';

const OUTGOING_STYLE = {
  // Signal giden balon rengini inline değişkenle verir (Message.dom.tsx).
  '--module-message__container-bg': 'var(--axo-color-surface-message-outgoing)',
} as CSSProperties;

const AVATAR_STYLE = {
  width: 48,
  height: 48,
  '--module-Avatar__contents-bg': 'var(--axo-color-fill-accent)',
  '--module-Avatar__contents-fg': 'var(--axo-color-label-primary-oncolor)',
} as CSSProperties;

const CLASSES = {
  incoming: {
    messageClassName: 'module-message module-message--incoming',
    containerClassName:
      'module-message__container module-message__container--incoming',
    textClassName: 'module-message__text module-message__text--incoming',
    metadataClassName: 'module-message__metadata',
    dateClassName: 'module-message__metadata__date',
  },
  outgoing: {
    messageClassName: 'module-message module-message--outgoing',
    containerClassName:
      'module-message__container module-message__container--outgoing',
    textClassName: 'module-message__text module-message__text--outgoing',
    metadataClassName:
      'module-message__metadata module-message__metadata--outgoing',
    dateClassName: 'module-message__metadata__date',
  },
} as const;

function Message({
  direction,
  text,
  time,
}: Readonly<{
  direction: 'incoming' | 'outgoing';
  text: string;
  time: string;
}>): JSX.Element {
  const {
    messageClassName,
    containerClassName,
    textClassName,
    metadataClassName,
    dateClassName,
  } = CLASSES[direction];
  return (
    <div className={messageClassName}>
      <div className="module-message__container-outer">
        <div
          className={containerClassName}
          style={direction === 'outgoing' ? OUTGOING_STYLE : undefined}
        >
          <div className={textClassName}>{text}</div>
          <div className={metadataClassName}>
            <span className={dateClassName}>{time}</span>
            {direction === 'outgoing' && (
              <div className="module-message__metadata__status-icon module-message__metadata__status-icon--read" />
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

export function SettingsPreview({
  open,
  onToggle,
}: Readonly<{
  open: boolean;
  onToggle: (open: boolean) => void;
}>): JSX.Element {
  return (
    <details
      className="ModsPreview"
      open={open}
      onToggle={event => onToggle(event.currentTarget.open)}
    >
      <summary>Canlı önizleme</summary>
      {/* Maket etkileşimsiz; ekran okuyucuya sahte sohbet okutulmaz. */}
      <div className="ModsPreview__Frame" aria-hidden="true" inert>
        <div className="module-conversation-list__item--contact-or-conversation module-conversation-list__item--contact-or-conversation--is-selected ModsPreview__Row">
          <div className="module-conversation-list__item--contact-or-conversation__avatar-container">
            <div className="module-Avatar" style={AVATAR_STYLE}>
              <div className="module-Avatar__contents">
                <div className="module-Avatar__label" style={{ fontSize: 22 }}>
                  DÖ
                </div>
              </div>
            </div>
          </div>
          <div className="module-conversation-list__item--contact-or-conversation__content">
            <div className="module-conversation-list__item--contact-or-conversation__content__header">
              <div className="module-conversation-list__item--contact-or-conversation__content__header__name">
                Deniz (örnek)
              </div>
              <div className="module-conversation-list__item--contact-or-conversation__content__header__date">
                09:41
              </div>
            </div>
            <div className="module-conversation-list__item--contact-or-conversation__content__message">
              <div className="module-conversation-list__item--contact-or-conversation__content__message__text">
                Yeni tema çok iyi olmuş
              </div>
            </div>
          </div>
        </div>
        <div className="ConversationView__pane ModsPreview__Pane">
          <div className="ConversationView__timeline--container">
            <div className="ConversationView__timeline ModsPreview__Timeline">
              <Message
                direction="incoming"
                text="Yeni tema çok iyi olmuş"
                time="09:40"
              />
              <Message
                direction="outgoing"
                text="Teşekkürler, ayarlardan değiştirdim"
                time="09:41"
              />
            </div>
          </div>
          <div className="ConversationView__composition-area">
            <div className="CompositionArea ModsPreview__Composer">
              <div className="ModsPreview__Input">Mesaj yaz</div>
            </div>
          </div>
        </div>
      </div>
    </details>
  );
}
