# Akış — GitHub ve Vercel dağıtım sözleşmesi

Kullanıcı GitHub'da yeni repo açacak, projeyi oradan Vercel'e bağlayacak. Repo/hosting hesabı henüz verilmedi; paket canlı push/deploy yapmaz. Agent deployment-ready uygulamayı hazırlar, gerçek hesap/credential gerektiren adımı bildirir. Ücret, domain, production değişikliği veya dış form gönderimi için açık kullanıcı onayı gerekir.

## Yerel geliştirme
1. Repo boşsa clone veya git init. Arşivi repo köküne çıkar, README + AGENTS.md + dokümanlar + references'ı koru. Mevcut repo ise önce status ve talimatları incele; kullanıcı değişikliklerini silme.
2. Node LTS ve package manager uyumluluğunu resmi güncel dokümanla doğrula. Lockfile commit edilir. Paket scriptleri dev, build, lint, typecheck, test, test:e2e.
3. Supabase migrations/RLS/auth/private storage source control altında. Seed yalnız açıkça ayrı demo/test DB. Local/dev Supabase; production key'i dev'e kopyalama.
4. .env.example boş placeholder ve açıklamalar. .env.local, OAuth/client secret, provider keys, bot token, raw chats/archive/audio/export, kişisel dosya veya local DB gitignore. Secret taraması.
5. Local app; credential yoksa bağlantı "Bağlı değil", demo açıkça etiketli, manual CRUD çalışır. Kullanıcı gerçek secret'ı hosting secret alanı veya uygulamadaki şifreli BYOK ayarına girer; git/prompt/chat değil.

## Supabase
- Dev/test ve production ayrı. Migration planı, RLS, private Storage policy testleri; gerekli backup/rollback. Production reset/drop/seed yok. Destructive migration açık onay.
- Auth invite-only + production redirect allowlist; e-posta OTP/magic link deliverability ve güncel SMTP/limit koşullarını doğrula. Google OAuth optional. Workspace daveti token hash, TTL, single-use; email match.
- Private buckets + scoped signed links. Service/admin secret asla browser'da değil. Public URL/publishable auth key sadece doğru RLS ile.
- 10 kişi + media/import için quota ölçümü. Veritabanı, storage, bandwidth, job ve auth limitleri plan koşullarına göre değişir. Ücret/upgrade önceden kullanıcı onaylı.

## GitHub
- Kullanıcı yeni repository oluşturur. Private repo önerilir; kişisel veri/gerçek export/secret hiçbir repo tipinde yok.
- Doğru remote doğrulanınca code, migrations, tests, docs, references, lockfile commit. CI: lint, typecheck, unit/integration isolated test DB, build, Playwright e2e. Fixtures offline; no real paid API calls CI.
- Pull requests/preview, main'e review. Push/repo işlemi gerçek yetki ve doğru remote ile. Sonuç: status, branch/commit, tests, repo URL ancak verify edilmiş.
- Secret redaction action logs; .gitignore ve secret scan.

## Vercel
1. Vercel dashboard'dan GitHub repo import; Next.js framework, root ve build script doğru; preview vs production env ayrımı, main branch.
2. Environment variables (gerçek isimler SDK/implementasyona göre doğrulanır): NEXT_PUBLIC_SUPABASE_URL, client-safe publishable auth key, only when required server secret, app URL, encryption key reference, OAuth/connector configs, CRON_SECRET. User BYOK key server-side encrypted user storage; global shared key assume etme.
3. Auth callback/redirect allowlist, HTTPS, PWA/voice secure context, CORS/open redirect/CSRF, optional domain and provider callbacks. Domain satın alma yok unless approved.
4. Vercel/Supabase plan/usage/quota şartlarını resmi güncel docs ile doğrula; 10 kullanıcı ve dosya/AI yükü için "garanti ücretsiz" deme. Hobby/noncommercial uygunluğunu değerlendirme, gerekiyorsa alternatif veya ücretli plan öner. Billing önceden onay.
5. Schedule daily digest/import/sync uygun schedule + worker; uzun import tek request değil, queued/resumable/limited; CRON_SECRET, UTC vs user TZ, retries, idempotency, last sync status. Ücret limitlerini enforce et. Bağlı olmayan entegrasyon UI'da açık.
6. Gerçek HTTPS preview/production smoke: invite/login, kişisel RLS, ikinci kullanıcı, ekip üyeliği, ortak takvim, personal scope, voice permission, archive fixtures, applications, memory export, duplicate/conflict, mobile layout; provider smoke test yalnız real creds ile. Test datasını üretim verisinden izole tut.
7. URL'yi yalnız reachable olduğunda raporla. Preview vs prod, test sonucu, blokaj ve gerçek feature status. Canlı deploy olmadan başarılı deme.

## Pilot checklist
- [ ] 10 kişilik invite-only kullanıcı, ayrı kişisel alanlar, ekip üyeleri/rol/revoke.
- [ ] RLS/Storage/memory exclusion, two different teams and malicious cross-ID tests.
- [ ] Personal/team calendar layer, scoped voice multi-intent, duplicate/overlap feedback.
- [ ] Own model API key, budget, archive import/export, applications provenance.
- [ ] Android PWA + desktop, themes/accessible glass, no vertical left accent.
- [ ] GitHub CI green, Vercel preview verified, environment/migrations documented.
- [ ] Secrets and real archive absent from repository.
