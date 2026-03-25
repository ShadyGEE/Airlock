import { NextResponse } from "next/server";
import { airlockProxyRequest } from "../../../../../lib/airlock";

export async function POST(request: Request) {
  const body = (await request.json()) as { response: Record<string, unknown> };
  const data = await airlockProxyRequest<{ verified: boolean }>(
    "/api/v1/auth/passkeys/register/verify",
    {
      method: "POST",
      body: JSON.stringify(body),
    },
    true,
  );

  return NextResponse.json({ data });
}
