export async function requestData<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, init);
  const result = await response.json().catch(() => null);
  if (!response.ok) {
    throw new Error(result?.error ?? (response.status === 413 ? "Dosya boyut sınırını aşıyor." : "İstek tamamlanamadı."));
  }
  return result as T;
}

export function mutation(method: "POST" | "PATCH" | "DELETE", data: object): RequestInit {
  return { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(data) };
}

export function messageFor(error: unknown) {
  return error instanceof Error ? error.message : "İşlem tamamlanamadı.";
}

export function dateLabel(date: string) {
  return new Intl.DateTimeFormat("tr-TR", { dateStyle: "medium", timeStyle: "short" }).format(new Date(date));
}
