// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- mod kodu Signal'e ait değil
// oxlint-disable signal-desktop/enforce-file-suffix -- IPC köprüsü (settings.sandbox.ts) bilinçli

// Yan panel "Medya" bölümü. Her özellik varsayılan kapalı (Signal davranışı).
import { useEffect, useMemo, useState } from 'react';
import type { JSX, ReactNode } from 'react';

import { AxoSwitch } from '../../axo/AxoSwitch.dom.tsx';
import { registerModSection, useModSetting } from '../registry.dom.ts';
import { invokeMod } from '../settings.sandbox.ts';
import {
  planConversationBulkSave,
  saveAttachmentsToFolder,
} from './bulkSave.preload.ts';
import { attachToComposer, getSelectedConversationId } from './composer.dom.ts';
import type { GifEntry } from './gifs.main.ts';
import {
  IMAGE_TARGET_KB_MAX,
  IMAGE_TARGET_KB_MIN,
  NOISE_MODES,
  SETTINGS,
  parseImageTargetKb,
} from './media.std.ts';
import type { NoiseMode } from './media.std.ts';
import { takeScreenshot } from './screenshot.dom.ts';

const NOISE_LABELS: Record<NoiseMode, string> = {
  default: 'Signal varsayılanı',
  on: 'Açık (gürültü, yankı, otomatik kazanç)',
  off: 'Kapalı (ham mikrofon sesi)',
};

function errorText(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  // ipcRenderer.invoke hataları "Error invoking remote method ..." ile sarılır.
  return message.replace(/^Error invoking remote method '[^']+': Error: /, '');
}

function Toggle({
  setting,
  label,
  children,
}: Readonly<{
  setting: string;
  label: string;
  children?: ReactNode;
}>): JSX.Element {
  const [value, setValue] = useModSetting(setting, false);
  const id = `ModsMedia__${setting}`;
  return (
    <div className="ModsMedia__Item">
      <div className="ModsMedia__Row">
        <span id={id} className="ModsMedia__Label">
          {label}
        </span>
        <AxoSwitch.Root
          labelledby={id}
          checked={value}
          onCheckedChange={next => setValue(next)}
        />
      </div>
      {value && children}
    </div>
  );
}

function ImageTarget(): JSX.Element {
  const [kb, setKb] = useModSetting<number | null>(
    SETTINGS.imageTargetKb,
    null
  );
  const enabled = parseImageTargetKb(kb) != null;
  const [draft, setDraft] = useState(String(kb ?? 300));
  const id = 'ModsMedia__image-target';
  return (
    <div className="ModsMedia__Item">
      <div className="ModsMedia__Row">
        <span id={id} className="ModsMedia__Label">
          Görselleri hedef boyuta sıkıştır
        </span>
        <AxoSwitch.Root
          labelledby={id}
          checked={enabled}
          onCheckedChange={next =>
            setKb(next ? (parseImageTargetKb(Number(draft)) ?? 300) : null)
          }
        />
      </div>
      {enabled && (
        <label className="ModsMedia__Row">
          <span>Hedef (KB)</span>
          <input
            className="ModsDrawer__Input ModsMedia__Number"
            type="number"
            min={IMAGE_TARGET_KB_MIN}
            max={IMAGE_TARGET_KB_MAX}
            value={draft}
            onChange={e => {
              setDraft(e.target.value);
              const parsed = parseImageTargetKb(Number(e.target.value));
              if (parsed != null) {
                void setKb(parsed);
              }
            }}
          />
        </label>
      )}
    </div>
  );
}

function BulkSave(): JSX.Element {
  const [status, setStatus] = useState<string>();
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  return (
    <div className="ModsSection">
      <button
        type="button"
        className="ModsDrawer__Button"
        disabled={busy}
        onClick={async () => {
          setError(undefined);
          setStatus(undefined);
          const conversationId = getSelectedConversationId();
          if (!conversationId) {
            setError('Önce bir sohbet aç');
            return;
          }
          setBusy(true);
          try {
            setStatus(await runBulkSave(conversationId));
          } catch (e) {
            setError(errorText(e));
          }
          setBusy(false);
        }}
      >
        Bu sohbetin tüm medyasını kaydet
      </button>
      {status && (
        <p className="ModsDrawer__Hint" role="status">
          {status}
        </p>
      )}
      {error && <p className="ModsDrawer__Error">{error}</p>}
    </div>
  );
}

async function runBulkSave(conversationId: string): Promise<string> {
  const plan = await planConversationBulkSave(conversationId);
  const skipped = [
    plan.notDownloaded > 0 && `${plan.notDownloaded} indirilmemiş ek atlandı`,
    plan.dangerous > 0 && `${plan.dangerous} tehlikeli türde dosya atlandı`,
  ].filter(Boolean);
  if (plan.attachments.length === 0) {
    return ['Kaydedilecek medya yok', ...skipped].join(', ');
  }
  const result = await saveAttachmentsToFolder(plan.attachments);
  if (!result) {
    return 'İptal edildi';
  }
  return [
    `${result.saved} dosya kaydedildi: ${result.dir}`,
    result.failed > 0 && `${result.failed} dosya yazılamadı`,
    ...skipped,
  ]
    .filter(Boolean)
    .join(', ');
}

function Screenshot(): JSX.Element {
  const [error, setError] = useState<string>();
  return (
    <div className="ModsSection">
      <button
        type="button"
        className="ModsDrawer__Button"
        onClick={async () => {
          setError(undefined);
          try {
            await takeScreenshot();
          } catch (e) {
            setError(errorText(e));
          }
        }}
      >
        Ekran görüntüsü al
      </button>
      <p className="ModsDrawer__Hint">
        Kısayol: Ctrl+Alt+S. Seçilen bölge açık sohbete ek olarak eklenir.
      </p>
      {error && <p className="ModsDrawer__Error">{error}</p>}
    </div>
  );
}

function GifThumb({ gif }: Readonly<{ gif: GifEntry }>): JSX.Element {
  const url = useMemo(
    () => URL.createObjectURL(new Blob([gif.bytes], { type: 'image/gif' })),
    [gif]
  );
  useEffect(() => () => URL.revokeObjectURL(url), [url]);
  return <img className="ModsMedia__GifImage" src={url} alt="" />;
}

function listGifs(): Promise<ReadonlyArray<GifEntry>> {
  return invokeMod<ReadonlyArray<GifEntry>>('mods:media:gif-list');
}

function GifLibrary(): JSX.Element {
  const [gifs, setGifs] = useState<ReadonlyArray<GifEntry>>([]);
  const [error, setError] = useState<string>();

  const refresh = async () => {
    setGifs(await listGifs());
  };

  useEffect(() => {
    let alive = true;
    const load = async () => {
      try {
        const next = await listGifs();
        if (alive) {
          setGifs(next);
        }
      } catch (e) {
        if (alive) {
          setError(errorText(e));
        }
      }
    };
    void load();
    return () => {
      alive = false;
    };
  }, []);

  const run = async (fn: () => Promise<void> | void) => {
    setError(undefined);
    try {
      await fn();
    } catch (e) {
      setError(errorText(e));
    }
  };

  return (
    <div className="ModsSection">
      <label className="ModsDrawer__Button ModsDrawer__Button--secondary ModsMedia__FileButton">
        GIF ekle
        <input
          className="ModsDrawer__SrOnly"
          type="file"
          accept="image/gif"
          multiple
          onChange={async e => {
            const input = e.currentTarget;
            const files = Array.from(input.files ?? []);
            input.value = '';
            await run(async () => {
              const all = await Promise.all(
                files.map(
                  async file => new Uint8Array(await file.arrayBuffer())
                )
              );
              for (const bytes of all) {
                // Sırayla: kitaplık sınırı main'de her eklemede kontrol edilir.
                // oxlint-disable-next-line no-await-in-loop
                await invokeMod('mods:media:gif-add', bytes);
              }
              await refresh();
            });
          }}
        />
      </label>
      {gifs.length === 0 ? (
        <p className="ModsDrawer__Hint">Kitaplık boş.</p>
      ) : (
        <ul className="ModsMedia__GifGrid" aria-label="GIF kitaplığı">
          {gifs.map((gif, index) => (
            <li key={gif.id} className="ModsMedia__GifCell">
              <button
                type="button"
                className="ModsMedia__GifSend"
                aria-label={`GIF ${index + 1} sohbete ekle`}
                onClick={() =>
                  run(() =>
                    attachToComposer(
                      new File([gif.bytes], 'gif.gif', {
                        type: 'image/gif',
                      })
                    )
                  )
                }
              >
                <GifThumb gif={gif} />
              </button>
              <button
                type="button"
                className="ModsMedia__GifRemove"
                aria-label={`GIF ${index + 1} sil`}
                onClick={async () => {
                  await run(async () => {
                    await invokeMod('mods:media:gif-remove', gif.id);
                    await refresh();
                  });
                }}
              >
                ×
              </button>
            </li>
          ))}
        </ul>
      )}
      {error && <p className="ModsDrawer__Error">{error}</p>}
    </div>
  );
}

function MediaSection(): JSX.Element {
  const [noise, setNoise] = useModSetting<NoiseMode>(SETTINGS.noise, 'default');
  return (
    <div className="ModsSection">
      <Toggle
        setting={SETTINGS.playbackRates}
        label="Sesli mesaj hızı 0.5x – 3x"
      />
      <label className="ModsSection__Label" htmlFor="ModsMedia__noise">
        Ses kaydında gürültü azaltma
      </label>
      <select
        id="ModsMedia__noise"
        className="ModsDrawer__Input"
        value={noise}
        onChange={e => setNoise(e.target.value as NoiseMode)}
      >
        {NOISE_MODES.map(mode => (
          <option key={mode} value={mode}>
            {NOISE_LABELS[mode]}
          </option>
        ))}
      </select>
      <ImageTarget />
      <Toggle setting={SETTINGS.bulkSave} label="Toplu medya indirme">
        <BulkSave />
      </Toggle>
      <Toggle setting={SETTINGS.screenshot} label="Ekran görüntüsü aracı">
        <Screenshot />
      </Toggle>
      <Toggle setting={SETTINGS.gifLibrary} label="Yerel GIF kitaplığı">
        <GifLibrary />
      </Toggle>
      <Toggle setting={SETTINGS.tts} label="Mesajı sesli oku (menüde)" />
      <Toggle
        setting={SETTINGS.lightboxZoom}
        label="Resim görüntüleyicide gelişmiş yakınlaştırma"
      >
        <p className="ModsDrawer__Hint">
          Tekerlek: imlece doğru yakınlaştır. Sürükle: kaydır. Çift tık: sığdır
          / %100.
        </p>
      </Toggle>
      <Toggle setting={SETTINGS.slideshow} label="Galeri slayt gösterisi">
        <p className="ModsDrawer__Hint">
          Görüntüleyicinin altındaki araç çubuğundan oynat/durdur ve aralığı
          seç.
        </p>
      </Toggle>
      <Toggle
        setting={SETTINGS.frameStep}
        label="Videoyu kare kare ilerlet (, ve .)"
      >
        <p className="ModsDrawer__Hint">
          Video duraklatılmışken , bir kare geri, . bir kare ileri.
        </p>
      </Toggle>
      <Toggle setting={SETTINGS.videoRate} label="Video oynatma hızı">
        <p className="ModsDrawer__Hint">
          Görüntüleyicideki araç çubuğundan 0.5x – 2x seç; seçim hatırlanır.
        </p>
      </Toggle>
      <Toggle
        setting={SETTINGS.exifInfo}
        label="Fotoğraftaki konum verisi hakkında bilgi"
      >
        <p className="ModsDrawer__Hint">
          Signal fotoğrafları göndermeden önce yeniden kodlar ve EXIF (konum
          dahil) bilgisini siler. Konum verisi olan bir fotoğraf eklediğinde bu
          bilgi gösterilir; Signal&apos;in olduğu gibi gönderdiği dosya
          türlerinde uyarı verilir.
        </p>
      </Toggle>
      <p className="ModsDrawer__Hint">
        Kayıt sırasında canlı dalga ve galeride tür sekmeleri Signal&apos;de
        zaten var.
      </p>
    </div>
  );
}

registerModSection({
  id: 'media',
  title: 'Medya',
  icon: 'photo',
  order: 600,
  render: () => <MediaSection />,
});
