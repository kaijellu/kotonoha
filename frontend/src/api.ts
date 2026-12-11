import { useQuery } from "@tanstack/react-query";

export class ApiError extends Error {
  status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export function endpoint(
  path: string,
  parameters: Record<string, string | number | boolean | undefined> = {},
) {
  const search = new URLSearchParams();
  for (const [k, v] of Object.entries(parameters)) {
    if (v !== undefined && v !== "" && v !== false) search.set(k, String(v));
  }
  return search.size ? `${path}?${search}` : path;
}

export async function api<T>(
  path: string,
  method = "GET",
  data?: unknown,
): Promise<T> {
  let response: Response;
  try {
    response = await fetch("/api/v1" + path, {
      method,
      credentials: "same-origin",
      ...(data === undefined
        ? {}
        : {
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(data),
          }),
    });
  } catch {
    throw new ApiError(
      0,
      "Сервер недоступен. Проверьте соединение и попробуйте снова.",
    );
  }
  if (!response.ok) {
    const payload = (await response.json().catch(() => ({}))) as {
      detail?: string | { msg: string }[];
    };
    const detail = payload.detail;
    const message =
      typeof detail === "string"
        ? detail
        : detail?.map((row) => row.msg).join(". ");
    throw new ApiError(
      response.status,
      message || "Не удалось выполнить запрос.",
    );
  }
  if (response.status === 204) return undefined as T;
  return response.json() as Promise<T>;
}

export function useApi<T>(path: string, key = path) {
  return useQuery({ queryKey: [key, path], queryFn: () => api<T>(path) });
}
