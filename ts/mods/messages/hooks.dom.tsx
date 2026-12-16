// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- mod kodu Signal'e ait değil

// Signal dosyalarındaki "MOD HOOK" satırlarının çağırdığı arayüz parçaları.
// Her şey React elemanı olarak basılır; innerHTML yok, mesaj metni değişmez.
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { JSX, ReactElement } from 'react';

import { AxoSymbol } from '../../axo/AxoSymbol.dom.tsx';
import { AddNewLines } from '../../components/conversation/AddNewLines.dom.tsx';
import { Emojify } from '../../components/conversation/Emojify.dom.tsx';
import { SUPPORTED_PROTOCOLS } from '../../components/conversation/Linkify.dom.tsx';
import type { FunJumboEmojiSize } from '../../components/fun/FunEmoji.dom.tsx';
import type { DisplayNode } from '../../types/BodyRange.std.ts';
import { highlightCodeNode } from './highlight.std.ts';
import type { TokenType } from './highlight.std.ts';
import { getMessagesPrefs, subscribeMessagesPrefs } from './prefs.std.ts';
import { countText, findContacts, reactionTitle } from './text.std.ts';

function useMessagesPrefs() {
  return useSyncExternalStore(subscribeMessagesPrefs, getMessagesPrefs);
}

const COPY_LABEL = {
  phone: 'Telefon numarasını kopyala',
  email: 'E-posta adresini kopyala',
} as const;

function ContactChip({
  kind,
  text,
}: Readonly<{ kind: 'phone' | 'email'; text: string }>): JSX.Element {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) {
      return;
    }
    const timer = setTimeout(() => setCopied(false), 1500);
    return () => clearTimeout(timer);
  }, [copied]);

  const label = copied ? 'Kopyalandı' : COPY_LABEL[kind];
  return (
    <span className="ModsContact" data-mods-contact={kind}>
      {text}
      <button
        type="button"
        className="ModsContact__Copy"
        aria-label={label}
        title={label}
        onClick={async event => {
          // Balonun kendi tıklama davranışı (seçim, açma) tetiklenmesin.
          event.preventDefault();
          event.stopPropagation();
          try {
            await navigator.clipboard.writeText(text);
            setCopied(true);
          } catch {
            // Pano izni yoksa sessizce vazgeç; metin zaten seçilebilir.
          }
        }}
        onKeyDown={event => {
          if (event.key === 'Enter' || event.key === ' ') {
            event.stopPropagation();
          }
        }}
      >
        <AxoSymbol.Icon
          size={14}
          symbol={copied ? 'check' : 'copy'}
          label={null}
        />
      </button>
    </span>
  );
}

const TOKEN_CLASS: Readonly<Record<TokenType, string>> = {
  plain: 'ModsCode__plain',
  keyword: 'ModsCode__keyword',
  literal: 'ModsCode__literal',
  string: 'ModsCode__string',
  number: 'ModsCode__number',
  comment: 'ModsCode__comment',
  variable: 'ModsCode__variable',
  fence: 'ModsCode__fence',
};

function CodeTokens({ text }: Readonly<{ text: string }>): JSX.Element {
  return (
    <>
      {highlightCodeNode(text).map((token, index) => (
        <span
          // oxlint-disable-next-line react/no-array-index-key -- sabit dizi
          key={index}
          className={TOKEN_CLASS[token.type]}
        >
          <AddNewLines text={token.text} />
        </span>
      ))}
    </>
  );
}

/**
 * MOD HOOK (MessageTextRenderer.renderNode): 34 ve 33. Mod bu düğümü
 * işlemiyorsa undefined döner ve Signal kendi çıktısını basar.
 */
export function modRenderNodeText({
  node,
  renderLocation,
  disableLinks,
  isInvisible,
  jumboEmojiSize,
}: Readonly<{
  node: DisplayNode;
  renderLocation: string;
  disableLinks: boolean;
  isInvisible: boolean;
  jumboEmojiSize: FunJumboEmojiSize | null;
}>): ReactElement | undefined {
  if (
    isInvisible ||
    node.mentions.length > 0 ||
    renderLocation !== 'Timeline'
  ) {
    return undefined;
  }
  const prefs = getMessagesPrefs();
  if (node.isMonospace) {
    return prefs.syntax ? <CodeTokens text={node.text} /> : undefined;
  }
  if (
    !prefs.contacts ||
    disableLinks ||
    (node.url && SUPPORTED_PROTOCOLS.test(node.url))
  ) {
    return undefined;
  }
  const parts = findContacts(node.text);
  if (parts.every(part => part.kind === 'text')) {
    return undefined;
  }
  return (
    <>
      {parts.map((part, index) =>
        part.kind === 'text' ? (
          <Emojify
            // oxlint-disable-next-line react/no-array-index-key -- sabit dizi
            key={index}
            isInvisible={false}
            fontSizeOverride={jumboEmojiSize}
            text={part.text}
            renderNonEmoji={({ text, key }) => (
              <AddNewLines key={key} text={text} />
            )}
          />
        ) : (
          // oxlint-disable-next-line react/no-array-index-key -- sabit dizi
          <ContactChip key={index} kind={part.kind} text={part.text} />
        )
      )}
    </>
  );
}

/** MOD HOOK (Message.dom.tsx tepki düğmesi): 38, hover'da tepki verenler. */
export function modReactionTitle(
  people: ReadonlyArray<Readonly<{ from: { isMe?: boolean; title: string } }>>
): string | undefined {
  if (!getMessagesPrefs().reactionNames || people.length === 0) {
    return undefined;
  }
  return reactionTitle(people.map(p => p.from));
}

/**
 * MOD HOOK (CompositionArea): 61 sayaç ve 62 Caps Lock uyarısı. Quill
 * editörünü DOM'dan izler; editörün içeriğine asla yazmaz.
 */
export function ModsComposerStatus(): JSX.Element | null {
  const prefs = useMessagesPrefs();
  const enabled = prefs.counter || prefs.capsWarning;
  const ref = useRef<HTMLDivElement>(null);
  const [counts, setCounts] = useState({ chars: 0, words: 0 });
  const [capsOn, setCapsOn] = useState(false);

  useEffect(() => {
    // Quill editörü sohbet değişince yeniden kurulabilir; bu yüzden tüm
    // composer izlenir ve editör her seferinde yeniden bulunur.
    const area = ref.current?.closest<HTMLElement>('.CompositionArea');
    if (!enabled || !area) {
      return;
    }
    const update = () => {
      const editor = area.querySelector<HTMLElement>('.ql-editor');
      // Quill boş editörde "\n" tutar; innerText satır sonlarını korur.
      const next = countText(editor?.innerText.replace(/\n$/, '') ?? '');
      // Aynı değerde yeni nesne verme: kendi DOM'umuz değişip döngü kurmasın.
      setCounts(prev =>
        prev.chars === next.chars && prev.words === next.words ? prev : next
      );
    };
    const observer = new MutationObserver(update);
    observer.observe(area, {
      childList: true,
      subtree: true,
      characterData: true,
    });
    const inEditor = (event: Event) =>
      event.target instanceof Element && event.target.closest('.ql-editor');
    const onKey = (event: KeyboardEvent) => {
      if (inEditor(event)) {
        setCapsOn(event.getModifierState('CapsLock'));
      }
    };
    const onBlur = (event: FocusEvent) => {
      if (inEditor(event)) {
        setCapsOn(false);
      }
    };
    area.addEventListener('keydown', onKey, true);
    area.addEventListener('keyup', onKey, true);
    area.addEventListener('focusout', onBlur, true);
    update();
    return () => {
      observer.disconnect();
      area.removeEventListener('keydown', onKey, true);
      area.removeEventListener('keyup', onKey, true);
      area.removeEventListener('focusout', onBlur, true);
    };
  }, [enabled]);

  if (!enabled) {
    return null;
  }
  const showCount = prefs.counter && counts.chars > 0;
  const showCaps = prefs.capsWarning && capsOn;
  return (
    <div ref={ref} className="ModsComposerStatus">
      {showCaps && (
        <span className="ModsComposerStatus__Caps" role="status">
          Caps Lock açık
        </span>
      )}
      {showCount && (
        <span className="ModsComposerStatus__Count" aria-live="polite">
          {`${counts.chars} karakter · ${counts.words} kelime`}
        </span>
      )}
    </div>
  );
}
