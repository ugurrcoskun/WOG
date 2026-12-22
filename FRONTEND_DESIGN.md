# Akış — Frontend Design System & Sayfa Tasarımları

**Sürüm:** v1.0 — Ekip sürümü • 22 Aralık 2026  
**Hedef:** Telefon ve bilgisayarda gerçek anlamda günlük kullanılan, Türkçe öncelikli, orijinal premium Liquid Glass kişisel işletim sistemi. Bu dosya uygulamanın görsel sözleşmesidir; kişisel/ekip ayrımı ayrıca TEAM_WORKSPACES.md ile tanımlanır; ürün davranışı için PROJECT_SPEC.md, uygulama planı için CODEX_PROMPT.md kullanılır.

## 1. Görsel referanslar ve öncelikler

Paketteki dört görsel konsept:

- `references/desktop-home.png`: masaüstü ana panel, ajanda, görevler ve sağ AI asistanı.
- `references/mobile-home-voice-memory.png`: mobil ana sayfa, sesli kayıt ve kişisel hafıza.
- `references/desktop-applications.png`: başvuru takibi, sohbet arşivi, başvuru detayı.
- `references/mobile-applications-import.png`: mobil başvuru listesi, toplu sohbet aktarımı, başvuru detayı.

Bunlar **estetik referans**; doğrudan ekran görüntüsü olarak site arka planı veya bileşen kullanma. Yıl, dosya adları, sayaçlar ve başvuru verileri temsilidir. Gerçek tarihler/veriler runtime'dan gelir. Son iki görseldeki daha belirgin cam malzemesini hedefle; ilk iki görseldeki düzen ve kullanım kolaylığı korunur. Bir üretim uygulamasında okunabilirlik, performans ve erişilebilirlik görsel efektin önündedir. Apple'ın ürün estetiğindeki optik cam fikrinden esinlen; var olan bir Apple uygulamasını birebir kopyalama.

## 2. Değişmez tasarım kuralları

1. **HİÇBİR kartın, uyarının, etkinliğin, mesajın veya komponentin solunda renkli/dekoratif dikey vurgu çizgisi bulunmayacak.** CSS `border-left` / sol şerit / sol renk barı, pseudo-element ile taklit edilmesi dahil yasak. Bir çizgiyi sol kenara taşıyarak bu kuralı dolanma. Durumu ikon, etiket metni, bütün yüzeyin çok hafif tonu veya renk dışı işaret ile göster.
2. Full Liquid Glass: taban arka planı, yarı saydam yüzeyler, hafif buğu, camın ince parlak kenarı ve kontrollü optik kırılma. Neon glow, yoğun dekoratif gradyanlar, rastgele parıltılar, 3B süslemeler, gereksiz kabarcıklar yok. Cam her yerde görünür ama her satır ayrı bir kabarcığa dönüşmez.
3. Bileşen düzeni ve bilgi yoğunluğu gerçek bir productivity ürünü gibi. Büyük boş kartlar, yapay dekoratif istatistikler, anlamsız rozetler, gereksiz ikonlar, tekrar eden başlık/alt başlıklar ve dolgu metinleri yok.
4. Gerçek etkileşim, boş durum, yüklenme, hata ve başarı halleri tasarlanmalı. Dekoratif/işlevsiz kontrol ekleme; bağlanmamış işlevi aktifmiş gibi gösterme.
5. Türkçe karakterler, kısa eylem metinleri, anlaşılır bilgi hiyerarşisi, taşmayan başlıklar. Veri, geçerli zaman dilimi ve tarih formatıyla gösterilir.
6. Erişilebilirlik: WCAG AA kontrast hedefi; durum yalnızca renkle belirtilmez. Klavye, focus, ekran okuyucu, reduced motion, yüksek kontrast ve şeffaflığı azaltma ayarı. Cam efekti desteklenmiyorsa solid yüzey fallback.
7. Tüm cihazlarda aynı tasarım dili; mobil masaüstünün küçültülmüş hali değil.

## 3. Tasarım tokenları (başlangıç değerleri)

| Token | Açık | Koyu | Kullanım |
|---|---|---|---|
| Ink / primary | #111827 | #F2F5FB | Ana metin |
| Muted text | #4B5563 | #B6C0D2 | İkincil metin; arka planda kontrast kontrolü |
| Base | #DDE5F2 | #111827 | Arka plan fallback |
| Glass surface | rgba(250,253,255,.58) | rgba(30,41,59,.72) | Panel |
| Glass elevated | rgba(255,255,255,.78) | rgba(38,52,76,.85) | Açılır menü/modal |
| Glass rim | rgba(255,255,255,.72) | rgba(219,232,255,.16) | Tüm çevrede 1px ince kontur |
| Divider | rgba(17,24,39,.12) | rgba(255,255,255,.12) | Gerekli yatay ayırıcı |
| Action | #244D88 | #8DB9FF | Birincil kontrol / focus |
| Positive | #176A50 | #75D5B0 | Tamamlandı |
| Attention | #865A14 | #F1C16A | Bekliyor, onay gerek |
| Error | #B42318 | #FF9C96 | Hata/başarısız |

- Arka plan: tek sade soyut buz mavi/beyaz düşük frekanslı desen; isteğe bağlı kişisel wallpaper. Dekoratif arka planın metin kontrastını düşürmesine izin verme.
- Font: kaliteli modern sans (ör. Geist veya mevcut yerel sistem fontu); Türkçe desteği. Display 32–40px desktop, 28–34px mobil, sayfa başlığı 26–32px, bölüm 18–22px; body 14–16px, caption 12–13px yalnızca ikincil. Sayısal veriler tabular.
- Spacing: 4 / 8 / 12 / 16 / 20 / 24 / 32 / 40px.
- Radius: 12px satır/standart kontrol, 18–24px cam panel, 28–36px dock veya geniş floating container, yuvarlak ses ana düğmesi.
- Cam: blur 18–28px (floating katmanlarda gerekirse 32px), doygunluk 110–135%, ince üst parlaklık, içte kısıtlı 1px highlight, düşük opaklıkta yumuşak gerçekçi gölge. Üst üste çok sayıda backdrop-filter katmanı kullanma. Efektleri ortak `GlassSurface` üzerinden yönet.
- Motion: 140–220ms UI geçişleri, 250–380ms sheet/dialog; yalnızca kayıt sırasında mikrofon nefes animasyonu, gerçek ses yoksa waveform uydurma. Reduced motion ile statikleşir.
- Semantik renkler tüm yüzeyin hafif tonu veya ikon/metin içindir, **sol vurgu şeridi için değildir**.

## 4. Uygulama kabuğu ve responsive yerleşim

**Masaüstü ≥ 1200px:** 210–240px sol yüzen navigasyon, esnek ana içerik, 320–380px sağ asistan/detay rail; max-width dayatmak yerine veri tablosunu alanına göre yay. Asistan kapanabilir. 20–24px dış boşluk. Panel yüksekliği ve scroll alanları bilinçli. Çalışma alanına göre 1–2 kolon. Klavye: Ctrl/Cmd+K arama, Ctrl/Cmd+Shift+Space hızlı kayıt (tarayıcının ve sistemin izin verdiği ölçüde; PWA dışındaki global hotkey vaat etme).

**Tablet 768–1199px:** sol rail daralt / drawer; detay veya asistan drawer olarak açık/kapalı. Takvim ve görevler tab/stack.

**Telefon <768px:** safe-area, tek elle kullanım, 16px margin; sabit yüzen cam bottom dock: Bugün, Takvim, hızlı mikrofon, Kayıtlar/Bul, Hafıza. Başvurular, görevler, projeler ve ayarlar Daha Fazla/menüden tek adımda ulaşılabilir. Mikrofona ulaşım ekranın alt bölümünden. Bottom sheets, tam ekran detay, yatay swipe yalnızca ek erişim yöntemi; nav etiketleri görünür. Dock asla içeriği örtmesin. Min. 44x44px dokunma alanı. Dinamik viewport ve klavye için doğru safe-area padding.

**Temalar:** Light, Dark, System; düşük blur/şeffaflık ve kontrast modu. Ayarlar cihazlar arasında eşitlensin (tercih). Test: 360, 390, 768, 1024, 1440, 1920px.

### Navigasyon
Alan seçici (Kişisel alan / ekipler) · Bugün · Takvim · Görevler · Notlar · Kayıtlar · Projeler · Başvurular · Fırsatlar · Hafıza · Sohbet Arşivi · Asistan · Ekipler · Entegrasyonlar · Ayarlar. Hafıza ve ham sohbet arşivi varsayılan kişisel, ekip görünümünde ilişkilendirilen paylaşılan kayıtlar dışındaki kişisel veriyi gösterme. Az kullanılan ekranları uygun gruplarda sakla; masaüstünde sol rail, mobilde drawer. Açık sohbet/başvuru detayının breadcrumb veya geri düğmesi tutarlı olsun.

## 5. Sayfa sayfa ekran sözleşmesi

| Rota | Ana içerik ve kritik eylem | Mobil düzen |
|---|---|---|
| /today | Gün, kısa ajanda, 3–5 öncelikli görev, son kayıtlar, bekleyen başvuru/son tarihler, günlük AI özetine bağlantı. Gerçek veri, boşken onboarding. | Sırayla gün şeridi > plan > görev > kayıt; sabit mic |
| /calendar | Ayrı kişisel takvim ve üyelikle yetkili ekip takvimleri; görünür takvim seçicileri, izin kontrollü birleşik görünüm, gün/hafta/ay, etkinlik ekle/düzenle, saat dilimi, filtre, senkron durumu; etkinliğin tamamı tonlu yüzey olabilir ama asla sol bar yok. | Agenda varsayılan; kişisel/ekip toggle, ay görünümü, tarih seçici |
| /tasks | Kişisel/ekip scope, Bugün/Yakında/Geçmiş/Tümü, checkbox, öncelik, termin, tekrar, proje, ekip üyesi atama. Hızlı ekle, filtre, detay. | Gruplu liste, hedef alan ve atanan üye seçimi, detay sheet, checkbox erişilebilir |
| /notes | Not listesi, arama, klasör/etiket, Markdown editör, otomatik kayıt, kaynak ses/transkript, dosya ilişkisi. Önizle ve sürüm geçmişi. | Liste → tam ekran editör; kaydetme durumu |
| /inbox | Inbox/Kayıtlar: filtre, platform, özet, etiket, URL, okunma durumu, sıra/öncelik, arşiv; Github karşılaştırmasında lisans/aktivite/kaynak. | Tek kolon kart/listeler; filtre sheet; paylaş/URL ekle |
| /projects | Aktif/arşiv proje listesi; proje detayında görevler, notlar, repolar, fırsatlar, başvurular, sohbetler. | Liste → detay sekmeleri |
| /applications | Liste/tablo: program, proje, durum, son tarih, sonraki adım, kaynak. Detay rail: form Q&A, dosya listesi, tarihçe, bağlantı, takip görevi. | Üst filtre, kısa satırlar, tam ekran detay |
| /opportunities | Keşfedilen fırsatlar, son tarih/uygunluk/kaynak, incelenecek, başvuruya dönüştür. | Filtre sheet, liste |
| /memory | Profil, eğitim/CV, beceriler, tercihler, hedefler, projeler, zaman çizelgesi ve bilgi kayıtları; kaynağı, doğrulanma durumu, tarih, düzelt/unut. İçe/dışa aktar. | Profil başlığı, kategori listesi, kaynaklı detay |
| /archive | Platforma/hesaba göre sohbet arşivi, arama, thread görüntüleme, toplu import, analiz kuyruğu, eşleşmeler, çakışmalar, içe aktarma raporu. | Kaynak seçici, dosya yükle, progress, sonuç listesi |
| /assistant | Model seçici, sohbet geçmişi, composer, dosya/ses, ilgili hafıza kaynakları, işlem sonucu kartları, onay gereken eylemler. | Tam ekran sohbet; mic rahat; klavye açılırken composer görünür |
| /voice | İzin durumu, kayıt timer/gerçek waveform, stop/iptal, transkript, çıkarılan görev/not/event, gerekli tarih-saat onayı, kaydet / düzenle / geri al. | Full-screen sheet ya da ayrı ekran, başparmak erişimi |
| /integrations | Bağlayıcılar, resmi OAuth/API durumu, sync zamanı, bağla/kes, import/export seçeneği, son hata; API key yalnızca masked. | Liste + bağlantı detay sheet |
| /settings | Profil, tema, dil, saat dilimi, bildirim, sessiz saatler, agent izinleri, model seçimi, bütçe, güvenlik, veri dışa aktar/sil. | Gruplu ayarlar, onay diyalogları |
| /search | Global arama + kategoriler, kaynak, tarih, hit highlight; tıklama hedef kayda götürür. | Tam ekran aranabilir liste |
| /onboarding | Davet doğrulama, Akış hesabı, dil/saat dilimi, otomatik özel çalışma alanı, ekip davetini kabul etme, veri ve AI gizlilik açıklaması, isteğe bağlı API/entegrasyon, demo. | Adım adım, atlanabilir entegrasyonlar |
| /workspaces | Kişisel alan ve üye olunan ekipler, ekibi aç/kabul et/çık, yetkili kullanıcılar için üye yönetimi. Aktif scope görünür; kişisel hafıza asla otomatik paylaşılmaz. | Kısa alan listesi, ekip seçici sheet |
| /workspaces/[id]/members | Rol, davet gönder/revoke, çalışma alanı üyeleri ve izinler. Özel profil/hafıza veya kişisel sohbet görüntüleme yok. | Satır listesi, rol ve davet sheet |

### Ekip tasarımı ve ortak etkileşimler
- Masaüstünde rail üstünde cam WorkspaceSwitcher: Kişisel alan / Centerp / Stellae / başka ekip. Mobilde başlığa yakın tek dokunuşla alan seçilen bir sheet. Seçili alan ve kişisel/ekip bağlamı anlaşılır yazıyla belirtilir; kişisel alan kendi başına varsayılan ve ekip üyesine kapalı.
- Takvimde ayrı seçilebilir Kişisel + ilgili ekipler. Birleşik görünüm yalnızca kullanıcının kendi özel takvimi ve yetkili ekip takvimlerinden oluşur; başkalarının kişisel etkinlikleri asla içerik olarak çekilmez. Event detayında alan adı, düzenleme yetkisi, katılımcı; müsait/meşgul yalnızca opt-in. Takvimin soluna renk çizgisi koyma.
- Ekip içinde görev atama görünümü: kişi avatar/isim, rol, durum, deadline, proje. Ekip dashboard üyelerin özel notlarını/hafızasını listeleyemez. Üyelerin sadece ekip kayıtları görünür.
- Agent composer hedefi tek başına kilitlemez: doğal dilde "kendim için" ve "Centerp ekibi için" birden çok alanı bir komutta ayrıştırır. Çıkarılan kartlarda açık etiket: Kişisel | Centerp ekip takvimi | Centerp görevleri. Özel metni takım notuna taşımadan ilgili alanları seç ve kullanıcıya önizle. İnsan tarafından düzeltilebilir scope. Ekip hedefi belirsizse seçim sheet. Yetki yoksa engelli durum ve açık sebep.
- İşlem sonucu: Oluşturuldu / Zaten var / Çakışma / Onay gerekli / Yetki yok / Başarısız; yalnızca gerçek server yanıtı. Duplicate kayda bağlantı (görme yetkisi varsa), çakışma için alternatif veya güncelleme seçeneği; diğer kişinin özel detayları yok. Başarılı ve başarısız öğeler ayrı, güvenli geri al.
- Davetle giriş: e-posta OTP/magic link veya yapılandırılmış Google ile giriş; davet durumu, süresi dolmuş link, revoke, yetkisiz e-posta ve ekip kabul ekranları. Kimseye ortak şifre ya da model sağlayıcı şifresi sorma.
- Paylaşım menüsü: bir kişisel notu projeye/ekibe açıkça kopyala veya belirli kapsamda paylaş; önizleme ve kaynak hassasiyeti, geri al/revoke. Varsayılan "özel".

### Kritik etkileşim akışları
- Ses: mic → izin → kaydet → stop → transkript → sınıflandır → sonuçlar. Açık/zararsız not-görevleri tercih ayarına göre otomatik kaydet; belirsiz zaman veya dış etkili işlem için onay. Sonuçta gerçek oluşturulan kayıtların linki ve geri al.
- İçe aktar: kaynak/hesap etiketi → ZIP/JSON/HTML → önizleme + güvenlik kontrolü → kuyruğa al → ilerleme (işlenen/toplam) → import raporu → inceleme/doğrulama. İptal/yeniden dene, duplicate raporla. Bir arşivi tekrar yüklerken yeni olanlar işlenir.
- Başvuru: sohbet veya mail kaynaklı aday → incele / başvuruldu olarak işaretle → form cevapları, doküman ve takip görevi → zaman çizelgesi. Başvuru gönderilmediyse "Başvuruldu" gösterme.
- Hafıza: kişi bilgisi güncellenince eski değer, kaynak, doğruluk, onay ve kaldırma seçenekleri görünür. Çelişkiyi UI'da çöz.
- Mobil paylaşma: link/başlık/metin al → önizleme → kayıt ekle → agent sonuçlarını göster. Platform desteklemiyorsa kopyala-yapıştır veya Telegram fallback.

## 6. Bileşen kütüphanesi

Küçük, iyi birleştirilebilir ve tekrar kullanılabilir bileşenler:
`AppShell`, `FloatingSidebar`, `MobileDock`, `GlassSurface`, `GlassButton`, `PageHeader`, `DataList`, `SearchOverlay`, `FilterSheet`, `EmptyState`, `Skeleton`, `StatusLabel`, `CalendarEvent`, `TaskRow`, `BookmarkRow`, `ApplicationRow`, `ApplicationDetail`, `SourceLink`, `VoiceRecorder`, `VoiceResultReview`, `AssistantComposer`, `AssistantActionResult`, `MemoryFact`, `ImportWizard`, `ImportProgress`, `ConnectionState`, `ConfirmDialog`, `Toast`.
Radix/shadcn temelleri veya projedeki erişilebilir primitives; 21st.dev benzeri kaynaklardan yalnızca lisansı uygun, gerekçeli ve yeniden şekillendirilmiş bileşenler. Bir üçüncü taraf ekranını kopyalama. Tek ikon ailesi (Lucide gibi), tek token seti. Bileşen katalog ekranı (development-only) ile her state'i doğrula.

## 7. Görsel kalite kontrolü
- Siyah/beyaz/saydam tema ile kontrast, hover/keyboard/focus; overflow yok.
- Her route gerçek veri/empty/loading/error/demo gösteriminde çalışır.
- 390px ve 1440px tarayıcı ekran görüntüsü al; başlık, bottom dock, safe area, drawer, tarih taşması ve erişilebilirliği kontrol et.
- Cam yerine düz yüzey destekleyen fallback'te de aynı etkileşim.
- Sabit fotoğraftan oluşan fake dashboard değil; gerçek liste, filtre, navigasyon ve edit davranışı.
- Kişisel/ekip alanı geçişlerinde önceki alanın gizli verisinin flash etmeyeceğini ve client query cache scope ayrımının doğru olduğunu test et.
- **En son her bileşeni tarayarak sol kenar dekoratif şeritlerinin sıfır olduğunu doğrula.**
