import { NextResponse } from "next/server";
import { attachSessionCookie, createShare, getSessionId, revokeShare } from "@/lib/storage";

export const runtime = "nodejs";

async function analysisIdFromRequest(req: Request): Promise<string | null> {
  try {
    const body = await req.json();
    return typeof body?.analysisId === "string" && body.analysisId.length > 0
      ? body.analysisId
      : null;
  } catch {
    return null;
  }
}

export async function POST(req: Request) {
  const analysisId = await analysisIdFromRequest(req);
  if (!analysisId) return NextResponse.json({ error: "A saved brief ID is required." }, { status: 400 });

  const sessionId = getSessionId(req);
  try {
    const share = await createShare(sessionId, analysisId);
    if (!share) return NextResponse.json({ error: "Saved brief not found." }, { status: 404 });

    const response = NextResponse.json({
      shareUrl: new URL(`/share/${share.token}`, req.url).toString(),
      expiresAt: share.expiresAt,
    });
    attachSessionCookie(response, sessionId, req);
    return response;
  } catch (error) {
    console.error("Could not create BriefReady share link", error);
    return NextResponse.json({ error: "Could not create a share link. Check your database configuration and connection." }, { status: 503 });
  }
}

export async function DELETE(req: Request) {
  const analysisId = await analysisIdFromRequest(req);
  if (!analysisId) return NextResponse.json({ error: "A saved brief ID is required." }, { status: 400 });

  const sessionId = getSessionId(req);
  try {
    const revoked = await revokeShare(sessionId, analysisId);
    if (!revoked) return NextResponse.json({ error: "Saved brief not found." }, { status: 404 });

    const response = NextResponse.json({ ok: true });
    attachSessionCookie(response, sessionId, req);
    return response;
  } catch (error) {
    console.error("Could not revoke BriefReady share link", error);
    return NextResponse.json({ error: "Could not revoke the share link. Check your database configuration and connection." }, { status: 503 });
  }
}
