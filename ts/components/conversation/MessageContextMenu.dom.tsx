// Copyright 2023 Signal Messenger, LLC
// SPDX-License-Identifier: AGPL-3.0-only

import { useRef, type ReactNode, type JSX } from 'react';
import type { LocalizerType } from '../../types/I18N.std.ts';
import { AxoMenuBuilder } from '../../axo/menus/AxoMenuBuilder.dom.tsx';
import { isInternalFeaturesEnabled } from '../../util/isInternalFeaturesEnabled.std.ts';
// MOD HOOK: mesaj yıldızlama (bkz. ts/mods/organize/)
import { StarMessageMenuItem } from '../../mods/organize/StarMessageMenuItem.dom.tsx';
// MOD HOOK: "Sesli oku" menü öğesi (bkz. ts/mods/media/)
import { ModSpeakMenuItem } from '../../mods/media/hooks.dom.tsx';
// MOD HOOK: menü sırası ve gizleme (bkz. ts/mods/appearance/layout/)
import { messageActions } from '../../mods/appearance/layout/menus.dom.tsx';

type MessageContextMenuProps = Readonly<{
  i18n: LocalizerType;
  renderer: AxoMenuBuilder.Renderer;
  onOpenChange?: (open: boolean) => void;
  disabled?: boolean;
  shouldShowAdditional: boolean;
  onDebugMessage: (() => void) | null;
  onDownload: (() => void) | null;
  onEdit: (() => void) | null;
  onReplyToMessage: (() => void) | null;
  onReplyPrivately: (() => void) | null;
  onReact: (() => void) | null;
  onEndPoll: (() => void) | null;
  onRetryMessageSend: (() => void) | null;
  onRetryDeleteForEveryone: (() => void) | null;
  onCopy: (() => void) | null;
  onForward: (() => void) | null;
  onDeleteMessage: (() => void) | null;
  onFavoriteSticker: (() => void) | null;
  onUnfavoriteSticker: (() => void) | null;
  onPinMessage: (() => void) | null;
  onUnpinMessage: (() => void) | null;
  onMoreInfo: (() => void) | null;
  onSelect: (() => void) | null;
  modMessageId?: string; // MOD HOOK: mesaj yıldızlama (bkz. ts/mods/organize/)
  children: ReactNode;
}>;

export function MessageContextMenu({
  i18n,
  renderer,
  onOpenChange,
  disabled,
  shouldShowAdditional,
  onDebugMessage,
  onDownload,
  onEdit,
  onFavoriteSticker,
  onUnfavoriteSticker,
  onReplyToMessage,
  onReplyPrivately,
  onReact,
  onEndPoll,
  onMoreInfo,
  onCopy,
  onSelect,
  onRetryMessageSend,
  onRetryDeleteForEveryone,
  onForward,
  onDeleteMessage,
  onPinMessage,
  onUnpinMessage,
  modMessageId,
  children,
}: MessageContextMenuProps): JSX.Element {
  const shouldReturnFocusToTrigger = useRef(true);

  return (
    <AxoMenuBuilder.Root renderer={renderer} onOpenChange={onOpenChange}>
      <AxoMenuBuilder.Trigger disabled={disabled}>
        {children}
      </AxoMenuBuilder.Trigger>
      <AxoMenuBuilder.Content
        onCloseAutoFocus={e => {
          if (!shouldReturnFocusToTrigger.current) {
            e.preventDefault();
          }
        }}
      >
        {/* MOD HOOK: menü sırası ve gizleme (bkz. ts/mods/appearance/layout/) */}
        {messageActions({
          download: shouldShowAdditional && onDownload && (
            <AxoMenuBuilder.Item symbol="download" onSelect={onDownload}>
              {i18n('icu:MessageContextMenu__download')}
            </AxoMenuBuilder.Item>
          ),
          reply: shouldShowAdditional && onReplyToMessage && (
            <AxoMenuBuilder.Item
              symbol="reply"
              onSelect={() => {
                // onReplyToMessage will focus the quill input
                shouldReturnFocusToTrigger.current = false;
                onReplyToMessage();
              }}
            >
              {i18n('icu:MessageContextMenu__reply')}
            </AxoMenuBuilder.Item>
          ),
          sticker: shouldShowAdditional && (
            <>
              {onFavoriteSticker && (
                <AxoMenuBuilder.Item symbol="star" onSelect={onFavoriteSticker}>
                  {i18n('icu:messageContextMenu__sticker--addFavorite')}
                </AxoMenuBuilder.Item>
              )}
              {onUnfavoriteSticker && (
                <AxoMenuBuilder.Item
                  symbol="star-slash"
                  onSelect={onUnfavoriteSticker}
                >
                  {i18n('icu:messageContextMenu__sticker--removeFavorite')}
                </AxoMenuBuilder.Item>
              )}
            </>
          ),
          react: shouldShowAdditional && onReact && (
            <AxoMenuBuilder.Item symbol="heart-plus" onSelect={onReact}>
              {i18n('icu:MessageContextMenu__react')}
            </AxoMenuBuilder.Item>
          ),
          replyPrivately: onReplyPrivately && (
            <AxoMenuBuilder.Item
              symbol="person"
              onSelect={() => {
                shouldReturnFocusToTrigger.current = false;
                onReplyPrivately();
              }}
            >
              {i18n('icu:MessageContextMenu__reply-directly')}
            </AxoMenuBuilder.Item>
          ),
          endPoll: onEndPoll && (
            <AxoMenuBuilder.Item symbol="stop-circle" onSelect={onEndPoll}>
              {i18n('icu:Poll__end-poll')}
            </AxoMenuBuilder.Item>
          ),
          forward: onForward && (
            <AxoMenuBuilder.Item
              symbol="forward"
              onSelect={() => {
                // forward modal takes focus
                shouldReturnFocusToTrigger.current = false;
                onForward();
              }}
            >
              {i18n('icu:MessageContextMenu__forward')}
            </AxoMenuBuilder.Item>
          ),
          edit: onEdit && (
            <AxoMenuBuilder.Item
              symbol="pencil"
              onSelect={() => {
                // onEdit will focus the quill input
                shouldReturnFocusToTrigger.current = false;
                onEdit();
              }}
            >
              {i18n('icu:edit')}
            </AxoMenuBuilder.Item>
          ),
          select: onSelect && (
            <AxoMenuBuilder.Item symbol="check-circle" onSelect={onSelect}>
              {i18n('icu:MessageContextMenu__select')}
            </AxoMenuBuilder.Item>
          ),
          copy: onCopy && (
            <AxoMenuBuilder.Item symbol="copy" onSelect={onCopy}>
              {i18n('icu:copy')}
            </AxoMenuBuilder.Item>
          ),
          // MOD HOOK: "Sesli oku" (bkz. ts/mods/media/)
          speak: <ModSpeakMenuItem />,
          pin: (
            <>
              {onPinMessage && (
                <AxoMenuBuilder.Item symbol="pin" onSelect={onPinMessage}>
                  {i18n('icu:MessageContextMenu__PinMessage')}
                </AxoMenuBuilder.Item>
              )}
              {onUnpinMessage && (
                <AxoMenuBuilder.Item
                  symbol="pin-slash"
                  onSelect={onUnpinMessage}
                >
                  {i18n('icu:MessageContextMenu__UnpinMessage')}
                </AxoMenuBuilder.Item>
              )}
            </>
          ),
          // MOD HOOK: mesaj yıldızlama (bkz. ts/mods/organize/)
          star: modMessageId && (
            <StarMessageMenuItem messageId={modMessageId} />
          ),
          info: onMoreInfo && (
            <AxoMenuBuilder.Item symbol="info-circle" onSelect={onMoreInfo}>
              {i18n('icu:MessageContextMenu__info')}
            </AxoMenuBuilder.Item>
          ),
          delete: onDeleteMessage && (
            <AxoMenuBuilder.Item symbol="trash" onSelect={onDeleteMessage}>
              {i18n('icu:MessageContextMenu__deleteMessage')}
            </AxoMenuBuilder.Item>
          ),
          retry: (
            <>
              {onRetryMessageSend && (
                <AxoMenuBuilder.Item
                  symbol="send"
                  onSelect={onRetryMessageSend}
                >
                  {i18n('icu:retrySend')}
                </AxoMenuBuilder.Item>
              )}
              {onRetryDeleteForEveryone && (
                <AxoMenuBuilder.Item
                  symbol="trash"
                  onSelect={onRetryDeleteForEveryone}
                >
                  {i18n('icu:retryDeleteForEveryone')}
                </AxoMenuBuilder.Item>
              )}
            </>
          ),
        })}
        {isInternalFeaturesEnabled() && onDebugMessage && (
          <>
            <AxoMenuBuilder.Separator />
            <AxoMenuBuilder.Group>
              <AxoMenuBuilder.Label>Internal</AxoMenuBuilder.Label>
              <AxoMenuBuilder.Item symbol="copy" onSelect={onDebugMessage}>
                Copy & debug message
              </AxoMenuBuilder.Item>
            </AxoMenuBuilder.Group>
          </>
        )}
      </AxoMenuBuilder.Content>
    </AxoMenuBuilder.Root>
  );
}
