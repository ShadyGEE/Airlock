import { NextResponse } from "next/server";
import { airlockProxyRequest, clearSessionToken } from "../../../lib/airlock";

export async function POST() {
  try {
    await airlockProxyRequest(
      "/api/v1/auth/logout",
      {
        method: "POST",
      },
      true,
    );
  } finally {
    await clearSessionToken();
  }

  return NextResponse.json({ data: { success: true } });
}
