// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- mod kodu Signal'e ait değil

// Yan panel "Sohbet listesi" bölümü: 7, 8, 13/42, 44, 37 ayarları.
import { useId, useState } from 'react';
import type { FormEvent, JSX } from 'react';
import { useSelector } from 'react-redux';

import { AxoSwitch } from '../../axo/AxoSwitch.dom.tsx';
import { getConversationSelector } from '../../state/selectors/conversations.dom.ts';
import { getSelectedConversationId } from '../../state/selectors/nav.std.ts';
import { registerModSection, useModSetting } from '../registry.dom.ts';
import {
  DEFAULT_TAG_COLOR,
  MAX_TAGS,
  MAX_TAG_NAME,
  SETTING,
  TAG_COLORS,
  makeTagId,
  parseTagMap,
  parseTags,
  removeTagEverywhere,
  toggleTag,
} from './model.std.ts';

function Toggle({
  setting,
  label,
  hint,
}: {
  setting: string;
  label: string;
  hint: string;
}): JSX.Element {
  const [value, setValue] = useModSetting<boolean>(setting, false);
  const id = useId();
  return (
    <div className="ModsChatlistSection__Row">
      <div className="ModsChatlistSection__RowText">
        <span id={id}>{label}</span>
        <span className="ModsDrawer__Hint">{hint}</span>
      </div>
      <AxoSwitch.Root
        labelledby={id}
        checked={value}
        onCheckedChange={setValue}
      />
    </div>
  );
}

function TagEditor(): JSX.Element {
  const [rawTags, setTags] = useModSetting<unknown>(SETTING.tags, []);
  const [rawMap, setMap] = useModSetting<unknown>(SETTING.tagMap, {});
  const [filter, setFilter] = useModSetting<unknown>(SETTING.tagFilter, null);
  const tags = parseTags(rawTags);
  const map = parseTagMap(rawMap, tags);
  const selectedId = useSelector(getSelectedConversationId);
  const getConversation = useSelector(getConversationSelector);
  const selected = selectedId ? getConversation(selectedId) : undefined;
  const [name, setName] = useState('');
  const [color, setColor] = useState(DEFAULT_TAG_COLOR);
  const [error, setError] = useState('');

  const add = async (event: FormEvent) => {
    event.preventDefault();
    const trimmed = name.trim();
    if (!trimmed || trimmed.length > MAX_TAG_NAME) {
      setError(`Etiket adı 1-${MAX_TAG_NAME} karakter olmalı.`);
      return;
    }
    if (tags.length >= MAX_TAGS) {
      setError(`En fazla ${MAX_TAGS} etiket.`);
      return;
    }
    await setTags([...tags, { id: makeTagId(tags), name: trimmed, color }]);
    setName('');
    setError('');
  };

  const remove = async (tagId: string) => {
    await setMap(removeTagEverywhere(map, tagId));
    await setTags(tags.filter(t => t.id !== tagId));
    if (filter === tagId) {
      await setFilter(null);
    }
  };

  return (
    <div className="ModsSection">
      <span className="ModsSection__Label">Etiketler</span>
      {tags.length === 0 && (
        <p className="ModsDrawer__Hint">Henüz etiket yok.</p>
      )}
      <ul className="ModsChatlistSection__Tags" aria-label="Etiketler">
        {tags.map(tag => (
          <li key={tag.id} className="ModsChatlistSection__Tag">
            <span
              className="ModsChatlistToolbar__Dot"
              style={{ backgroundColor: tag.color }}
              aria-hidden
            />
            <span className="ModsChatlistSection__TagName">{tag.name}</span>
            <button
              type="button"
              className="ModsDrawer__Button ModsDrawer__Button--secondary"
              aria-label={`${tag.name} etiketini sil`}
              onClick={() => remove(tag.id)}
            >
              Sil
            </button>
          </li>
        ))}
      </ul>
      <form className="ModsDrawer__AddFormRow" onSubmit={add}>
        <input
          className="ModsDrawer__Input"
          aria-label="Yeni etiket adı"
          placeholder="Yeni etiket"
          maxLength={MAX_TAG_NAME}
          value={name}
          onChange={e => setName(e.target.value)}
        />
        <select
          className="ModsDrawer__Input ModsChatlistSection__Color"
          aria-label="Etiket rengi"
          value={color}
          onChange={e => setColor(e.target.value)}
        >
          {TAG_COLORS.map(c => (
            <option key={c.hex} value={c.hex}>
              {c.name}
            </option>
          ))}
        </select>
        <button type="submit" className="ModsDrawer__Button">
          Ekle
        </button>
      </form>
      {error && <p className="ModsDrawer__Error">{error}</p>}

      <span className="ModsSection__Label">Seçili sohbetin etiketleri</span>
      {selected == null || tags.length === 0 ? (
        <p className="ModsDrawer__Hint">
          Etiket atamak için önce bir sohbet aç ve en az bir etiket ekle.
        </p>
      ) : (
        <fieldset className="ModsChatlistSection__Assign">
          <legend className="ModsDrawer__Hint">{selected.title}</legend>
          {tags.map(tag => (
            <label key={tag.id} className="ModsChatlistSection__Check">
              <input
                type="checkbox"
                checked={map[selected.id]?.includes(tag.id) ?? false}
                onChange={() => setMap(toggleTag(map, selected.id, tag.id))}
              />
              <span
                className="ModsChatlistToolbar__Dot"
                style={{ backgroundColor: tag.color }}
                aria-hidden
              />
              {tag.name}
            </label>
          ))}
        </fieldset>
      )}
    </div>
  );
}

function ChatlistSection(): JSX.Element {
  const [tagsEnabled] = useModSetting<boolean>(SETTING.tagsEnabled, false);
  const [manual] = useModSetting<boolean>(SETTING.manualOrder, false);
  const [order, setOrder] = useModSetting<unknown>(SETTING.order, []);
  return (
    <div className="ModsSection">
      <Toggle
        setting={SETTING.autohide}
        label="Otomatik gizlenen kenar çubuğu"
        hint="Fare uzaklaşınca sohbet listesi kenara çekilir, kenara gelince açılır."
      />
      <Toggle
        setting={SETTING.verticalFolders}
        label="Dikey klasör çubuğu"
        hint="Sohbet klasörlerini solda dikey sütun olarak göster."
      />
      <Toggle
        setting={SETTING.backButton}
        label="Son sohbete dön"
        hint="Listede geri düğmesi ve Alt+Sol kısayolu."
      />
      <Toggle
        setting={SETTING.manualOrder}
        label="Elle sıralama"
        hint="Listedeki oklarla seçili sohbeti taşı. Sabitlenmişler etkilenmez."
      />
      {manual && Array.isArray(order) && order.length > 0 && (
        <button
          type="button"
          className="ModsDrawer__Button ModsDrawer__Button--secondary"
          onClick={() => setOrder(null)}
        >
          Elle sırayı sıfırla
        </button>
      )}
      <Toggle
        setting={SETTING.tagsEnabled}
        label="Etiketler ve renkli şeritler"
        hint="Sohbetlere yerel etiket ata, listede renk şeridi ve filtre çubuğu göster."
      />
      {tagsEnabled && <TagEditor />}
    </div>
  );
}

registerModSection({
  id: 'chatlist',
  title: 'Sohbet listesi',
  icon: 'list-bullet',
  order: 300,
  render: () => <ChatlistSection />,
});
