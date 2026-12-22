export const providers = ["chatgpt", "claude", "gemini", "generic"] as const;
export type ArchiveProvider = (typeof providers)[number];

export const providerLabels: Record<ArchiveProvider, string> = {
  chatgpt: "ChatGPT",
  claude: "Claude",
  gemini: "Gemini",
  generic: "Genel dosya",
};

export const maxUploadBytes = 4 * 1024 * 1024;
export const importStepSize = 10;

export type ArchivedMessage = {
  role: string;
  text: string;
  providerId: string | null;
  time: string | null;
  parentId: string | null;
  branch: boolean;
  raw: unknown;
};

export type NormalizedThread = {
  providerId: string | null;
  identity: string;
  fingerprint: string;
  title: string;
  date: string | null;
  file: string;
  index: number;
  format: string;
  original: unknown;
  messages: ArchivedMessage[];
};

export type ArchiveThread = NormalizedThread & {
  id: string;
  batch_id: string;
  provider: ArchiveProvider;
  account: string;
  conflict_with: string | null;
  review: "kept" | "archived" | null;
};

export type ThreadSummary = Pick<ArchiveThread, "id" | "batch_id" | "provider" | "account" | "title" | "date" | "conflict_with" | "review">;

export type ImportBatch = {
  id: string;
  provider: ArchiveProvider;
  account: string;
  filename: string;
  source_hash: string;
  raw_path: string | null;
  status: "staging" | "ready" | "processing" | "complete" | "cancelled";
  total: number;
  processed: number;
  imported: number;
  duplicates: number;
  conflicts: number;
  warnings: string[];
  created_at: string;
};

export const memoryCategories = ["profile", "preference", "goal", "project", "experience", "other"] as const;
export type MemoryCategory = (typeof memoryCategories)[number];
export const memoryCategoryLabels: Record<MemoryCategory, string> = {
  profile: "Kişisel profil",
  preference: "Tercihler",
  goal: "Hedefler",
  project: "Projeler",
  experience: "Deneyim",
  other: "Diğer",
};

export type MemoryFact = {
  id: string;
  category: MemoryCategory;
  fact_key: string;
  value: string;
  status: "confirmed" | "suggested" | "hidden";
  sensitivity: "normal" | "sensitive";
  source_thread_id: string | null;
  source_message_position: number | null;
  source_excerpt: string | null;
  revision: number;
  updated_at: string;
};
