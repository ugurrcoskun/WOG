export const ENTRY_KINDS = [
  "event",
  "task",
  "note",
  "capture",
  "project",
  "application",
  "opportunity",
] as const;

export type EntryKind = (typeof ENTRY_KINDS)[number];

export const ROLES = ["owner", "admin", "member", "viewer"] as const;
export type Role = (typeof ROLES)[number];

export const APPLICATION_STATES = [
  "discovered",
  "researching",
  "drafting",
  "ready",
  "submitted",
  "awaiting_response",
  "interview",
  "accepted",
  "rejected",
  "withdrawn",
  "archived",
  "unknown",
] as const;

export type ApplicationState = (typeof APPLICATION_STATES)[number];

export const POST_SUBMIT_APPLICATION_STATES: ReadonlySet<string> = new Set([
  "submitted",
  "awaiting_response",
  "interview",
  "accepted",
  "rejected",
]);

export type WorkspaceInfo = {
  id: string;
  name: string;
  type: "personal" | "team";
  role: Role;
};

export type WorkspaceUser = {
  id: string;
  name: string;
  timezone: string;
};

export type WorkspaceEntry = {
  id: string;
  workspace_id: string;
  created_by: string;
  kind: EntryKind;
  title: string;
  body: string;
  status: string;
  starts_at: string | null;
  ends_at: string | null;
  due_at: string | null;
  timezone: string;
  url: string | null;
  project_id: string | null;
  application_id?: string | null;
  opportunity_id?: string | null;
  assignee_user_id: string | null;
  data: Record<string, unknown>;
  revision: number;
  created_at: string;
  updated_at: string;
};

export type WorkspaceMember = {
  user_id: string;
  role: Role;
  state: string;
  display_name: string;
};

export type WorkspaceInvite = {
  id: string;
  normalized_email: string;
  role: Role;
  expires_at: string;
  accepted_at: string | null;
  revoked_at: string | null;
};

export type RecordDraftFields = {
  kind: EntryKind;
  title: string;
  body: string;
  status: string;
  starts_at: string | null;
  ends_at: string | null;
  due_at: string | null;
  timezone: string;
  url: string | null;
  project_id: string | null;
  application_id?: string | null;
  opportunity_id?: string | null;
  assignee_user_id: string | null;
  data: Record<string, unknown>;
};

export type StatusTone = "neutral" | "info" | "positive" | "attention" | "danger";

export type ToastMessage = {
  id: string;
  tone: StatusTone;
  text: string;
  actionLabel?: string;
  onAction?: () => void;
};

export type ApplicationAnswerItem = {
  id: string;
  question: string;
  answer: string;
};

export type ApplicationDocItem = {
  id: string;
  name: string;
  note: string;
};

export type NoteRevisionEntry = {
  saved_at: string;
  revision: number;
  preview: string;
};

export const ROLE_LABELS: Record<Role, string> = {
  owner: "Kurucu",
  admin: "Yönetici",
  member: "Üye",
  viewer: "İzleyici",
};

export const KIND_LABELS: Record<EntryKind, string> = {
  event: "Etkinlik",
  task: "Görev",
  note: "Not",
  capture: "Kayıt",
  project: "Proje",
  application: "Başvuru",
  opportunity: "Fırsat",
};

export const SECTION_FOR_KIND: Record<EntryKind, string> = {
  event: "calendar",
  task: "tasks",
  note: "notes",
  capture: "inbox",
  project: "projects",
  application: "applications",
  opportunity: "opportunities",
};

export const APPLICATION_STATUS_META: Record<
  ApplicationState,
  { label: string; tone: StatusTone }
> = {
  discovered: { label: "Keşfedildi", tone: "neutral" },
  researching: { label: "Araştırılıyor", tone: "info" },
  drafting: { label: "Taslak hazırlanıyor", tone: "attention" },
  ready: { label: "Gönderime hazır", tone: "info" },
  submitted: { label: "Başvuruldu", tone: "positive" },
  awaiting_response: { label: "Yanıt bekleniyor", tone: "info" },
  interview: { label: "Mülakat aşaması", tone: "attention" },
  accepted: { label: "Kabul edildi", tone: "positive" },
  rejected: { label: "Reddedildi", tone: "danger" },
  withdrawn: { label: "Geri çekildi", tone: "neutral" },
  archived: { label: "Arşivlendi", tone: "neutral" },
  unknown: { label: "İncelenecek", tone: "attention" },
};

export const OPPORTUNITY_STATUS_META: Record<string, { label: string; tone: StatusTone }> = {
  discovered: { label: "İncelenecek", tone: "info" },
  reviewing: { label: "Değerlendiriliyor", tone: "attention" },
  eligible: { label: "Uygun", tone: "positive" },
  converted: { label: "Başvuruya dönüştü", tone: "positive" },
  archived: { label: "Arşiv", tone: "neutral" },
};

export const TASK_PRIORITY_LABELS: Record<string, { label: string; tone: StatusTone }> = {
  high: { label: "Yüksek öncelik", tone: "danger" },
  medium: { label: "Orta öncelik", tone: "attention" },
  low: { label: "Normal", tone: "neutral" },
};

export const RECURRENCE_LABELS: Record<string, string> = {
  none: "Tek seferlik",
  daily: "Her gün",
  weekly: "Her hafta",
  monthly: "Her ay",
};

export const CAPTURE_PLATFORMS = [
  { value: "web", label: "Web Bağlantısı" },
  { value: "github", label: "GitHub Repo" },
  { value: "x", label: "X / Yer İşareti" },
  { value: "instagram", label: "Paylaşım / Görsel" },
  { value: "youtube", label: "Video / Sunum" },
  { value: "article", label: "Makale / PDF" },
] as const;

export const PARENT_ATTACHED_SECTIONS: ReadonlySet<string> = new Set([
  "archive",
  "memory",
  "assistant",
  "voice",
  "settings",
  "integrations",
  "onboarding",
  "documents",
]);

export const PRIVATE_USER_SECTIONS: ReadonlySet<string> = new Set([
  "archive",
  "memory",
  "settings",
  "integrations",
]);

export const SECTION_HEADER_META: Record<
  string,
  { title: string; subtitle: string; defaultCreateKind?: EntryKind }
> = {
  today: {
    title: "Bugün",
    subtitle: "Günlük ajanda, öncelikli görevler ve son kayıtlar",
    defaultCreateKind: "task",
  },
  calendar: {
    title: "Takvim",
    subtitle: "Kişisel ve yetkili ekip takvimlerinin zaman dilimi duyarlı görünümü",
    defaultCreateKind: "event",
  },
  tasks: {
    title: "Görevler",
    subtitle: "Kişisel işler, ortak görevler ve ekip sorumlulukları",
    defaultCreateKind: "task",
  },
  notes: {
    title: "Notlar",
    subtitle: "Markdown notları, klasörler, etiketler ve sürüm geçmişi",
    defaultCreateKind: "note",
  },
  inbox: {
    title: "Kayıtlar",
    subtitle: "Kaydedilen bağlantılar, GitHub repoları ve okuma kuyruğu",
    defaultCreateKind: "capture",
  },
  projects: {
    title: "Projeler",
    subtitle: "Görev, not, kaynak ve başvuruların proje bazlı merkezi",
    defaultCreateKind: "project",
  },
  applications: {
    title: "Başvurular",
    subtitle: "Program durumu, form yanıtları, belgeler ve takip adımları",
    defaultCreateKind: "application",
  },
  opportunities: {
    title: "Fırsatlar",
    subtitle: "Keşfedilen çağrılar, uygunluk notları ve başvuruya dönüştürme",
    defaultCreateKind: "opportunity",
  },
  search: {
    title: "Arama",
    subtitle: "Seçili çalışma alanındaki tüm kayıtlar içinde kapsamlı arama",
  },
  workspaces: {
    title: "Çalışma Alanları",
    subtitle: "Özel kişisel alanınız, ortak ekipler, roller ve davetler",
  },
  members: {
    title: "Ekip Üyeleri",
    subtitle: "Çalışma alanı üyeleri, roller ve tek kullanımlık davet yönetimi",
  },
  memory: {
    title: "Kişisel Hafıza",
    subtitle: "Yalnızca size ait doğrulanmış profil, hedefler ve kaynaklı bilgiler",
  },
  archive: {
    title: "Sohbet arşivi",
    subtitle: "İçe aktarılan AI sohbet geçmişi ve kaynak eşleşmeleri (Kişisel)",
  },
  assistant: {
    title: "WOG AI Asistan",
    subtitle: "Kapsam duyarlı kişisel ve ekip işlemleri, kaynaklı yanıtlar",
  },
  voice: {
    title: "Sesli Kayıt",
    subtitle: "Sesli nottan görev, takvim etkinliği ve not ayrıştırma",
  },
  integrations: {
    title: "Entegrasyonlar",
    subtitle: "Resmi API bağlantıları, sağlayıcı anahtarları ve eşitlenme durumu",
  },
  settings: {
    title: "Ayarlar",
    subtitle: "Profil, saat dilimi, görünüm, bütçe ve veri dışa aktarma kontrolleri",
  },
  onboarding: {
    title: "Hoş Geldin",
    subtitle: "Çalışma alanı kurulumu, veri gizliliği ve başlangıç adımları",
  },
  documents: {
    title: "Belgeler",
    subtitle: "Seçili kayda bağlı özel dosyalar ve ekler",
  },
};

export function canWriteWorkspace(workspace: WorkspaceInfo | undefined | null): boolean {
  return Boolean(workspace && workspace.role !== "viewer");
}

export function canManageMembers(workspace: WorkspaceInfo | undefined | null): boolean {
  return Boolean(
    workspace &&
      workspace.type === "team" &&
      (workspace.role === "owner" || workspace.role === "admin")
  );
}

export function buildScopedHref(
  pathname: string,
  workspaceId: string | null | undefined,
  extra?: Record<string, string | null | undefined>
): string {
  const params = new URLSearchParams();
  if (workspaceId) {
    params.set("workspace", workspaceId);
  }
  if (extra) {
    for (const [key, value] of Object.entries(extra)) {
      if (value !== undefined && value !== null && value !== "") {
        params.set(key, value);
      }
    }
  }
  const query = params.toString();
  return query ? `${pathname}?${query}` : pathname;
}

export function readStringData(data: Record<string, unknown>, key: string, fallback = ""): string {
  const val = data[key];
  return typeof val === "string" ? val : fallback;
}

export function readBooleanData(
  data: Record<string, unknown>,
  key: string,
  fallback = false
): boolean {
  const val = data[key];
  return typeof val === "boolean" ? val : fallback;
}

export function readStringArrayData(data: Record<string, unknown>, key: string): string[] {
  const val = data[key];
  if (!Array.isArray(val)) return [];
  return val.filter((item): item is string => typeof item === "string" && item.trim().length > 0);
}

export function readApplicationAnswers(data: Record<string, unknown>): ApplicationAnswerItem[] {
  const raw = data.answers;
  if (!Array.isArray(raw)) return [];
  return raw
    .map((item, idx) => {
      if (!item || typeof item !== "object") return null;
      const obj = item as Record<string, unknown>;
      const question = typeof obj.question === "string" ? obj.question : "";
      const answer = typeof obj.answer === "string" ? obj.answer : "";
      const id = typeof obj.key === "string" ? obj.key : typeof obj.id === "string" ? obj.id : `ans-${idx}`;
      if (!question && !answer) return null;
      return { id, question, answer };
    })
    .filter((item): item is ApplicationAnswerItem => item !== null);
}

export function readApplicationDocs(data: Record<string, unknown>): ApplicationDocItem[] {
  const raw = data.documents;
  if (!Array.isArray(raw)) return [];
  return raw
    .map((item, idx) => {
      if (!item || typeof item !== "object") return null;
      const obj = item as Record<string, unknown>;
      const name = typeof obj.name === "string" ? obj.name : "";
      const note = typeof obj.note === "string" ? obj.note : "";
      const id = typeof obj.key === "string" ? obj.key : typeof obj.id === "string" ? obj.id : `doc-${idx}`;
      if (!name) return null;
      return { id, name, note };
    })
    .filter((item): item is ApplicationDocItem => item !== null);
}

export function readNoteHistory(data: Record<string, unknown>): NoteRevisionEntry[] {
  const raw = data.history;
  if (!Array.isArray(raw)) return [];
  return raw
    .map((item) => {
      if (!item || typeof item !== "object") return null;
      const obj = item as Record<string, unknown>;
      if (typeof obj.saved_at !== "string" || typeof obj.revision !== "number") return null;
      return {
        saved_at: obj.saved_at,
        revision: obj.revision,
        preview: typeof obj.preview === "string" ? obj.preview : "",
      };
    })
    .filter((item): item is NoteRevisionEntry => item !== null);
}

export function getEntryStatusDisplay(entry: WorkspaceEntry): { label: string; tone: StatusTone } {
  if (entry.kind === "task") {
    return entry.status === "done"
      ? { label: "Tamamlandı", tone: "positive" }
      : { label: "Açık", tone: "info" };
  }
  if (entry.kind === "application") {
    const found = APPLICATION_STATUS_META[entry.status as ApplicationState];
    return found ?? { label: entry.status || "Taslak", tone: "neutral" };
  }
  if (entry.kind === "opportunity") {
    return OPPORTUNITY_STATUS_META[entry.status] ?? { label: "İncelenecek", tone: "info" };
  }
  if (entry.kind === "project") {
    return entry.status === "archived"
      ? { label: "Arşiv", tone: "neutral" }
      : { label: "Aktif", tone: "positive" };
  }
  if (entry.kind === "capture") {
    const archived = readBooleanData(entry.data, "archived");
    const read = readBooleanData(entry.data, "read");
    if (archived) return { label: "Arşivde", tone: "neutral" };
    return read ? { label: "İncelendi", tone: "positive" } : { label: "Yeni kayıt", tone: "info" };
  }
  return { label: "Aktif", tone: "neutral" };
}
