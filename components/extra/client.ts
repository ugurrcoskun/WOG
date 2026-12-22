export class ApiError extends Error {
  constructor(message: string, readonly code?: string) { super(message); }
}

export async function api<T>(url: string, method = "GET", data?: unknown, signal?: AbortSignal): Promise<T> {
  const form = data instanceof FormData;
  const response = await fetch(url, {
    method, cache: "no-store", signal,
    ...(data === undefined ? {} : {body: form ? data : JSON.stringify(data), headers: form ? undefined : {"Content-Type":"application/json"}}),
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new ApiError(result.error ?? "İşlem tamamlanamadı.", result.code);
  return result as T;
}

export function message(error: unknown) {
  return error instanceof Error ? error.message : "İşlem tamamlanamadı.";
}
