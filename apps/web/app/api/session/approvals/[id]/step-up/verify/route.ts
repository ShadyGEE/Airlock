import { NextResponse } from "next/server";
import { airlockProxyRequest } from "../../../../../../lib/airlock";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  const body = (await request.json()) as { response: Record<string, unknown> };
  const data = await airlockProxyRequest<{ verified: boolean; approval: Record<string, unknown> }>(
    `/api/v1/approvals/${id}/step-up/verify`,
    {
      method: "POST",
      body: JSON.stringify(body),
    },
    true,
  );

  return NextResponse.json({ data });
}
