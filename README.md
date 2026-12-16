<!-- Copyright 2014 Signal Messenger, LLC -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

# SigNull Desktop

SigNull, [Signal Desktop](https://github.com/signalapp/Signal-Desktop) kaynak kodu üzerine kurulmuş, **resmi olmayan** bir masaüstü istemcisidir. Signal'in uçtan uca şifrelemesine ve protokolüne dokunmaz; üstüne tema, çoklu hesap, gizlilik araçları ve arayüz özelleştirmeleri ekler. Bütün eklemeler `ts/mods/` altında durur ve her Signal sürümüne yeniden taşınabilecek şekilde yazılmıştır.

> SigNull is an unofficial fork of Signal Desktop. It is not affiliated with, endorsed by, or supported by Signal Messenger, LLC or the Signal Technology Foundation.

<p align="center">
  <img src="https://raw.githubusercontent.com/SignalNull/.github/main/profile/images/chat-dark.png" width="49%" alt="SigNull, Boğaz Gece teması, koyu mod: sohbet listesi ve açık sohbet">
  <img src="https://raw.githubusercontent.com/SignalNull/.github/main/profile/images/chat-light.png" width="49%" alt="SigNull, Sakura teması, açık mod: sohbet listesi ve açık sohbet">
</p>

## Özellikler

**Görünüm**

- Açık ve koyu modlu 20'den fazla yerleşik tema, renk seçicili tema düzenleyici ve JSON ile tema yazma
- Ed25519 ile imzalı topluluk tema kataloğu: temalar yalnızca doğrulanmış JSON olarak kurulur, kod çalıştırılmaz
- Balon yarıçapı, yoğunluk, yazı tipi, sohbet arka planı, gezinme çubuğunun konumu ve sırası
- Hareket stüdyosu: süre ve yay ayarlı geçişler, azaltılmış hareket tercihine uyan "Sade" profil

**Hesaplar ve düzen**

- Ayrı veri klasörleriyle yan yana çalışan birden fazla hesap
- Hesapları ve modları tek yerde toplayan yan panel
- Geniş pencerede ikinci sohbeti yan yana açma

**Gizlilik ve güvenlik**

- Uygulama kilidi ve gizli sohbetler; bu sohbetlerin bildirimleri içeriksiz gösterilir ya da hiç gösterilmez
- Sunum profili: ekran paylaşırken adlar, mesajlar ve arama sonuçları maskelenir
- Benzer adlı alıcı uyarısı ve isteğe bağlı gönderim onayı
- Harici bağlantılar için alan adı onayı, medyada konum (EXIF) uyarısı
- Parolayla şifrelenmiş ayar yedeği (mesajlar ve hesap verisi dahil edilmez)

**Performans**

- Uzun süre kapalı kaldıktan sonra daha hızlı eşitleme ve aşamalı ilerleme göstergesi
- Pil ve bellek durumuna göre medya indirme ve önbellek ayarları

<p align="center">
  <img src="https://raw.githubusercontent.com/SignalNull/.github/main/profile/images/drawer.png" width="32%" alt="Hesaplar ve modlar yan paneli">
  <img src="https://raw.githubusercontent.com/SignalNull/.github/main/profile/images/themes.png" width="32%" alt="Görünüm ve tema ayarları, canlı önizleme ve tema mağazası">
  <img src="https://raw.githubusercontent.com/SignalNull/.github/main/profile/images/studio.png" width="32%" alt="Hareket stüdyosu ayarları">
</p>

Ekran görüntüleri sahte test sunucusuyla alınmıştır; kişi adları ve mesajlar kurgusaldır.

## Kurulum

Hazır kurulum dosyası yayınlanmıyor; SigNull kaynak koddan derlenir. Şu an yalnızca Windows'ta test edildi.

Gereksinimler: [`.nvmrc`](.nvmrc) dosyasındaki Node.js sürümü, [pnpm](https://pnpm.io) ve Git.

```powershell
git clone https://github.com/SignalNull/signull-desktop.git
cd signull-desktop
pnpm install --frozen-lockfile
node scripts/prepare_mod_build.mjs
pnpm run build
git checkout -- package.json
```

Kurulum dosyası `release/` klasörüne yazılır. Kurulum dosyası imzasız olduğu için Windows SmartScreen uyarı gösterir.

Geliştirme için `pnpm run generate` ve ardından `pnpm start`.

SigNull, resmi Signal'den ayrı bir uygulama olarak kurulur ve kendi veri klasörünü kullanır. Signal'in otomatik güncelleyicisi kapalıdır; yeni bir Signal sürümü çıktığında uygulama içinde güncelleme çubuğu görünür. Kaldırma işlemi hesap verisini silmez.

## Signal ile ilişkisi

- SigNull, Signal Messenger, LLC tarafından geliştirilen [Signal Desktop](https://github.com/signalapp/Signal-Desktop) kodunu kullanır ve [GNU AGPLv3](LICENSE) lisansıyla yayınlanır. Bütün değişiklikler bu depoda açıktır.
- SigNull, Signal'in sunucularına bağlanır. Kullanırken [Signal Hizmet Şartları](https://signal.org/legal/) sizin için de geçerlidir.
- "Signal" adı ve logosu Signal Technology Foundation'ın markalarıdır. SigNull bu markaları ürün adı veya logo olarak kullanmaz; Signal yalnızca kodun kaynağını belirtmek için anılır.
- Signal'in hatalarını Signal'e değil, SigNull'a özgü sorunları bu depoya bildirin.

Signal bağımsız, kâr amacı gütmeyen bir kuruluştur. Destek olmak isterseniz: [signal.org/donate](https://signal.org/donate).

## Cryptography Notice

This distribution includes cryptographic software. The country in which you currently reside may have restrictions on the import, possession, use, and/or re-export to another country, of encryption software.
BEFORE using any encryption software, please check your country's laws, regulations and policies concerning the import, possession, or use, and re-export of encryption software, to see if this is permitted.
See <http://www.wassenaar.org/> for more information.

The U.S. Government Department of Commerce, Bureau of Industry and Security (BIS), has classified this software as Export Commodity Control Number (ECCN) 5D002.C.1, which includes information security software using or performing cryptographic functions with asymmetric algorithms.
The form and manner of this distribution makes it eligible for export under the License Exception ENC Technology Software Unrestricted (TSU) exception (see the BIS Export Administration Regulations, Section 740.13) for both object code and source code.

## License

Copyright 2013-2024 Signal Messenger, LLC

Modifications copyright 2026 SigNull contributors

Licensed under the GNU AGPLv3: https://www.gnu.org/licenses/agpl-3.0.html
