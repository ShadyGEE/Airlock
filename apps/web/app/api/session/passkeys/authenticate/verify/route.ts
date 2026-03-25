import { NextResponse } from "next/server";
import { airlockProxyRequest, setSessionToken } from "../../../../../lib/airlock";

export async function POST(request: Request) {
  const body = (await request.json()) as { userId: string; response: Record<string, unknown> };
  const data = await airlockProxyRequest<{
    token: string;
    expiresAt: string;
    user: {
      id: string;
      email: string;
      displayName: string;
      orgId: string;
      orgSlug: string;
      role: string;
    };
  }>(
    "/api/v1/auth/passkeys/authenticate/verify",
    {
      method: "POST",
      body: JSON.stringify(body),
    },
    false,
  );

  await setSessionToken(data.token, data.expiresAt);
  return NextResponse.json({ data: { expiresAt: data.expiresAt, user: data.user } });
}
