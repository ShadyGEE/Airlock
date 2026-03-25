import { cookies } from "next/headers";

const SESSION_COOKIE_NAME = "airlock_session";

function getApiBaseUrl() {
  return process.env["AIRLOCK_API_URL"] ?? "http://localhost:4000";
}

function getConsoleToken() {
  return (
    process.env["AIRLOCK_ADMIN_API_KEY"] ??
    process.env["AIRLOCK_OPERATOR_API_KEY"] ??
    process.env["AIRLOCK_APPROVER_API_KEY"]
  );
}

export async function getSessionToken() {
  const cookieStore = await cookies();
  return cookieStore.get(SESSION_COOKIE_NAME)?.value;
}

export async function setSessionToken(token: string, expiresAt: string) {
  const cookieStore = await cookies();
  cookieStore.set(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    expires: new Date(expiresAt),
  });
}

export async function clearSessionToken() {
  const cookieStore = await cookies();
  cookieStore.set(SESSION_COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    expires: new Date(0),
  });
}

export async function airlockRequest<T>(
  path: string,
  init?: RequestInit,
  options?: { preferSession?: boolean },
) {
  const sessionToken = options?.preferSession ? await getSessionToken() : undefined;
  const authToken = sessionToken ?? getConsoleToken();
  const headers = new Headers(init?.headers);

  headers.set("content-type", "application/json");

  if (authToken) {
    headers.set("authorization", `Bearer ${authToken}`);
  }

  const orgId = process.env["AIRLOCK_ORG_ID"];
  if (orgId) {
    headers.set("x-airlock-org-id", orgId);
  }

  const response = await fetch(`${getApiBaseUrl()}${path}`, {
    ...init,
    headers,
    cache: "no-store",
  });

  const payload = (await response.json()) as { data?: T; error?: { message?: string; code?: string } };
  if (!response.ok || payload.data === undefined) {
    throw new Error(payload.error?.message ?? `Airlock request failed for ${path}`);
  }

  return payload.data;
}

export async function airlockProxyRequest<T>(path: string, init?: RequestInit, preferSession = true) {
  return airlockRequest<T>(path, init, { preferSession });
}

export function getSessionCookieName() {
  return SESSION_COOKIE_NAME;
}
