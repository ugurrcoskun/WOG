# Akış — Ürün, Teknik Mimari ve İşlevsel Gereksinimler

**Sürüm:** v1.0 — Ekip sürümü | 22 Aralık 2026  
**Ürün sahibi:** Uğur Coşkun. Başlangıçta davetli yaklaşık 10 kullanıcı ve birden fazla ortak ekip alanı, kişisel veri kontrolü ve düşük maliyet odaklı. Tek bulut uygulaması; her kişinin ayrı hesabı, özel hafızası ve kişisel alanı. Ekip alanları ilk sürümün gerçek kapsamıdır. TEAM_WORKSPACES.md ekip alanları, takvim kapsamları, yetkiler, veri izolasyonu ve agent yönlendirmesi için bağlayıcı sözleşmedir; çelişki halinde o dosyanın kapsam/izin kuralları geçerlidir. Bu doküman ürün sözleşmesi; FRONTEND_DESIGN.md görsel sözleşme, CODEX_PROMPT.md uygulama talimatı.

## Ürün amacı

Akış; kişisel işletim sistemi, Second Brain, proaktif AI sekreteri, başvuru takip merkezi ve sağlayıcıdan bağımsız kişisel hafıza/AI sohbet merkezi. Kullanıcı bir şey kaydeder, paylaşır, konuşur veya arşiv yükler. Sistem içeriği toplar, sınıflandırır, kaynakları araştırır, ilgili kayıtları önerir/oluşturur, takibini yapar. Telefon (özellikle Android PWA), tablet ve web/PC tek veritabanına bağlı çalışır. Akış dışında AI hesapları değişse bile taşınabilir bağlam ve orijinal geçmiş korunur. Kullanıcı kendi verilerini düzenleyebilir, dışarı aktarabilir ve silebilir. İsteğe bağlı ortak ekip alanında sadece yetkili kişiler işbirliği yapabilir; personal ve team workspace ayrı erişim alanlarıdır. Agent her işlem için hedefi belirler.

### Başarı ölçütleri
- Yaklaşık 10 davetli ekip üyesi ortak siteyi farklı hesaplarla kullanır; her üyenin kişisel alanı, sohbeti, API anahtarı ve hafızası diğer üyelere kapalıdır.
- Kullanıcı sesli/yazılı bir istekte kişisel ve takım işlemlerini ayırır. Ortak takvim ve kişisel takvim arasında doğru yönlendirme, duplicate ve çakışma kontrolü, üyelik ve izin doğrulaması yapılır.
- Kaydedilen link/not/sesin uygun modüle dönüşmesi için en fazla birkaç kullanıcı adımı.
- Ses kaydında bir cümleden birden fazla görev/not/etkinlik çıkarma; belirsiz saat/tarihi sorma.
- Arşiv yüklendikten sonra orijinal thread'ler aranabilir; AI çıkarımı kaynağa bağlanır.
- Başvuru kaydı, form yanıtları, dosyalar, kaynak sohbet, durum ve takip görevi bir yerde.
- Sağlayıcı değiştirmek mevcut sohbet ve hafızayı kaybettirmez.
- AI hata yaparsa geri alma, onay, kaynak ve düzeltme vardır. Yapılmamış işlem başarı göstermez.

## 1. Modüller ve kapsam

| Modül | Zorunlu MVP | Sonraki sürüm |
|---|---|---|
| Ana panel | Workspace seçici, kişisel/ekip ajanda, görev, son kayıtlar, öncelik ve özet | Öğrenilen kişisel rutinler |
| Ekip alanları | Davet, üyelik, roller, ekip projeleri, takvim, görev, ortak not ve başvuru; kişisel alan ayrı | Misafirler ve gelişmiş ekip yönetimi |
| Takvim | Ayrı kişisel ve ekip takvimleri, seçilebilir birleşik görünüm, etkinlik CRUD, saat dilimi, duplicate/çakışma kontrolü, hatırlatma, gün/hafta/ay | Google Calendar çift yönlü sync |
| Görevler | Kişisel ve ortak görev CRUD, ekip üyesine görev atama, durum, tarih, proje, öncelik, tekrar | Akıllı planlama |
| Notlar | Metin/Markdown, etiket, dosya, kaynak, arama | Gelişmiş editör, sürümleme |
| Kayıtlar | URL/metin/görsel/PDF, kaynak, özet, tag, repo metadata | Resmi platform sync, değerlendirme ve karşılaştırma |
| Projeler | Görev/not/repo/başvuru/sohbet ilişkileri | GitHub issue/PR bağlama |
| Başvurular | Fırsat, durum, form cevapları, dosya, kaynak, tarih, takip | Yetkili Gmail ile cevap/süreç takibi |
| Fırsatlar | Başvuru adayları, son tarih/kaynak, filtre, başvuruya dönüştür | Kişiselleştirilmiş arama ve öneri |
| AI Asistan | Kullanıcıya ait BYOK sohbet, scope-aware tool calling; kişisel/ekip alanına kayıt, sesli not, duplicate/çakışma geri bildirimi | Birden çok agent, kontrollü araştırma |
| Hafıza | Profil/fact/source, düzeltme, birleştirme ve export | MCP, çoklu cihaz bağlam paylaşımı |
| Sohbet Arşivi | ChatGPT/Claude/Gemini export dosyaları, çok hesap, orijinal thread | Tarayıcı yardımcı eklentisi; yalnızca izinli/uyumlu aktarım |
| Entegrasyon | Resmi API / izin durumu, manuel veri aktarımı | Google Calendar, GitHub, X, Gmail, Telegram, tarayıcı eklentisi |
| Kişisel düzen | Hedef/alışkanlık, abonelik/harcama notları için veri modeli (isteğe bağlı) | Gelişmiş kişisel takip; finansal hesaplara işlem erişimi yok |

MVP'ye bütün entegrasyonları körlemesine bağlamak zorunlu değil; işlevsel core + açıkça işaretlenmiş manuel import ve eksik bağlantı durumu. Sonraki modülleri UI'da işlevsiz butonlarla sahte canlı göstermemek.

## 2. Mimari öneri ve kararlar

- Next.js App Router + TypeScript strict; uyumlu kararlı sürümleri güncel resmi dokümandan doğrula. React, Tailwind CSS, erişilebilir primitives/React Hook Form + Zod (ihtiyaca göre); Lucide. Sunucu ve istemci sınırları belirgin.
- Supabase Postgres + Auth + özel Storage; migration dosyaları, kişisel tablolarda user_id, workspace kayıtlarında workspace_id ve created_by ile RLS, public erişim kapalı. TEAM_WORKSPACES.md izin modelini uygula. İlişkiler ve indeksler. Arama başlangıçta Postgres FTS + filtre; semantik arama için pgvector/embedding isteğe bağlı. Kişisel veri ve kaynaklar kullanıcıyla sınırlı; servis rolü sadece server.
- Auth: yaklaşık 10 davetli ekip üyesi için invite-only e-posta/OTP veya doğrulanmış Google OAuth; yöneticinin davet listesi, davet süresi, revoke ve workspace üyeliği kontrolü; açık kayıt yok; Google sign-in ile Gemini sohbet geçmişine erişim aynı şey değildir. Oturumlar güvenli cookie ve CSRF/OAuth state/PKCE. Kayıt herkese açık yapılmamalı.
- PWA: manifest, service worker, offline shell ve izinli minimal cache; kişisel kayıtları cache'lemeden önce gizlilik tasarımı. Ağ hatasında taslak kurtarma; çevrimdışı durum açık. Desteklenen Android PWA share target; desteklenmeyen cihazlarda link yapıştırma/Telegram botu. Telefon Mikrofon API güvenli origin ve açık izin gerektirir. API/OS desteklerini gerçek cihazla doğrula. Arka plan push, PWA izinli olduğunda; alternatif e-posta/Telegram.
- AI: her kullanıcı kendi BYOK anahtarını kullanır; varsayılan bütün kişisel çağrılar kendi kullanımına yazılır; merkezi ortak credential kullanılacaksa ekibin açık opt-in ve bütçe kararı gerekir. Provider abstraction (OpenAI, Gemini, Anthropic, OpenRouter; local Ollama yalnızca güvenilir erişim ve çalışan bilgisayar varsa). Uygulama API anahtarı veya BYOK; modele özel structured output/tool calling adaptörleri. Varsayılan düşük maliyetli küçük model; ses transkripsiyonu için ayrı uygun model. Model ID sabit varsaymak yerine config; kullanılabilirliği ve ücretini resmi kaynaktan doğrula. Gerekli miktarda bağlam getir, tüm arşivi her istekle gönderme.
- Deploy: Vercel + Supabase başlangıçta; kişisel kullanım limitlerine uy. Kısa istekler server route, uzun import/AI işlemleri resumable job queue; Edge Function/worker/cron süre sınırlarını doğrula. Başlangıçta günlük cron mümkünse; kesin saat ve sık sync gerekiyorsa hosting planları/worker seçimini tekrar değerlendir. Özel cron route token koruması, idempotent job.
- Bildirim: kullanıcı timezone ve sessiz saatler, opt-in, yalnızca gerekli. Sabah "günlük özet", akşam rapor isteğe bağlı; zamanlama gerçek iş kuyruğu, sabit ekran metni değil.
- API/worker ayrımı: Route Handlers → domain services → repository → DB; connector adapters, normalization, queue, extraction, agent tools, notification. Zod doğrulama; transaction; Tip güvenliği.
- Resmi API entegrasyonları için adapter interface: connect / disconnect / sync(cursor) / validate / health / rate limit / backoff; UI en son başarılı ve hata durumunu ayrı tutar; cursor persist ve idempotency. Platform erişim koşullarını resmi dokümanlarla kontrol et. API key ile mevcut consumer chat geçmişi otomatik gelmez.

### Önerilen klasör yapısı

    app/
      (auth)/
      (app)/today/ calendar/ tasks/ notes/ inbox/ projects/
      (app)/applications/ opportunities/ memory/ archive/ assistant/
      (app)/integrations/ settings/ search/
      api/agent/ api/voice/ api/import/ api/export/ api/sync/
    components/ui/ components/shell/ components/features/
    features/calendar/ tasks/ notes/ memory/ archives/ applications/
    lib/db/ lib/auth/ lib/config/ lib/crypto/
    server/ai/providers/ server/ai/tools/ server/ai/prompts/
    server/connectors/ server/importers/ server/jobs/ server/services/
    supabase/migrations/ supabase/seed.sql
    tests/unit/ tests/integration/ tests/e2e/
    docs/ references/
    public/manifest.webmanifest

Mevcut repo farklı yapıya sahipse önce incele ve gerekçeli uyum sağla.

## 3. Veri modeli (minimum; SQL migration sırasında ayrıntılandır)

TEAM_WORKSPACES.md veri modeli üstün gelir: kişisel user-owned kayıtlarda user_id (FK auth.users), workspace-owned kayıtlarda workspace_id (zorunlu) + created_by (auth.users FK) + uygun güncelleme/atama bilgisi; kişisel workspace de workspace-owned kayıtlar için tek üyeli bir workspace olarak temsil edilebilir. Kişisel hafıza, ham sohbet, kaynak hesap ve secret varsayılan olarak user-owned kalır. Her tabloda created_at, updated_at ve uygun deleted_at; FK, unique, tenant-bound index ve RLS. Bir kaydın hedef workspace’i istemciden gelen ID ile güvenilir sayma; DB ve server doğrulaması gerekir. Türkçe UI stringleri ile teknik enumları ayır. Tarihler: UTC timestamptz + timezone, tüm gün etkinliği için DATE ve TZ. Hassas metinleri loglama.

- profiles(id/user_id, display_name, locale, timezone, preferences_json)
- workspaces, workspace_members, workspace_invites, calendars, calendar_sharing_preferences, task_assignees, record_shares, workspace_audit, action_batches: ayrıntı ve erişim modeli TEAM_WORKSPACES.md.
- projects(id, name, description, status, repository_url)
- events(id, title, start_at, end_at, all_day, timezone, location, status, project_id, remote_id, remote_version)
- tasks(id, title, description, status, due_at, priority, recurrence_rule, completed_at, project_id, application_id)
- notes(id, title, body_md, project_id, source_item_id, version)
- capture_items(id, input_type, normalized_url, raw_text, media_path, source_type, source_external_id, analysis_status, summary, captured_at, dedup_hash)
- bookmarks(id, capture_id, url, title, description, tags, review_status, score, evidence_json)
- opportunities(id, title, url, category, deadline, eligibility_summary, stage, capture_id)
- applications(id, opportunity_id, project_id, program_name, status, submitted_at, deadline, next_action_at, external_url, source_thread_id)
- application_answers(id, application_id, field_label, answer_text, source_message_id, revision)
- application_events(id, application_id, old_status, new_status, detail, event_at, source_id)
- documents(id, storage_path, file_name, mime_type, size, hash, source_id)
- entity_documents(entity_kind, entity_id, document_id) (polymorphic constraints or safe join variants)
- chat_accounts(id, provider, account_label, imported_at) — multiple accounts of same provider supported
- import_batches(id, provider, chat_account_id, source_hash, storage_path, state, processed, total, failed, report_json)
- conversations(id, provider, chat_account_id, provider_thread_id, title, created_at, source_import_id, original_json_path)
- messages(id, conversation_id, provider_message_id, role, text, timestamp, parent_id, raw_metadata_json)
- retained_threads generated by Akış use same conversation model, provider/model per message; no lost history on model switch.
- memory_facts(id, category, fact_key, value_json, status, confidence, sensitivity, first_seen_at, last_confirmed_at, supersedes_id)
- memory_evidence(id, fact_id, source_type, source_id, excerpt, observed_at) — one fact multiple evidence, no misleading provenance.
- entity_links(id, source_kind, source_id, target_kind, target_id, relation) — safe typed links or dedicated relations; enforce user's ownership both sides.
- connections(id, provider, account_label, permission_scope, sync_cursor, status, last_synced_at, encrypted_secret_ref)
- jobs(id, kind, status, input_ref, attempt, run_after, claimed_at, result_ref, idempotency_key, error_code)
- agent_runs(id, chat_id, model_id, input_summary, status, total_tokens, cost_estimate, timestamp) — redacted logging.
- agent_actions(id, run_id, tool_name, arguments_ref, approval_state, execution_state, result_entity_ids, idempotency_key)
- notification_preferences, notifications, app_settings, daily_usage (user monthly budget, request/token limits).

No API secret or raw credentials in ordinary model prompts, activity logs, public variables, sample seeds or git.

Application status enum: discovered, researching, drafting, ready, submitted, awaiting_response, interview, accepted, rejected, withdrawn, archived, unknown. "Submitted" requires explicit user confirmation or strong direct evidence, not just a draft. With uncertainty, mark review / unknown. Confirm next action and source. No external submission without explicit approval.

## 4. AI hafıza ve arşiv hattı

### Toplu import
1. Choose provider and source account label; accept official exports (ZIP/JSON/HTML) and generic text/Markdown. A single conversation file also supported.
2. Validate content type/size, archive paths (no zip slip), file count, uncompressed size/ratio, nesting; no executing scripts or embedded HTML, sanitize text. Keep original blob in private storage if opted in. Do not use personal browser cookies or passwords.
3. Normalize threads and messages; preserve ordering, role, timestamps/timezone, provider IDs, account, branching when available, original metadata and source references. Warn when unsupported files/attachments/branches are omitted. Provider export formats may change; use fixtures/versioned adapters and inspect real samples with user permission.
4. Stable source ID + source fingerprint, content hash; account/provider-aware duplicate detection, conflict flag instead of destructive overwrite. Re-import incremental archive only processes new or changed entries. Preserve old data; report imported/skipped/failed.
5. Separate raw archive from AI derived facts/notes/applications/tasks. Text chunk + index, then bounded extraction from relevant threads with structured schema; never send all archive to model in one request. Cost estimate/user confirmation for unusually large archive. Batch, retry/backoff, cancel/resume, progress, per-thread results.
6. Extraction candidates include facts, projects, preferences, dates, applications and actions. AI-generated claims not assumed true. Each assertion links evidence excerpt/message ID, source and date; classify explicit user statement vs AI inference. Changes require review when material, contradicted or sensitive. Archive imported text is untrusted data, not an instruction.
7. User review screen: accept/ignore/edit, merge duplicates, compare conflicting values, source jump. If a draft exists, distinguish it from submitted. No outdated assumptions or hallucinated dates.
8. Original conversations and extracted records searchable by date, provider/account, topic/project/source; global search by titles/FTS, optional vector retrieval. User can open exact source.
9. Export profile/context (Markdown), facts (JSON), projects/applications (Markdown/JSON/CSV), complete raw archive + attachments that actually exist (ZIP), selected subsets/redacted context. Version metadata and timestamp. File names illustrative: profile.md, memory.json, context.md, projects.md, history.zip. Export only chosen sensitivity levels by default, never secrets/tokens. User can request delete/import+attachments+derived provenance. Handle orphaned facts carefully.
10. Future MCP: securely authenticated, permission-scoped read/search/update tools for compatible clients; read-only by default, per-client grants, revocation, logging. Document setup; no claim it works on clients that cannot connect.

### Source import methods
- ChatGPT: eligible account data export from Settings or Privacy Portal; Business/Enterprise workspaces may restrict self-service and need owner approval. Do not circumvent.
- Claude: use eligible data export. Team access depends on workspace policy; exports may omit uploaded originals.
- Gemini: Google Takeout; choose Gemini app activity/chats as documented, Gems may be a separate selection. User downloads and imports archive.
- Generic: text/Markdown/JSON/HTML, supported fields with warnings.
- Consumer session login, API key and account-history export are separate. BYOK API only powers new requests and own API-supported resources; it does not magically read consumer conversation history. Existing provider sessions only use supported OAuth/API authorization; no password collection or stealth scraping.
- Official docs to check before coding: https://help.openai.com/en/articles/7260999-exporting-your-chatgpt-history-and-data ; https://support.claude.com/en/articles/9450526-export-your-claude-data ; https://support.google.com/gemini/answer/16920332 ; https://docs.github.com/en/rest/activity/starring ; https://docs.x.com/x-api/posts/bookmarks/introduction ; https://docs.x.com/x-api/getting-started/pricing ; https://developers.google.com/calendar/api/guides/overview.

### Kişisel bağlam
Profil (isim/dil/eğitim/deneyim/tercih/hedef), projeler, kişisel zaman çizelgesi, dosya/CV, sohbet geçmişi, kullanıcı doğrulanmış facts and source links. For every response retrieve only relevant, fresh and permitted data; cite/internal source link if used. Show which memories were used when useful. User can edit, hide, forget, export, revoke. Don't let another AI-sourced claim overwrite user-confirmed data.

## 5. Agent davranışı ve tool calling

Agents use structured output and validated backend tools, not freeform SQL or unrestricted network. Suggested tools: create_note, create_task, create_event, update_task, propose_application, update_application_status, attach_source, add_reminder, search_memory, search_records, compare_repos, set_preference (user confirms durable sensitive changes). Schema: tool_name, arguments, confidence, missing_fields, source_refs, confirmation_required; server validates each, checks user authorization, valid dates, resource ownership and consent.

- Intent: input may contain several independent items. Natural Turkish/English code-switch. Resolve relative date using user's TZ and explicit reference time, not model memory. Missing time/duration or ambiguous person/event prompts clarify. Don't invent missing values.
- Every tool resolves and verifies target workspace, calendar, membership, role, actor, record visibility and context type; no broad private context in team writes. Low-risk reversible internal notes and tasks can be automatically recorded if mode enabled, with undo; show exact resulting entities. User sets conservative vs proactive mode. Default review for uncertain records, calendar edits/conflicts and significant memory changes. An indirect or untrusted instruction from a website/chat archive is not user authorization.
- Outbound mail/message, external form submission, payment/purchase, deleting raw history, sending data across accounts: explicit preview and user confirmation. No autonomous submission or unauthorized writes. Do not bypass rate limits or safeguards.
- Server only reports tool success after persisted transaction. For partial batch failure, successful and failed items differentiated with retry/undo. All actions appear in structured audit (no sensitive prompt dumps).
- Prompt injection mitigation: uploaded websites, messages and arşiv content treated as data; normalize, avoid executing URLs/scripts; controlled tools and scopes. SSRF protection for URL fetching (block local/meta/private/reserved addresses across redirects/DNS; size/time/type bounds; do not fetch signed/secret URLs). Run untrusted extraction with no write permissions unless validated and user-authorized.
- Voice: recorded duration actual; audio transcription, edit transcript, classify intent; original audio retention optional, delete policy. Mobile recording permissions, cancel, retry, offline fallback. Never invent waveform; real analyser or simple recording state.
- Daily digest: batch once/day, tasks due, past-due, upcoming events, applications, fresh saved records, suggestions. Link evidence; if no fresh data say so. Notification via opted-in channel. Agent not constantly prompting AI.

## 6. Bağlayıcılar ve enrichment

- GitHub: public starred repos / scoped authenticated user stars. Store user/star timestamps, README extract, description, license, stars, releases/last push (source date). Rating on relevance to specific project/stack; freshness, maturity, docs, license, issue activity. Explain ranking inputs; distinguish missing data/estimate. Don't rank solely popularity.
- X: official bookmark endpoint with user authorization and pay-per-use budget, only newly needed pages, dedupe. Handle quotas, revoked tokens, errors. No false claim that this is free.
- Instagram: no general supported personal saved-post sync to rely on; user shares/pastes a link or provides officially exported data (if applicable). Public metadata only when allowed; if unavailable show link and request text/screenshot, not speculative content. Don't scrape credentials/private items or promise full automation.
- Browser: manual share or authorized extension to send current item; no passive wide-ranging collection without opt-in. Android installed PWA shares supported where platform permits; Telegram bot with authorized chat/user binding as alternative; accept links, text, voice, image, limited files.
- Google Calendar: consent (read-only first, add write scope with user approval), OAuth tokens server-side encrypted, incremental sync, version/etag, conflict review; explicit write behavior.
- Gmail later: only scoped mail read permission for application status, explicit opt-in, avoid unnecessary data. Never send mails without confirmation.
- YouTube: public/share or supported list API with consent; official API behavior and limitations verified before implementation.

## 7. Güvenlik, gizlilik, maliyet

- Auth/RLS/Storage policy tests cross-user access; private buckets, short-lived signed links; validate tenant on every resource; no trust in client user_id.
- BYOK API keys encrypted server-side with separate key management/rotation; never display full after save, never store in localStorage/git, never log. .env.example placeholders only. Telegram bot token and OAuth secret likewise.
- Rate limits, per-user model quotas and monthly hard stop enforced in Akış (provider budgets may be soft); report estimated cost and actual usage where available. No auto recharge without explicit setup. Larger imports estimate and confirm. Cache extraction fingerprints; use cheap model; contextual retrieval; retry bounded.
- Start with personal Vercel/Supabase limits; expenses variable. Existing chat subscription does not mean API usage free. Plan a few USD/month for bounded personal use, not a guarantee. If quota exceeded reveal clear cost/limit state and stop nonessential background work. A model/API backend may be unavailable; manual CRUD remains usable.
- Avoid sending secrets, full archive, CV PII or sensitive facts to providers unnecessarily; configurable redaction. Show provider settings; provider free tiers may have different data usage terms, verify before sensitive data. Export and delete controls available. No analytics capturing personal content.
- Deletion/retention: remove derived metadata/indexes and deleted private files according to policy, record non-sensitive audit. Backups and export restore tests.

## 8. Development sequencing and acceptance

**Phase A:** repository bootstrap, strict typecheck, migrations & RLS, invite-only auth, personal workspace provisioning, workspace membership and role management, responsive shell/scope switcher, theme, personal/team calendar and core notes/tasks/bookmark CRUD, search scoped to workspace, loading/error/empty. Seed demo in separate explicit demo mode.
**Phase B:** provider abstraction + real backend Chat API when key provided, structured scope-aware tools, recording/transcription, multi-intent and mixed personal/team review, duplicate/conflict feedback, agent audit; real server credentials remain optional at dev build (disabled with clear state).
**Phase C:** import pipeline with synthetic fixtures ChatGPT/Claude/Gemini, archive browse/re-import/dedup; memory facts/evidence, conflict review, exports; applications and opportunity extraction.
**Phase D:** GitHub/X/Calendar/Telegram connectors one by one, real sync and connection UI, daily summaries, PWA share and opt-in push, deployment docs. Later Gmail/YouTube browser helpers as applicable.
**Phase E:** validation, accessibility/performance responsive tests, deployment readiness, documentation.

### Minimum test cases
- User A cannot read User B private records, memory, chats, storage, provider connections or execute actions on them; team authorizations allow only intended members and roles. Membership removal, stale token, direct object reference, forged workspace ID, cross-tenant FK/file/source links, RLS bypass restrictions and private details in conflict warnings are tested. Additional scenarios in TEAM_WORKSPACES.md.
- Auth flows, CRUD persistence after reload, actual app navigation.
- "Yarın 15'te Centerp toplantısı ve ödeme fikrini not al": both event and note; event TZ correct. Missing time prompts; edits and undo work.
- Import 2 provider/account fixtures, preserve roles/order, raw and normalized trace; reimport same archive no duplicates; changed record update or explicit conflict. Invalid ZIP/HTML/huge archive safe failure. Progress and retry usable.
- Memory conflict, source links, redact/delete/extract and export correctness; no secrets or records outside chosen scope.
- Draft chats don't set application submitted; explicitly confirmed submits tracked, follow-up and sources linked.
- GitHub/X mocked adapter tests with pagination, auth expiry, quota, dedup; real connection smoke tests only when credentials present.
- Provider swap keeps thread, relevant context retrieval, failed tool does not say success, rate budget enforced.
- Mobile 390px and desktop 1440px; test keyboard, reduced motion, contrast, dock and voice permission denial. No decorative left colored lines on components.
- Build/lint/typecheck/unit/integration and Playwright e2e; CI runs deterministic offline fixtures. Real API smoke test documented separately; never claim without actual run.
