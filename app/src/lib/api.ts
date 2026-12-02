import Constants from "expo-constants";

/** API base URL: EXPO_PUBLIC_API_URL wins (set it per build), else app.json "extra.apiUrl". */
export const API_URL: string = (
  process.env.EXPO_PUBLIC_API_URL ??
  (Constants.expoConfig?.extra?.apiUrl as string | undefined) ??
  "http://localhost:8000"
).replace(/\/$/, "");

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
    public detail?: unknown,
  ) {
    super(message);
  }
}

let token: string | null = null;

// Requests wait until the saved sign-in has been restored, so screens opened from a link or a
// page refresh don't hit the server signed out.
let markAuthReady!: () => void;
const authReady = new Promise<void>((resolve) => (markAuthReady = resolve));
export const setAuthReady = () => markAuthReady();
let onUnauthorized: () => void = () => {};

export function setToken(t: string | null) {
  token = t;
}
export function setUnauthorizedHandler(fn: () => void) {
  onUnauthorized = fn;
}

type Query = Record<string, string | number | boolean | string[] | undefined | null>;

function buildUrl(path: string, query?: Query) {
  const url = new URL(API_URL + path);
  for (const [k, v] of Object.entries(query ?? {})) {
    if (v === undefined || v === null || v === "") continue;
    if (Array.isArray(v)) v.forEach((x) => url.searchParams.append(k, x));
    else url.searchParams.set(k, String(v));
  }
  return url.toString();
}

/** Turns FastAPI error bodies ({detail: "..."} or validation lists) into one readable sentence. */
function messageFrom(body: unknown, status: number): string {
  const detail = (body as { detail?: unknown } | null)?.detail;
  if (typeof detail === "string") return detail;
  if (detail && typeof detail === "object" && "message" in detail) return String((detail as { message: unknown }).message);
  if (Array.isArray(detail) && detail[0]?.msg) return String(detail[0].msg);
  if (status >= 500) return "Something went wrong on our side. Please try again.";
  return "Request failed";
}

export async function api<T = unknown>(
  method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE",
  path: string,
  opts: { body?: unknown; query?: Query } = {},
): Promise<T> {
  await authReady;
  let res: Response;
  try {
    res = await fetch(buildUrl(path, opts.query), {
      method,
      headers: {
        Accept: "application/json",
        ...(opts.body !== undefined ? { "Content-Type": "application/json" } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
    });
  } catch {
    throw new ApiError(0, "Can't reach Mosaic. Check your internet connection.");
  }
  if (res.status === 204) return undefined as T;
  const body = await res.json().catch(() => null);
  if (!res.ok) {
    const suspended = res.status === 403 && /suspended/i.test(messageFrom(body, res.status));
    if ((res.status === 401 || suspended) && token) onUnauthorized(); // signed out; sign-in then says why
    throw new ApiError(res.status, messageFrom(body, res.status), (body as { detail?: unknown } | null)?.detail);
  }
  return body as T;
}
