import { NextResponse } from "next/server";
import {
  attachSessionCookie,
  deleteAnalysis,
  getAnalysis,
  getSessionId,
  listAnalyses,
  storageProvider,
  updateBrief,
} from "@/lib/storage";

export const runtime = "nodejs";

function errorResponse(message: string, status: number) {
  return NextResponse.json({ error: message }, { status });
}

export async function GET(req: Request) {
  const sessionId = getSessionId(req);
  const id = new URL(req.url).searchParams.get("id");
  const storage = storageProvider();

  try {
    const data = id ? await getAnalysis(sessionId, id) : await listAnalyses(sessionId);
    if (id && !data) return errorResponse("Saved brief not found.", 404);

    const response = NextResponse.json({
      ...(id ? { record: data } : { records: data, storage }),
    });
    attachSessionCookie(response, sessionId, req);
    return response;
  } catch (error) {
    console.error("Could not load BriefReady history", error);
    return NextResponse.json({
      error: storage === "unconfigured"
        ? "Configure TURSO_DATABASE_URL and TURSO_AUTH_TOKEN in Vercel to enable saved briefs."
        : "Could not load saved briefs. Check your database configuration and connection.",
      storage,
    }, { status: 503 });
  }
}

export async function PATCH(req: Request) {
  const sessionId = getSessionId(req);
  const id = new URL(req.url).searchParams.get("id");
  if (!id) return errorResponse("A saved brief ID is required.", 400);

  let briefText = "";
  try {
    const body = await req.json();
    briefText = typeof body?.briefText === "string" ? body.briefText : "";
  } catch {
    return errorResponse("Request body must be valid JSON.", 400);
  }
  if (briefText.length > 100_000) return errorResponse("Brief is too long to save.", 400);

  try {
    const updated = await updateBrief(sessionId, id, briefText);
    if (!updated) return errorResponse("Saved brief not found.", 404);

    const response = NextResponse.json({ ok: true });
    attachSessionCookie(response, sessionId, req);
    return response;
  } catch (error) {
    console.error("Could not save edited BriefReady brief", error);
    return errorResponse("Could not save your brief. Check your database configuration and connection.", 503);
  }
}

export async function DELETE(req: Request) {
  const sessionId = getSessionId(req);
  const id = new URL(req.url).searchParams.get("id");
  if (!id) return errorResponse("A saved brief ID is required.", 400);

  try {
    const deleted = await deleteAnalysis(sessionId, id);
    if (!deleted) return errorResponse("Saved brief not found.", 404);

    const response = NextResponse.json({ ok: true });
    attachSessionCookie(response, sessionId, req);
    return response;
  } catch (error) {
    console.error("Could not delete BriefReady analysis", error);
    return errorResponse("Could not delete your saved brief. Check your database configuration and connection.", 503);
  }
}
