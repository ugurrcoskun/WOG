# WOG durum kaydı

## Uygulanan kapsam

| Alan | Durum |
|---|---|
| Arayüz | Glasscn kaynakları ve MIT lisansı yerel. Bugün takvimi, mobil dock, sidebar, Sheet, Dialog, başvuru listesi ve detayı, arşiv ve hafıza gerçek bileşenler kullanır. |
| Hesap ve ekip | Davetli Supabase e-posta kodu. Kişisel alan ve takvim ilk doğrulamadan sonra açılır. Ekip daveti tek kullanımlık ve e-postaya bağlı. Üyelik ve rol güncellemeleri RLS ile doğrulanır. |
| Kayıtlar | Ekip ve kişisel kapsamlar, takvim, görev, not, bağlantı, proje, başvuru ve fırsat. Sürüme bağlı düzenleme ve kapsamlı ilişki doğrulaması. |
| Takvim | Çapraz görünür katman çakışması, aynı takvimde duplicate, opt-in anonim meşgul aralığı ve ICS dışa aktarımı. |
| Başvurular | Taslak ve gönderim sonrası durumlar, gönderim onayı, form notları, özel belge depolaması, değişiklik geçmişi ve CSV. WOG dış başvuru göndermez. |
| Ses ve asistan | Tarayıcı ses kaydı, manuel transkript, kullanıcı onayıyla OpenAI transkripsiyonu, Türkçe ve İngilizce yerel komut şablonları, opsiyonel model çözümleme, işlem bazında önizleme ve geri alma. |
| Sağlayıcılar | OpenAI, Claude, Gemini ve OpenRouter için şifreli kişisel anahtar, model seçimi, aylık istek sınırı ve modelden bağımsız özel sohbet geçmişi. |
| Arşiv | ChatGPT ve Claude bilinen JSON düzenleri, Gemini Takeout etkinlik düzenleri, genel Markdown/HTML/JSON. Önizleme, 10 sohbetlik devam edilebilir işlem adımları, hesap bazlı duplicate, çakışan sürümler, özel orijinal dosya ve dışa aktarım. |
| Hafıza | Kullanıcı onayı, düzenleme ve unutma, sohbete bağlı kaynak, hassas kayıt kapsamı, JSON/Markdown/ZIP dışa aktarımı, JSON ve ZIP geri yükleme. |
| Entegrasyonlar | GitHub herkese açık yıldız önizlemesi ve seçili depoyu kaydetme; WhatsApp topluluk/link grubu `.txt`/`.zip` ve yapıştırılan günlük mesajlardan link ayıklama, tekrar engelleme, fırsat/kayıt ayrımı ve yerel/BYOK günlük önem özeti (`/api/whatsapp/links`, `/inbox?whatsapp=1`). X, Instagram ve YouTube için manuel bağlantı. OAuth eşitlemesi ve Telegram sonraki kapsam. |
| PWA ve özet | Manifest, uygun tarayıcıda paylaşım hedefi, ağ kesilince özel veri içermeyen çevrimdışı sayfa, Vercel cron ile tercihli günlük kişisel özet. |
| Dağıtım | GitHub Actions, Node 24 kilit dosyası, Supabase migration ve Vercel yapılandırması. Canlı ortam ve repository remote’u bağlanmadı. |

## Başvurular ve Sohbet arşivi görsel revizyonu

- Masaüstünde Glasscn filtreleri, başvuru tablosu, kişisel arşiv sağlayıcıları ve seçili başvurunun detay paneli tek ekranda.
- Mobilde başvuru listesi, seçili başvuru detayı ve dosya aktarımı için ayrı düzenler var. Başvuru detayında asistan girişi ve ses kontrolü yüzen gezinme çubuğunun üstünde.
- Aktarım ekranı mevcut dosya seçme, önizleme ve başlatma işlemlerini kullanır. Sağlayıcı satırları arşivi gerçek içeriğe göre filtreler.
- Yerel demo bağlantıları `/applications` ve `/archive` için giriş sonrası aynı rotayı açar. 390 ve 1440 piksel karşılaştırma görüntüleri `artifacts/screenshots/references-pass/` dizininde.
- Revize edilen akışlar Chromium’da ve WebKit’te açıldı. Sağlayıcı filtresi, dosya seçimi, takip görevi kaydı ve klavyeyle gezinme doğrulandı. Chromium’da Glasscn SVG kırılması çalışıyor. WebKit ve düşük şeffaflık tercihinde CSS yüzeyi kullanılıyor.
- Gündüz ve Gece geçişi tarayıcıda hesap bazında korunur. Sistem ayarı işletim sistemindeki geçişi izler. Ayarlardan kaydedilen görünüm hesap tercihi olarak uygulanır. Başvurular ve Sohbet arşivindeki iki tema için 390 ve 1440 piksel görüntüler `artifacts/screenshots/appearance/` dizininde.
- UI Layouts MIT lisanslı `components/ui/liquid-glass.tsx` WebGL merceği `WogLiquidLens` sarmalayıcısı ve ortak `OpticalScene` arka plan bağlamıyla bağlandı. Mobil gezinme dock’u, arşiv içe aktarma kapsülü, masaüstü/mobil asistan giriş çubuğu ve giriş kartı canlı Gündüz (buzul ipek) ve Gece (obsidyen krom) dokularını Snell kırılması, RGB dağılımı ve 360° prizmatik kenar yansımasıyla kırar.
- Sesli kayıt ana düğmesi (`/voice`), mobil Bugün ses tetikleyicisi, mobil başvuru asistan mikrofonu ve WOG AI rozetleri WebGL küresel kaustik mercekli `LiquidGlassOrb` bileşenine taşındı; aktif kayıt sırasında gerçek mikrofon genliği (`AnalyserNode`) ile tepki verir, düşük hareket ve düşük şeffaflık tercihlerinde statik/düz erişilebilir yüzeye iner. Doğrulama görüntüleri `artifacts/screenshots/liquid-glass/` dizininde.
- `pbakaus/impeccable` 63 kurallık taramasıyla tüm canlı rotalardaki AI-slop ve erişilebilirlik bulguları (iç içe kartlar, başlık üstü kare ikon kutuları, 11px altı fonksiyonel metinler, düşük kontrastlı tarih/durum/basılı düğme yüzeyleri ve kesilen yan menü) temizlendi; masaüstü yan menüsü tek temiz tasarımda birleştirildi, sağ asistan paneli sadeleştirildi. 11 canlı rotada (`login`, `today`, `applications`, `archive`, `voice`, `tasks`, `calendar`, `projects`, `memory`, `assistant`, `settings`) `impeccable detect` sonucu `0` bulgu verdi; görüntüler `artifacts/screenshots/impeccable-pass/` dizininde.

## Doğrulama

- PostgreSQL 16.12 izole testleri geçti. Üç sentetik kullanıcı, ayrı ekipler, üye iptali, dosya gizliliği, davet, stale revision, takvim duplicate/çakışma, eşzamanlı yazma, arşiv ve BYOK kontrolleri.
- Yerel Supabase 3.7.0 ve PostgreSQL 17 üzerinde gerçek HTTP testi geçti. E-posta kodu, kapalı kayıt, ekip erişimi, yanlış e-posta ve tek kullanımlık davet, özel Storage, iptal edilen oturum ve BYOK izolasyonu.
- Vitest 9 testi geçti. Arşiv güvenlik girdileri, sağlayıcı formatları, dışa aktarım ve komut kapsamı doğrulandı.
- ESLint, TypeScript ve optimizasyonlu Next.js üretim derlemesi geçti.
- Optimizasyonlu üretim derlemesine karşı sekiz Chromium uçtan uca testi geçti. 16 rota 390 ve 1440 pikselde doğrulandı. Başvuru yanıtı, bağlantıyla açılan detaydan dönüş, klavye odağı, ses, demo izolasyonu ve arşiv gidiş dönüşü test edildi.
- 390 ve 1440 piksel Bugün görüntülerinde etkin Glasscn kırılması doğrulandı. Başvuru detayının mobil görüntüsü de kaydedildi. Görüntüler yerelde `artifacts/screenshots/` dizininde.
- 390 piksel WebKit kontrolünde demo girişi ve başvuru gezinmesi çalıştı. Dock, SVG kırılması olmadan CSS cam yüzeyini korudu.
- Gerçek harici AI hesabı, tüketici sohbet örneği, Android paylaşım görünümü ve Vercel HTTPS önizlemesi için pilot smoke test gerekir.

## Kapsam sınırları

- Etkinlik katılımcıları ve tekrar kuralı, not sürüm geçmişi, kendi takvimine hatırlatma, push bildirimleri ve sessiz saatler ayrı ürün işidir.
- Uygulama model başına aylık istek sınırı ve sınırlı çıktı uygular. Sağlayıcı ücretlerinin para birimi bazında kesin bütçesi sağlayıcının hesabından yönetilir.
- Arşiv yükleme HTTP yolu 4 MiB, ZIP açılım sınırı 48 MiB. Yüksek hacimli tüketici arşivleri için doğrudan Storage tabanlı yükleme gerekir. Gemini etkinlik dışa aktarımlarında cevaplar bulunmayabilir. Orijinal ataşmanlar yalnız yüklenen orijinal arşivde mevcutsa korunur.
- Üretim SMTP ve uzak Supabase yapılandırması, Vercel planı ve proje remote’u paylaşılınca doğrulanabilir.
