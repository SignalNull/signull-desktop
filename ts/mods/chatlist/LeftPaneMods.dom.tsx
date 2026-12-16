// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- mod kodu Signal'e ait değil
// oxlint-disable signal-desktop/enforce-file-suffix -- IPC köprüsü (settings.sandbox.ts) bilinçli

// Signal'in sol paneline iki kancayla bağlanır (ts/state/smart/LeftPane.preload.tsx):
// - useChatlistModeProps: Inbox listesine etiket filtresi (42) ve elle sıra (44).
//   Signal listeyi _getLeftPaneLists'te conversationComparator ile sıralar;
//   biz sonucu bileşen seviyesinde yeniden düzenliyoruz ki memoize selector'a
//   dokunmadan mod ayarı değişince liste hemen güncellensin.
// - renderChatlistPreRows: klasör çubuğunun önüne araç çubuğu (geri, sırala,
//   etiket filtresi) ve dikey klasör sarmalayıcısı (8).
import { useMemo } from 'react';
import type { JSX, ReactNode } from 'react';
import { useSelector } from 'react-redux';

import { AxoIconButton } from '../../axo/AxoIconButton.dom.tsx';
import { LeftPaneMode } from '../../types/leftPane.std.ts';
import type { PropsType as LeftPanePropsType } from '../../components/LeftPane.dom.tsx';
import { getLeftPaneLists } from '../../state/selectors/conversations.dom.ts';
import { getSelectedConversationId } from '../../state/selectors/nav.std.ts';
import { useModSetting } from '../registry.dom.ts';
import { getModSetting, setModSetting } from '../settings.sandbox.ts';
import { goBack, useCanGoBack } from './history.dom.ts';
import {
  SETTING,
  applyManualOrder,
  filterByTag,
  moveInOrder,
  parseOrder,
  parseTagMap,
  parseTags,
} from './model.std.ts';
import type { ChatTag, TagMap } from './model.std.ts';

type ModeProps = LeftPanePropsType['modeSpecificProps'];

type Arrangement = Readonly<{
  tags: ReadonlyArray<ChatTag>;
  tagMap: TagMap;
  filter: string | null;
  order: ReadonlyArray<string> | null;
}>;

function toArrangement(raw: {
  tagsEnabled: boolean;
  tags: unknown;
  tagMap: unknown;
  filter: unknown;
  manual: boolean;
  order: unknown;
}): Arrangement {
  const tags = raw.tagsEnabled ? parseTags(raw.tags) : [];
  const filter =
    typeof raw.filter === 'string' && tags.some(t => t.id === raw.filter)
      ? raw.filter
      : null;
  return {
    tags,
    tagMap: parseTagMap(raw.tagMap, tags),
    filter,
    order: raw.manual ? parseOrder(raw.order) : null,
  };
}

function readArrangement(): Arrangement {
  return toArrangement({
    tagsEnabled: getModSetting<boolean>(SETTING.tagsEnabled, false),
    tags: getModSetting<unknown>(SETTING.tags, []),
    tagMap: getModSetting<unknown>(SETTING.tagMap, {}),
    filter: getModSetting<unknown>(SETTING.tagFilter, null),
    manual: getModSetting<boolean>(SETTING.manualOrder, false),
    order: getModSetting<unknown>(SETTING.order, []),
  });
}

function useArrangement(): Arrangement {
  const [tagsEnabled] = useModSetting<boolean>(SETTING.tagsEnabled, false);
  const [tags] = useModSetting<unknown>(SETTING.tags, []);
  const [tagMap] = useModSetting<unknown>(SETTING.tagMap, {});
  const [filter] = useModSetting<unknown>(SETTING.tagFilter, null);
  const [manual] = useModSetting<boolean>(SETTING.manualOrder, false);
  const [order] = useModSetting<unknown>(SETTING.order, []);
  return useMemo(
    () => toArrangement({ tagsEnabled, tags, tagMap, filter, manual, order }),
    [tagsEnabled, tags, tagMap, filter, manual, order]
  );
}

function arrange<T extends { id: string }>(
  list: ReadonlyArray<T>,
  a: Arrangement
): ReadonlyArray<T> {
  const filtered = filterByTag(list, a.tagMap, a.filter);
  return a.order ? applyManualOrder(filtered, a.order) : filtered;
}

export function useChatlistModeProps(props: ModeProps): ModeProps {
  const arrangement = useArrangement();
  return useMemo(() => {
    if (
      props.mode !== LeftPaneMode.Inbox ||
      (arrangement.filter == null && arrangement.order == null)
    ) {
      return props;
    }
    return {
      ...props,
      conversations: arrange(props.conversations, arrangement),
      pinnedConversations: filterByTag(
        props.pinnedConversations,
        arrangement.tagMap,
        arrangement.filter
      ),
    };
  }, [props, arrangement]);
}

async function moveSelected(direction: -1 | 1): Promise<void> {
  const state = window.reduxStore.getState();
  const selected = getSelectedConversationId(state);
  if (selected == null) {
    return;
  }
  const arrangement = readArrangement();
  const displayed = arrange(
    getLeftPaneLists(state).conversations,
    arrangement
  ).map(c => c.id);
  const next = moveInOrder(
    displayed,
    arrangement.order ?? [],
    selected,
    direction
  );
  if (next) {
    await setModSetting(SETTING.order, next);
  }
}

function Toolbar(): JSX.Element | null {
  const [backButton] = useModSetting<boolean>(SETTING.backButton, false);
  const [manual] = useModSetting<boolean>(SETTING.manualOrder, false);
  const arrangement = useArrangement();
  const canGoBack = useCanGoBack();
  const selected = useSelector(getSelectedConversationId);
  const pinned = useSelector(getLeftPaneLists).pinnedConversations.some(
    c => c.id === selected
  );
  const showTags = arrangement.tags.length > 0;

  if (!backButton && !manual && !showTags) {
    return null;
  }
  return (
    <div className="ModsChatlistToolbar">
      {backButton && (
        <AxoIconButton.Root
          label="Son sohbete dön (Alt+Sol)"
          variant="implied-secondary"
          size="sm"
          symbol="arrow-[start]"
          disabled={!canGoBack}
          onClick={() => goBack()}
        />
      )}
      {manual && (
        <>
          <AxoIconButton.Root
            label="Seçili sohbeti yukarı taşı"
            variant="implied-secondary"
            size="sm"
            symbol="arrow-up"
            disabled={selected == null || pinned}
            onClick={() => moveSelected(-1)}
          />
          <AxoIconButton.Root
            label="Seçili sohbeti aşağı taşı"
            variant="implied-secondary"
            size="sm"
            symbol="arrow-down"
            disabled={selected == null || pinned}
            onClick={() => moveSelected(1)}
          />
        </>
      )}
      {showTags && (
        <div
          className="ModsChatlistToolbar__Tags"
          role="toolbar"
          aria-label="Etikete göre filtrele"
        >
          <button
            type="button"
            className="ModsChatlistToolbar__Chip"
            aria-pressed={arrangement.filter == null}
            onClick={() => setModSetting(SETTING.tagFilter, null)}
          >
            Tümü
          </button>
          {arrangement.tags.map(tag => (
            <button
              key={tag.id}
              type="button"
              className="ModsChatlistToolbar__Chip"
              aria-pressed={arrangement.filter === tag.id}
              onClick={() =>
                setModSetting(
                  SETTING.tagFilter,
                  arrangement.filter === tag.id ? null : tag.id
                )
              }
            >
              <span
                className="ModsChatlistToolbar__Dot"
                style={{ backgroundColor: tag.color }}
                aria-hidden
              />
              {tag.name}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function PreRows({ folders }: { folders: ReactNode }): JSX.Element {
  const [vertical] = useModSetting<boolean>(SETTING.verticalFolders, false);
  return (
    <>
      <Toolbar />
      <div
        className={
          vertical
            ? 'ModsChatlistFolders ModsChatlistFolders--vertical'
            : 'ModsChatlistFolders'
        }
      >
        {folders}
      </div>
    </>
  );
}

export function renderChatlistPreRows(folders: ReactNode): JSX.Element {
  return <PreRows folders={folders} />;
}
