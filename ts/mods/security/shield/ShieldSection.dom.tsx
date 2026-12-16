// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- mod kodu Signal’e ait değil
// oxlint-disable signal-desktop/enforce-file-suffix -- IPC köprüsü (settings.sandbox.ts) bilinçli

// Yan panel bölümü: "Gizlilik kalkanı" (order 710).
import { useId, useState } from 'react';
import type { JSX, ReactNode } from 'react';
import { useSelector } from 'react-redux';

import { AxoSwitch } from '../../../axo/AxoSwitch.dom.tsx';
import { getSelectedConversationId } from '../../../state/selectors/nav.std.ts';
import { registerModSection, useModSetting } from '../../registry.dom.ts';
import { getModSetting, invokeMod } from '../../settings.sandbox.ts';
import { errorText } from '../LockPanel.dom.tsx';
import { AUTOLOCK_KEY, formatBytes } from '../types.std.ts';
import type { LockState } from '../types.std.ts';
import {
  SHIELD_KEY,
  computeSecurityScore,
  parseChatList,
  toggleChat,
} from './shield.std.ts';
import type {
  CertificateInfo,
  DataReport,
  NetworkReport,
  ScoreItem,
} from './shield.std.ts';
import { isIncognito, setIncognito } from './watchers.dom.ts';

function Toggle({
  settingKey,
  label,
  children,
}: Readonly<{
  settingKey: string;
  label: string;
  children: ReactNode;
}>): JSX.Element {
  const id = useId();
  const [value, setValue] = useModSetting<boolean>(settingKey, false);
  return (
    <div className="ModsShield__Item">
      <div className="ModsSecurity__SwitchRow">
        <span id={id}>{label}</span>
        <AxoSwitch.Root
          labelledby={id}
          checked={value}
          onCheckedChange={on => {
            void setValue(on);
          }}
        />
      </div>
      <p className="ModsDrawer__Hint">{children}</p>
    </div>
  );
}

function ChatToggle({
  settingKey,
  chatId,
  label,
  children,
}: Readonly<{
  settingKey: string;
  chatId: string | undefined;
  label: string;
  children: ReactNode;
}>): JSX.Element {
  const id = useId();
  const [raw, setRaw] = useModSetting<unknown>(settingKey, []);
  const list = parseChatList(raw);
  return (
    <div className="ModsShield__Item">
      <div className="ModsSecurity__SwitchRow">
        <span id={id}>
          {label} ({list.length} sohbet)
        </span>
        <AxoSwitch.Root
          labelledby={id}
          disabled={chatId == null}
          checked={chatId != null && list.includes(chatId)}
          onCheckedChange={on => {
            if (chatId != null) {
              void setRaw(toggleChat(list, chatId, on));
            }
          }}
        />
      </div>
      <p className="ModsDrawer__Hint">{children}</p>
    </div>
  );
}

function Rows({
  rows,
}: Readonly<{ rows: ReadonlyArray<readonly [string, string]> }>): JSX.Element {
  return (
    <dl className="ModsSecurity__Table">
      {rows.map(([term, value]) => (
        <div className="ModsSecurity__TableRow" key={term}>
          <dt>{term}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** Butona basınca main'den rapor çeker; hata metni gösterir. */
function useReport<T>(): [
  T | undefined,
  string,
  (load: () => Promise<T>) => Promise<void>,
] {
  const [value, setValue] = useState<T>();
  const [error, setError] = useState('');
  const run = async (load: () => Promise<T>) => {
    setError('');
    try {
      setValue(await load());
    } catch (err) {
      setError(errorText(err));
    }
  };
  return [value, error, run];
}

function captureText(
  capture: Readonly<{ supported: boolean; contentProtected: boolean }>
): string {
  if (!capture.supported) {
    return 'Bu işletim sisteminde ekran güvenliği desteklenmiyor.';
  }
  return capture.contentProtected
    ? 'Ekran güvenliği açık: pencere ekran görüntüsü ve kayıtlarda siyah görünür.'
    : 'Ekran güvenliği kapalı: pencere kaydedilebilir. Kalıcı olarak Signal Ayarlar > Gizlilik > Ekran güvenliği.';
}

function scoreMark(ok: boolean | null): string {
  if (ok == null) {
    return '?';
  }
  return ok ? 'İyi' : 'Eksik';
}

function ScreenPanel(): JSX.Element {
  const [capture, error, load] = useReport<{
    supported: boolean;
    contentProtected: boolean;
  }>();
  return (
    <section className="ModsSection">
      <h3 className="ModsSecurity__Heading">Ekran</h3>
      <Toggle
        settingKey={SHIELD_KEY.blurBackground}
        label="Arka planda bulanıklaştır"
      >
        Signal penceresi odağı kaybedince (başka pencereye geçince) içerik
        bulanıklaşır. Kilit değildir; pencereye tıklamak yeter.
      </Toggle>
      <Toggle
        settingKey={SHIELD_KEY.hidePreview}
        label="Alt+Tab ve görev çubuğu önizlemesini gizle"
      >
        Odak dışındayken içerik tamamen örtülür; Windows önizlemeleri pencerenin
        o anki görüntüsünü gösterdiği için içerik görünmez. Signal öndeyken
        Alt+Tab’a basıldığında ilk karede içerik kısa süre görünebilir.
      </Toggle>
      <Toggle
        settingKey={SHIELD_KEY.blurScreenShare}
        label="Ekran paylaşırken sohbetleri bulanıklaştır"
      >
        Signal aramasında ekran paylaşımı sürerken sohbet listesi ve açık sohbet
        bulanık olur; arama ekranı etkilenmez. Diğer uygulamaların paylaşımını
        algılamaz.
      </Toggle>
      <Toggle
        settingKey={SHIELD_KEY.captureWarning}
        label="Ekran yakalama uyarısı"
      >
        Windows ve macOS, başka bir uygulamanın Signal penceresini kaydettiğini
        bildiren bir arayüz sunmaz; bu yüzden harici kayıt algılanamaz. Uyarı
        yalnızca Signal’in kendi ekran paylaşımında ve “Ekran güvenliği”
        kapalıyken görünür. Kayda karşı gerçek koruma Ekran güvenliğidir
        (pencere kayıtta siyah görünür).
      </Toggle>
      <div className="ModsShield__Actions">
        <button
          type="button"
          className="ModsDrawer__Button ModsDrawer__Button--secondary"
          onClick={() => {
            void load(() => invokeMod('mods:security:shield-capture'));
          }}
        >
          Ekran güvenliğini denetle
        </button>
        {capture?.supported && !capture.contentProtected && (
          <button
            type="button"
            className="ModsDrawer__Button"
            onClick={() => {
              void load(async () => ({
                supported: true,
                contentProtected: await invokeMod<boolean>(
                  'mods:security:shield-protect'
                ),
              }));
            }}
          >
            Bu oturumda ekran güvenliğini aç
          </button>
        )}
      </div>
      {capture && <p className="ModsDrawer__Hint">{captureText(capture)}</p>}
      {error && <p className="ModsDrawer__Error">{error}</p>}
      <Toggle
        settingKey={SHIELD_KEY.plainTitle}
        label="Pencere başlığını sade tut"
      >
        Signal başlığa sohbet adı yazmaz (kodda doğrulandı); sadece okunmamış
        sayısını ekler. Bu ayar başlığı her zaman “Signal” yapar.
      </Toggle>
      <Toggle
        settingKey={SHIELD_KEY.badgeDot}
        label="Rozette sayı yerine nokta"
      >
        Başlıktaki sayı yerine nokta. Windows’ta görev çubuğu düğmesine kırmızı
        nokta eklenir (Signal orada sayı göstermez), macOS’ta Dock rozeti nokta
        olur. Bildirim alanı (tepsi) simgesindeki sayı değişmez; Linux rozeti
        etkilenmez.
      </Toggle>
    </section>
  );
}

function NotificationPanel({
  chatId,
}: Readonly<{ chatId: string | undefined }>): JSX.Element {
  return (
    <section className="ModsSection">
      <h3 className="ModsSecurity__Heading">Bildirim</h3>
      <p className="ModsDrawer__Hint">
        Sohbet ayarları açık olan sohbet için geçerlidir
        {chatId == null ? '; önce bir sohbet aç.' : '.'}
      </p>
      <ChatToggle
        settingKey={SHIELD_KEY.genericChats}
        chatId={chatId}
        label="Bildirimde sadece “Yeni mesaj” yaz"
      >
        Mesaj metni gösterilmez; başlıkta gönderen yine görünür (Signal’in genel
        bildirim içeriği ayarına göre).
      </ChatToggle>
      <ChatToggle
        settingKey={SHIELD_KEY.unlockedOnlyChats}
        chatId={chatId}
        label="İçerik sadece kilit açıkken"
      >
        Uygulama kilitliyken bu sohbetin bildirimi “Signal: Yeni mesaj” olur
        (gönderen ve resim de gizlenir). Kilit kapalıysa etkisizdir.
      </ChatToggle>
      <ChatToggle
        settingKey={SHIELD_KEY.silentChats}
        chatId={chatId}
        label="Bildirimleri tamamen kapat"
      >
        Bahsetme ve VIP dahil hiç bildirim gelmez. Sessize almaktan farkı:
        telefona eşitlenmez, sadece bu bilgisayarda geçerlidir. Okunmamış sayısı
        yine artar.
      </ChatToggle>
      <Toggle
        settingKey={SHIELD_KEY.hideWhenLocked}
        label="Kilitliyken tüm bildirim içeriklerini gizle"
      >
        Uygulama kilitliyken bütün bildirimler (aramalar dahil) “Signal: Yeni
        mesaj/bildirim” olarak görünür.
      </Toggle>
    </section>
  );
}

function DataPanel(): JSX.Element {
  const [report, error, load] = useReport<DataReport>();
  const keyText: Record<DataReport['keyStorage'], string> = {
    safeStorage: 'İşletim sistemi anahtarlığıyla şifreli (safeStorage)',
    plaintext: 'Düz metin (config.json)',
    both: 'Şifreli kopya + düz metin kopya (Flatpak geçişi veya hata)',
    missing: 'Bulunamadı',
    unreadable: 'config.json okunamadı',
  };
  const warn =
    report != null &&
    (report.keyStorage === 'plaintext' ||
      report.keyStorage === 'both' ||
      !report.encryptionAvailable);
  return (
    <section className="ModsSection">
      <h3 className="ModsSecurity__Heading">Yerel veri</h3>
      <Toggle
        settingKey={SHIELD_KEY.clearCacheOnExit}
        label="Çıkışta önbelleği temizle"
      >
        Çıkarken Chromium HTTP ve kod önbelleği silinir (en fazla 3 saniye
        bekler). Signal’in veritabanı, ekleri, ayarları ve oturumu silinmez.
      </Toggle>
      <button
        type="button"
        className="ModsDrawer__Button ModsDrawer__Button--secondary"
        onClick={() => {
          void load(() => invokeMod('mods:security:shield-data-report'));
        }}
      >
        Şifreleme raporu
      </button>
      {report && (
        <>
          <Rows
            rows={[
              [
                'Veritabanı (SQLCipher)',
                report.dbBytes == null
                  ? 'Bulunamadı'
                  : formatBytes(report.dbBytes),
              ],
              [
                'Günlük dosyası (WAL)',
                report.walBytes == null ? 'Yok' : formatBytes(report.walBytes),
              ],
              ['Veritabanı anahtarı', keyText[report.keyStorage]],
              [
                'safeStorage',
                report.encryptionAvailable
                  ? 'Kullanılabilir'
                  : 'Kullanılamıyor',
              ],
              ...(report.backend == null
                ? []
                : [['Linux anahtarlık arka ucu', report.backend] as const]),
            ]}
          />
          <p className={warn ? 'ModsDrawer__Error' : 'ModsDrawer__Hint'}>
            {warn
              ? 'Uyarı: veritabanı anahtarı bu bilgisayarda düz metin duruyor veya işletim sistemi anahtarlığı kullanılamıyor. Diske erişen biri veritabanını açabilir; disk şifrelemesi (BitLocker vb.) kullan.'
              : 'Veritabanı şifreli, anahtarı işletim sistemi anahtarlığıyla korunuyor. Anahtarın kendisi okunmaz ve gösterilmez.'}
          </p>
        </>
      )}
      {error && <p className="ModsDrawer__Error">{error}</p>}
    </section>
  );
}

function scoreInput(
  lock: LockState | undefined,
  screenSecurity: boolean | null
) {
  const state = window.reduxStore.getState();
  const { items } = state;
  const contacts = Object.values(state.conversations.conversationLookup).filter(
    convo => convo.type === 'direct' && !convo.isMe && convo.activeAt != null
  );
  return {
    appLock: lock?.enabled === true,
    autoLock: (getModSetting<unknown>(AUTOLOCK_KEY, 0) as number) > 0,
    pin: items.svrPin != null || items.isSvrPinStored === true ? true : null,
    registrationLock: items.registrationLock ?? null,
    verifiedContacts: contacts.filter(convo => convo.isVerified).length,
    totalContacts: contacts.length,
    disappearingSeconds: items.universalExpireTimer ?? 0,
    screenSecurity,
  };
}

function IdentityPanel({
  chatId,
}: Readonly<{ chatId: string | undefined }>): JSX.Element {
  const [score, error, load] =
    useReport<ReturnType<typeof computeSecurityScore>>();
  const [incognito, setIncognitoState] = useState(isIncognito);
  return (
    <section className="ModsSection">
      <h3 className="ModsSecurity__Heading">Sohbet ve kimlik</h3>
      <ChatToggle
        settingKey={SHIELD_KEY.noReadReceiptChats}
        chatId={chatId}
        label="Bu sohbete okundu bilgisi gönderme"
      >
        Signal kuralı (kodda doğrulandı): okundu bilgisini genel ayardan
        kapatırsan başkalarının okundu bilgisini de görmezsin. Bu sohbet bazlı
        ayar o kuralı uygulamaz; karşı tarafın okundu bilgisi sende görünmeye
        devam eder, seninki gitmez. Teslim bilgisi her zaman gider.
      </ChatToggle>
      <ChatToggle
        settingKey={SHIELD_KEY.noTypingChats}
        chatId={chatId}
        label="Bu sohbete “yazıyor” bilgisi gönderme"
      >
        Bu sohbette yazarken karşı tarafa gösterge gitmez; onların “yazıyor”
        bilgisi görünmeye devam eder.
      </ChatToggle>
      <Toggle
        settingKey={SHIELD_KEY.nameChangeWarning}
        label="Ad değişikliği uyarısı"
      >
        Son 14 günde profil adını değiştirmiş bir kişinin sohbetinde başlığın
        altında belirgin uyarı gösterilir (taklide karşı). Sadece birebir
        sohbetler.
      </Toggle>
      <Toggle
        settingKey={SHIELD_KEY.unverifiedBadge}
        label="Doğrulanmamış kişi rozeti"
      >
        Güvenlik numarası doğrulanmamış kişilerin sohbetinde başlığın altında
        rozet gösterilir. Doğrulama Signal’in sohbet ayarlarından yapılır.
      </Toggle>
      <Toggle
        settingKey={SHIELD_KEY.incognitoShortcut}
        label="Gizli mod kısayolu (Ctrl+Shift+N)"
      >
        Kısayol Signal’in genel okundu ve “yazıyor” ayarlarını kapatır, tekrar
        basınca önceki değerlere döner. Bu ayarlar hesabına kaydedilir ve
        telefonuna da eşitlenir; gizli moddayken okundu bilgisi göremezsin.
      </Toggle>
      <button
        type="button"
        className="ModsDrawer__Button ModsDrawer__Button--secondary"
        onClick={async () => {
          await setIncognito(!incognito);
          setIncognitoState(isIncognito());
        }}
      >
        {incognito ? 'Gizli moddan çık' : 'Gizli moda geç'}
      </button>
      <Toggle
        settingKey={SHIELD_KEY.mediaIndicator}
        label="Kamera ve mikrofon göstergesi"
      >
        Signal aramada kamerayı veya mikrofonu açtığında ya da sesli mesaj
        kaydederken sağ altta belirgin gösterge çıkar. Diğer uygulamaları
        izlemez.
      </Toggle>
      <button
        type="button"
        className="ModsDrawer__Button ModsDrawer__Button--secondary"
        onClick={() => {
          void load(async () => {
            const lock = await invokeMod<LockState>(
              'mods:security:lock-state'
            ).catch(() => undefined);
            const capture = await invokeMod<{
              supported: boolean;
              contentProtected: boolean;
            }>('mods:security:shield-capture');
            return computeSecurityScore(
              scoreInput(
                lock,
                capture.supported ? capture.contentProtected : null
              )
            );
          });
        }}
      >
        Güvenlik puanını hesapla
      </button>
      {score && (
        <>
          <p className="ModsShield__Score">
            Güvenlik puanı: {score.score}/{score.max}
          </p>
          <Rows
            rows={score.items.map(
              (item: ScoreItem) =>
                [item.label, `${scoreMark(item.ok)}: ${item.detail}`] as const
            )}
          />
          <p className="ModsDrawer__Hint">
            Sadece okunur. PIN ve kayıt kilidi telefonda yönetilir; bağlı
            masaüstü çoğu zaman bilmez ve “?” gösterir.
          </p>
        </>
      )}
      {error && <p className="ModsDrawer__Error">{error}</p>}
    </section>
  );
}

function NetworkPanel(): JSX.Element {
  const [report, error, load] = useReport<
    NetworkReport & { cert: CertificateInfo | null }
  >();
  return (
    <section className="ModsSection">
      <h3 className="ModsSecurity__Heading">Ağ</h3>
      <Toggle settingKey={SHIELD_KEY.proxyIndicator} label="Proxy göstergesi">
        Sağ altta bağlantının proxy üzerinden mi doğrudan mı gittiğini gösterir
        (bu oturumda Signal’e verilen ayar).
      </Toggle>
      <Toggle settingKey={SHIELD_KEY.killSwitch} label="Proxy kill switch">
        Kodda doğrulandı: proxy ayarlıyken Signal (libsignal ve ek indirmeleri)
        proxy’ye ulaşamazsa doğrudan bağlanmaz; mesajlar kalıcı gönderim
        kuyruğunda bekler, kaybolmaz. Bu ayar kalan açığı kapatır: proxy hiç
        ayarlı değilse veya adres geçersizse (Signal o durumda doğrudan
        bağlanır) Signal açılışta ulaşılamayan bir adrese yönlendirilir. Yeniden
        başlatınca etkili olur; kapatıp yeniden başlatmak geri alır.
      </Toggle>
      <Toggle settingKey={SHIELD_KEY.vpnOnly} label="Sadece VPN varken bağlan">
        Açılışta VPN’e benzeyen bir ağ arayüzü yoksa Signal bağlanmaz (aynı
        güvenli yol). Signal ağ seçmeye izin vermez; uygulama açıkken VPN
        düşerse bağlantı kesilmez, sadece VPN uyarısı gösterilir.
      </Toggle>
      <Toggle settingKey={SHIELD_KEY.vpnWarning} label="VPN uyarısı">
        Arayüz adlarına bakar (WireGuard, OpenVPN TAP, NordLynx, tun0, wg0 vb.);
        adı tanınmayan VPN’ler kaçabilir. 15 saniyede bir denetlenir.
      </Toggle>
      <div className="ModsShield__Actions">
        <button
          type="button"
          className="ModsDrawer__Button ModsDrawer__Button--secondary"
          onClick={() => {
            void load(async () => ({
              ...(await invokeMod<NetworkReport>(
                'mods:security:shield-network'
              )),
              cert: await invokeMod<CertificateInfo | null>(
                'mods:security:shield-certificate',
                window.SignalContext.config.certificateAuthority
              ),
            }));
          }}
        >
          Ağ ve TLS raporu
        </button>
        <button
          type="button"
          className="ModsDrawer__Button ModsDrawer__Button--secondary"
          onClick={() => {
            void invokeMod('mods:security:shield-relaunch');
          }}
        >
          Yeniden başlat
        </button>
      </div>
      {report && (
        <>
          <Rows
            rows={[
              [
                'Ağ kapısı',
                report.gate.blocked
                  ? `Kapalı (${report.gate.reason ?? ''}), Signal bağlanmıyor`
                  : 'Açık',
              ],
              ['Proxy', report.proxy ?? 'Yok (doğrudan)'],
              [
                'VPN arayüzleri',
                report.vpnInterfaces.length > 0
                  ? report.vpnInterfaces.join(', ')
                  : 'Bulunamadı',
              ],
              ['Sabitli CA', report.cert?.subject ?? 'Okunamadı'],
              ['CA geçerlilik sonu', report.cert?.validTo ?? '-'],
              ['CA SHA-256', report.cert?.fingerprint256 ?? '-'],
            ]}
          />
          <p className="ModsDrawer__Hint">
            TLS sabitleme (sadece gösterilir): Signal’in HTTPS istekleri (ekler,
            CDN, profil) sistem sertifikalarını değil yukarıdaki Signal kök
            sertifikasını kullanır; sohbet ve kişi keşfi bağlantılarını
            libsignal kendi gömülü sertifikalarıyla doğrular.
          </p>
        </>
      )}
      {error && <p className="ModsDrawer__Error">{error}</p>}
    </section>
  );
}

function ShieldSection(): JSX.Element {
  const chatId = useSelector(getSelectedConversationId);
  return (
    <div className="ModsSecurity">
      <p className="ModsDrawer__Hint">
        Hepsi varsayılan kapalı. Sohbet bazlı ayarlar açık olan sohbete
        uygulanır.
      </p>
      <ScreenPanel />
      <NotificationPanel chatId={chatId} />
      <DataPanel />
      <IdentityPanel chatId={chatId} />
      <NetworkPanel />
    </div>
  );
}

registerModSection({
  id: 'security-shield',
  title: 'Gizlilik kalkanı',
  icon: 'shield',
  order: 710,
  render: () => <ShieldSection />,
});
