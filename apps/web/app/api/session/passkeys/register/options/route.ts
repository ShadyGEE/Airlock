import { NextResponse } from "next/server";
import { airlockProxyRequest } from "../../../../../lib/airlock";

export async function POST() {
  const data = await airlockProxyRequest<Record<string, unknown>>(
    "/api/v1/auth/passkeys/register/options",
    {
      method: "POST",
      body: JSON.stringify({}),
    },
    true,
  );

  return NextResponse.json({ data });
}
