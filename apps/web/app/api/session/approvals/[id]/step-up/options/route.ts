import { NextResponse } from "next/server";
import { airlockProxyRequest } from "../../../../../../lib/airlock";

export async function POST(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  const data = await airlockProxyRequest<{ approvalId: string; options: Record<string, unknown> }>(
    `/api/v1/approvals/${id}/step-up/options`,
    {
      method: "POST",
      body: JSON.stringify({}),
    },
    true,
  );

  return NextResponse.json({ data });
}
