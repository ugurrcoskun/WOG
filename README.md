# WOG

WOG, davetli ekipler için kişisel çalışma alanı, ortak takvim ve taşınabilir hafızayı tek uygulamada birleştirir. Next.js ve Supabase üzerinde çalışır. Ürün sözleşmeleri [PROJECT_SPEC.md](PROJECT_SPEC.md), [TEAM_WORKSPACES.md](TEAM_WORKSPACES.md) ve [FRONTEND_DESIGN.md](FRONTEND_DESIGN.md) dosyalarında durur. Gerçekleşen kapsam, doğrulama ve kalan işler [docs/STATUS.md](docs/STATUS.md) içinde izlenir.

## Yerel çalıştırma

Node.js 24 ve npm kullanın.

```sh
npm ci
npm run dev
```

Varsayılan adres `http://localhost:3000`. Giriş sayfasındaki **Yerel demoyu aç** sentetik kayıtlarla ayrı bir tarayıcı oturumu oluşturur. Yerel SQLite alanı ilk girişte otomatik oluşur. Demo, gerçek hesap, davet ve model sağlayıcısı kullanmaz. Standart Vercel ortamında demo açılmaz.

## Gerçek yerel Supabase

Docker yalnızca yerel Supabase yığınına ihtiyaç duyduğunuzda gerekir. PostgreSQL izin testleri, yerel demo ve Vercel uygulaması Docker olmadan çalışır.

1. `npx supabase@3.7.0 start` ile yerel yığını açın. WOG API portu **55321**, Studio **55323**, Mailpit **55324**. Bu port aralığı Supabase’in varsayılan portlarından ayrıdır.
2. `.env.example` dosyasını `.env.local` olarak kopyalayın. Yerel API URL’sini, publishable anahtarı ve gerektiğinde server-only secret anahtarını kendi ortamınıza yazın. Anahtar kasası için 32 rastgele baytlık base64 değer kullanın. Anahtarları terminal çıktısına, git’e veya paylaşılan metne koymayın.
3. Uygulamayı yeniden başlatın. Studio Auth bölümünden bir test kullanıcısını davet edin. İlk doğrulama kişisel alanı ve varsayılan takvimi oluşturur. Yerel e-posta Mailpit’e gider.
4. Ekipler sayfasında bir ekip oluşturun. Ekip davet kodu var olan doğrulanmış hesapla kabul edilir. Hesap daveti, ekip davet kodu ve model anahtarı ayrı akışlardır.

SQL ve güvenlik altyapısı [supabase/README.md](supabase/README.md) dosyasında açıklanır.

## Hesap, model ve veri

- **Entegrasyonlar** sayfasından kişisel OpenAI, Claude, Gemini veya OpenRouter API anahtarı ekleyin. Anahtar şifreli saklanır. Model ve aylık istek sınırı seçilir. Ses transkripsiyonu OpenAI bağlantısını kullanır ve açık gönderim gerektirir.
- **Sohbet arşivi** sayfası aktarımı önce önizler, ardından sınırlı gruplar halinde işler. Dosyanızın biçimi tanınmazsa raporu inceleyin. Sağlayıcı aboneliği ve API anahtarı consumer sohbetlerinizi uygulamaya aktarmıyor.
- **Hafıza** kendi doğruladığınız bilgileri ve kaynaklarını yönetir. Dışa aktarımda kapsamı ve hassasiyet seçimini kontrol edin.
- **Sesli kayıt** mikrofon izni ister. Transkripti elle de yazabilirsiniz. WOG önerilen her kaydın hedef alanını gösterir ve işleme ayrı onay alır.
- **PWA** üretim derlemesinde kurulum, uygun tarayıcıda paylaşım hedefi ve çevrimdışı bilgi ekranı sunar. Servis çalışanı özel sayfaları depolamaz.

## Test

```sh
npm run lint
npm run typecheck
npm test
bash scripts/test-db.sh
npm run build
npx playwright install chromium
npm run test:e2e
```

SQL testleri yerel PostgreSQL 15+ ikilileriyle yeni ve izole bir soket üzerinde çalışır. `WOG_SCREENSHOTS=1 npm run test:e2e` 390 ve 1440 piksel görüntülerini `artifacts/screenshots/` altında oluşturur. Testler gerçek AI API isteği yapmaz. WOG yerel Supabase yığını açıkken ek HTTP testi için `npm run test:supabase` çalıştırın. Betik yalnız WOG portlarında kısa ömürlü sentetik hesaplarla çalışır.

## GitHub ve Vercel

1. GitHub’da özel bir repo oluşturup bu klasörün doğrulanmış remote’u olarak ekleyin. Kaynak ve kilit dosyası GitHub Actions doğrulamasına hazırdır.
2. Test ve üretim için ayrı Supabase projeleri kullanın. [Supabase migration akışına](https://supabase.com/docs/guides/deployment/database-migrations) göre şemayı hedef projeye uygulayın.
3. Supabase Auth kaydını kapatın. Site URL’sini gerçek Vercel HTTPS adresine, doğrulama rotasını `/auth/confirm` olarak ayarlayın. E-posta şablonunda `{{ .Token }}` ile kod veya `{{ .TokenHash }}` ile doğrulama bağlantısı kullanın. Pilot öncesi özel SMTP teslimatını ölçün. [Supabase e-posta şablonları](https://supabase.com/docs/guides/auth/auth-email-templates)
4. Vercel’e GitHub reposunu Next.js projesi olarak aktarın. Preview ve Production ortam değişkenlerini ayrı girin. `SUPABASE_SECRET_KEY`, `APP_ENCRYPTION_KEY` ve `CRON_SECRET` yalnız sunucu ortamında bulunur. Cron günlük 05:00 UTC’de uygulama içi kişisel özetleri hazırlar.
5. HTTPS önizlemede davet, dosya erişimi, ekipten çıkarma ve mikrofon akışlarını sentetik test hesaplarıyla doğrulayın. Depolama ve işlev limitlerini pilot arşiv boyutlarıyla karşılaştırın. [Vercel işlev limitleri](https://vercel.com/docs/functions/limitations) · [Zamanlanmış işler](https://vercel.com/docs/cron-jobs/usage-and-pricing) · [Supabase planları](https://supabase.com/pricing)

Ayrıntılı pilot sözleşmesi [DEPLOYMENT.md](DEPLOYMENT.md) dosyasında.
