import { NextResponse } from "next/server";
import { airlockProxyRequest } from "../../../../../lib/airlock";

export async function POST(request: Request) {
  const body = (await request.json()) as { email: string; orgSlug: string };
  const data = await airlockProxyRequest<{ userId: string; options: Record<string, unknown> }>(
    "/api/v1/auth/passkeys/authenticate/options",
    {
      method: "POST",
      body: JSON.stringify(body),
    },
    false,
  );

  return NextResponse.json({ data });
}
