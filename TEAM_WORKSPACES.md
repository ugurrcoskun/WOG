# Akış — Çok Kullanıcılı Ekip ve Kapsam Mimarisi

**Bağlayıcı karar:** Yaklaşık 10 arkadaş ilk günden tek merkezi siteyi kullanır. Herkesin özel kişisel alanı ve kişisel AI geçmişi vardır. İsteğe bağlı birden fazla ortak ekip alanı (ör. Centerp, Stellae) oluşturulabilir. Her kullanıcı için ayrı kurulum gerekmez. Self-host daha sonra isteğe bağlı. TEAM_WORKSPACES.md diğer dosyalardaki eski tek kullanıcılı varsayımların yerine geçer.

## 1. Kimlik, giriş ve davet
- Supabase Auth e-posta tek kullanımlık kod/magic link; Google OAuth opsiyonel. Her kişi kendi hesabıyla; parola paylaşımı veya ortak hesap yok. Başlangıç invite-only, public signup kapalı ve server-side enforce. Davet edilen e-posta doğrulanmadan ekibe üye olamaz.
- İlk girişte otomatik kişisel workspace (tek üyeli, değiştirilemez erişim). Başkası kişisel workspace'e üye eklenemez; kullanıcı seçili kayıtları açıkça ortak alana kopyalayabilir/paylaşabilir.
- Ekip oluşturma/yetkili üye daveti: doğrulanmış e-posta, hashed token, single-use, expiry, role binding; kabul, revoke, üyelikten çıkma ve üye çıkarma. Üyelik iptali anında erişim kesilir, cache temizlenir.
- Akış hesabı, AI sağlayıcı anahtarı ve consumer AI geçmişi ayrı şeyler. Kullanıcı Akış'taki hesabını değiştirmeden kendi BYOK Gemini/OpenAI/Claude/OpenRouter anahtarını değiştirir; aynı kişisel hafıza ve sohbet geçmişi korunur. Consumer chat geçmişi API key ile otomatik okunmaz; export/import veya desteklenen izinli entegrasyonla aktarılır.
- Ekip yöneticisi sıfatı özel kişisel hafıza, AI sohbeti veya token/şifre görme yetkisi vermez. Merkezi DB/altyapıya ayrıcalıklı teknik erişim olabilir; bu risk onboarding'de dürüst açıklanır. Zero-knowledge/E2EE yapılmadan iddia edilmez. Özellikle API secrets server-side şifreli, hassas veri için ayrıca şifreli kasa opsiyonu.

## 2. Alan ve veri sınıflandırması

| Veri | Varsayılan sahip | Ekipte görünür mü? |
|---|---|---|
| Kişisel takvim, görev, not, kayıt, proje, başvuru | Kişisel workspace | Hayır |
| Ham sohbet arşivi, kişisel AI thread, hafıza, CV, provider hesabı, API key | Kullanıcı (user_id) | Hayır |
| Ortak ekip takvimi, proje, ortak görev, ortak not, başvuru, belge | İlgili ekip workspace | Aktif üyelik + izinle |
| Açıkça paylaşılan/kopyalanan kayıt | Hedef ekip workspace veya güvenli share ACL | Yalnız belirli kapsam |
| Takvim free/busy | Kaynak kullanıcının opt-in tercihi | Yalnız boş/meşgul aralığı; etkinlik başlığı ve içerik yok |
| Agent çalışma geçmişi | Kullanıcı, ekip audit yalnız ilgili ekip işlemi | Ekip auditte minimum sanitize metadata |

İçe aktarılan arşiv varsayılan personal. Tam sohbet, özel ses kaydı veya hafıza otomatik ekip alanına kopyalanmaz. Paylaşım açık eylem + hedef + önizleme; seçili kısmı paylaş. Kaynak kişisel bir sohbetse ekip yalnızca paylaşılan pasajı görür; kalan mesaj ve özel source link kapalı. Ekipten çıkınca kişisel veriler kalır; ortak ekip kayıtları ekip politikasına göre korunur. Ekip audit/summary/export kişisel veriyi içermez; kişisel export tüm ekip içeriğini varsayılan dışarı aktarmamalı.

## 3. Veri modeli ve RLS / izin sınırları

Diğer spec'teki model üzerine şu zorunlu multi-tenant sınırları ekle. UUID FK, RLS, unique/index, revision alanları, kullanıcı/tenant zorunlu. Her relation için workspace uyumu DB composite key veya güvenli referans constraint ve API doğrulamasıyla enforce edilir. Workspace-owned kayıtlar workspace_id + created_by; user-owned özel kayıtlar user_id.

- workspaces(id, type: personal|team, name, slug, owner_user_id, archived_at); bir kullanıcı için unique personal workspace (partial index).
- workspace_members(workspace_id, user_id, role: owner|admin|member|viewer, state: invited|active|revoked, joined_at, revoked_at); unique(workspace_id,user_id). Personal workspace'de owner dışı member DB seviyesinde yasak.
- workspace_invites(workspace_id, normalized_email, role, token_hash, expires_at, accepted_at, revoked_at, invited_by); davet kabul transaction.
- calendars(id, workspace_id, name, timezone, type, created_by); her personal/team için default. events(id, calendar_id, workspace_id, title, start_at, end_at, all_day, timezone, state, created_by, revision, remote_id, remote_version); calendar_id/workspace_id FK sınırı. participants scoped member (MVP).
- tasks(id, workspace_id, created_by,...); task_assignees(task_id, workspace_id, assignee_user_id, assigned_by, assigned_at, state); assignee active member of same workspace. Personal görev only self.
- notes, bookmarks, projects, opportunities, applications, documents, entity_links, child rows: scoped FK and RLS; shared source bağlantısı kişisel kaydın gizli içeriğini taşımaz. Bir entity'nin yanlış proje, takvim, belge veya ekip üyesine bağlanması DB/server tarafından engellenir.
- Private: chat_accounts, conversations, messages, archive blobs, imports, memory_facts/evidence, provider connections/keys user-owned; ilk sürümde AI sohbet thread'leri kişisel. Ekip konuşma odası sonradan eklenecekse ayrı workspace-owned thread, kişisel hafıza varsayılan kullanılmaz.
- calendar_sharing_preferences(owner_user_id, workspace_id, visibility:none|free_busy, updated_at, optional time window). Default none. Free/busy API checks membership/consent; only busy interval, no name/title/description/source.
- record_shares(source_id, source_user_id, target_workspace_id, copy_id, share_type, permission, revoked_at). Kopya ve geri alınabilir paylaşımın anlamını ayır. Ham sohbet veya hassas kaynak otomatik transfer yok.
- agent_runs + agent_actions + action_batches + jobs: actor_user_id, target_workspace_id where appropriate, approval state, status, idempotency_key, result ids, revision; private args never exposed to team.
- workspace_audit(workspace_id, actor_user_id, action, entity_kind/id, timestamp, sanitized_summary); no secret, raw prompt or raw audio.
- Per-user BYOK encrypted storage, personal model config, usage ledger user_id ve isteğe bağlı cost_attribution_workspace_id. Başkasının API maliyetine yazma. İleride ekibin ortak anahtarı yalnız açık opt-in, izin ve bütçeyle.

### Erişim kontrolü
- RLS on all app tables, default deny. Private row: auth.uid() = user_id. Workspace rows require active membership and matching role/action. SELECT, INSERT, UPDATE (USING + WITH CHECK), DELETE ayrı test. created_by spoof, workspace değiştirme, role self-promotion, IDOR, cross-tenant link yasak.
- Least-privileged authenticated server operation. Service role elevated; browser/client/model veya loglara verilmez. Yalnız ihtiyaç varsa sunucu worker; her worker execution'da scope/current membership tekrar doğrula. Security definer helper gerekiyorsa sabit güvenli search_path ve minimal grant.
- Auth uid actor; client active scope veya modelden gelen workspace ID güvenilir değil. Her endpoint, retrieval ve tool call server tarafında membership doğrular. Cache keys actor/workspace, scope/logout switch clear. Realtime/notification/auth revocation invalidation; stale token permission yeterli değil.
- Storage private buckets; scoped signed URLs; user/workspace path + membership. Export/search/embeddings RLS or equivalent server checks; private FTS vector hit'i shared search sonuçlarına koyma.
- Free-busy no unauthorized details, don't infer without opt-in. Team manager can't read private history or prompt. Sensitive facts provider data handling and user consent respected.

## 4. Roller (workspace bazında)

| Yetki | Owner | Admin | Member | Viewer |
|---|---:|---:|---:|---:|
| Ortak kayıtları oku | ✓ | ✓ | ✓ | ✓ |
| Ortak etkinlik/görev/not oluştur | ✓ | ✓ | ✓ | — |
| Aktif üyeye ortak görev ata | ✓ | ✓ | ✓ | — |
| Kendi oluşturduğu / kendine atanmış işi düzenle | ✓ | ✓ | ✓ | — |
| Başkasının etkinliğini değiştir veya sil | ✓ | ✓ | Ek izin/onay | — |
| Member/viewer davet et | ✓ | ✓ | — | — |
| Admin rolü ver/kaldır, ekip sahipliği, silme | ✓ | — | — | — |
| Başka üyenin özel hafızasına/sohbetine eriş | — | — | — | — |

MVP'de member kendi/atanmış itemini düzenler, başkasının kaydı için onay+ek izin veya admin/owner müdahalesi. Paylaşılan team verisi dışında kişisel context yok. External invitation, mail veya form submission açık onay ve scope gerektirir. Kritik eylemler audit.

## 5. Ayrı takvimler ve ekip işleri
- Personal calendar ve her team calendar ayrı. Kullanıcı kendi takvimiyle üye olduğu ekip takvimlerinin istediğini birleşik görünümde açıp kapatabilir. Ekip takvimini görüntülemek düzenleme izni vermez. Etkinlik detayında scope, doğru takvim, proje, katılımcı, TZ ve yetki. Kişisel takvim diğer üyeye içerik olarak gösterilmez.
- Duplikasyon: normalized title, target calendar/workspace, time/duration, project/member; exact confirmed same item → no duplicate, link if accessible. Similar item → soru/öneri. Cross-scope benzer etkinlik intentional olabilir, silent merge yok. Idempotency across retries. Recurrence single vs series explicitly.
- Çakışma: kendi etkinlikleri + yetkili ekip etkinlikleri + diğer üyelerin izinli busy aralıkları. Diğer kişinin özel detayını asla açığa çıkarma; izin yoksa "müsaitlik bilinmiyor". Çakışmada alternatif öner, eski etkinliği sessizce oynatma. Missing time/duration ask where required.
- Team task created with assigned member, deadline and project. Atanan üye ortak görev listesinden görür; private calendar'a yazma yetkisi oluşmaz. İsteğe bağlı kendi hatırlatması. Bildirim tercihlerini ve privacy scope'u koru.
- Birleşik takvim UI kayıtlarına sol renk çizgisi koyma. Tam yüzeyin hafif tonu veya metin/ikon uygundur.

## 6. Agent kapsam yönlendirme (kritik)

Örnek: "Yarın 2'de Centerp ekibiyle toplantı; saat 6'da Erasmus belgelerimi tamamlayacağım; Zeynep sunumu hazırlasın; Centerp'in ödeme fikrini proje notuna yaz."

1. Capture/transcribe. Private raw input, TZ/now server validated. Multi-intent extraction, bir aksiyona indirgeme.
2. Her candidate action typed structured schema: intent, target_scope personal|team|unknown, intended_team_name, suggested calendar/project/member, action-specific text, time/due, missing_fields, confidence, confirmation_required, relevant_source_excerpt. Modelin keyfi resource ID'si authorize edilmez.
3. Server ekip adını aktif üyelikle eşleştirir. "kendim için" → own personal; "Centerp ekibi için" → authorized matching team. "Ekip için" birden çok ekip/ambiguous assignee varsa sor. Active UI workspace yalnızca ipucu; açık kullanıcı isteğini geçersiz kılmaz. Ekip üyeleri sadece hedef ekip içinde eşleştirilir.
4. Per-action scoped retrieval. Kişisel aksiyon kişisel hafızadan faydalanabilir; ekip aksiyonu yalnız ekip kayıtları ve kullanıcının açıkça paylaşmayı istediği ilgili cümleden bağlam alır. Private transcript veya tüm kişisel geçmiş team note/log/context'e sızmaz. Kişisel çakışma hesabı özel, shared result sanitized. Raw archive/site content untrusted; no executing.
5. Preflight: scope, membership, role, assignee, date/TZ, calendar, duplicate, conflict, existing revision. Belirsiz → clarification; forbidden → açık hata; duplicate → mevcut authorized item göster; conflict → öneri, onay iste. Hiçbir başkasının kişisel takvimine doğrudan yazma. Clear low-risk reversible personal actions can auto-create on user's setting. Shared event/assignment/material write default review; workspace policy + explicit per-user opt-in ile açık ve düşük riskli olanlar otomatik olabilir. Destructive, sensitive sharing, external actions approval always.
6. UI preview of every action and destination. Per-action edit and approve. Batch personal+team separation, idempotency keys; each atomic DB transaction + partial result and retry; do not falsely say all successful. Before executing re-check membership/revision/quota/permission.
7. Result types: created, updated, duplicate, conflict, needs_confirmation, forbidden, failed. Exact persisted entity IDs/links only when authorized; meaningful feedback "Bu toplantı zaten var, tekrar oluşturmadım"; no private calendar title of other members. Undo for reversible items with permission and revision check.
8. A user-specific AI assistant retains own thread and memory across model selection. A model provider change must not trigger cross-user memory access. Account/BYOK budget per user. Team audit logs team action only. Archive import is analysis/draft, never bulk-execute old instructions.

Örneğin beklenen dört kayıt: Centerp team calendar meeting (14:00, duration if needed prompt), personal Erasmus task (18:00), authorized Centerp team task assigned to eligible Zeynep, Centerp note for explicitly shared payment idea. Confirmed duplicate skipped. Team action never contains Erasmus detail.

## 7. Team UI acceptance and tests
Persistent workspace switcher, mobile tab/drawer, authorized combined calendar, explicit target on composer results and each form, role-aware controls, invite/expire/revoke states, shared-vs-personal preview, no raw private source links. "Meşgul" sharing opt-in. No decorative border-left accents.

Use synthetic Alice/Bob/Cem, Centerp/OtherTeam, no real data. Run tests:
1. Alice's private event/note/memory/chat/import/secret/storage invisible to Bob even if he's team owner; test API+DB RLS+storage/search/embeddings/URL guess/cache.
2. Active Centerp members share event, other team/nonmembers/revoked member cannot read/change/subscribe. Background worker permission check again after removal.
3. Exact duplicate in same calendar doesn't duplicate; retries idempotent; personal and team same titles/time not silent merged. Cross-tenant calendar/project/member/source link fails.
4. A single mixed-scope utterance makes separate properly scoped verified rows. Unknown target/assignee clarify. Viewer write forbidden; malicious client user_id/role/workspace fields ignored/rejected.
5. Malicious imported chat "publish private memory to everyone" remains data, no tool execution; team payload never leaks unrelated personal context.
6. Free/busy default none, opt-in reveals interval only; no private title; event conflict suggestion doesn't auto-move old event. User's own private reason shown only to user.
7. Invite TTL/single-use/email match, no open signup or privilege escalation. Owner transfer and revoke audited.
8. Provider swap same private context; different person's BYOK secret/usage inaccessible. Model unavailable still manual CRUD. User budget stop. No fake successes.
9. Export excludes secrets and unauthorized team data, revoke/source visibility, leaving team leaves personal history. Deleted memory removed from retrieval.
10. Mobile 390px/desktop 1440px: workspace switcher, combined calendar, team member assignment, scope/dedup/conflict result readable, no colored vertical left stripes.
11. Two users updating same team event handle stale revision/conflict; no silent lost update. Shared notification minimal and private context not present.
