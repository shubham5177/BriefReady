import { NextResponse } from "next/server";
import { analyzeWithGemini } from "@/lib/gemini";
import { demoAnalyze } from "@/lib/demo";
import { attachSessionCookie, getSessionId, saveAnalysis } from "@/lib/storage";
import type { AnalysisResult } from "@/lib/schema";
import { validate } from "@/lib/validate";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function POST(req: Request) {
  let text = "";
  try { text = String((await req.json())?.text ?? "").trim(); } catch { /* handled below */ }
  if (text.length < 20) return NextResponse.json({ error: "Please paste a longer project request (at least 20 characters)." }, { status: 400 });
  if (text.length > 8000) return NextResponse.json({ error: "Request is too long (max 8000 characters)." }, { status: 400 });

  const key = process.env.GEMINI_API_KEY;
  let result: AnalysisResult;
  try {
    if (!key) {
      result = validate(text, demoAnalyze(text), "demo");
    } else {
      const raw = await analyzeWithGemini(text, key);
      result = validate(text, raw, "gemini");
    }
  } catch (e) {
    const message = e instanceof Error ? e.message : "Analysis failed.";
    const transientFailure = /Gemini API error (?:429|5\d\d)\b/.test(message);
    if (!transientFailure) return NextResponse.json({ error: message }, { status: 502 });

    result = validate(text, demoAnalyze(text), "demo");
    result.warnings.unshift("Gemini is temporarily unavailable; rule-based analysis was used instead.");
  }

  const sessionId = getSessionId(req);
  try {
    const saved = await saveAnalysis(sessionId, text, result);
    const response = NextResponse.json({ ...result, id: saved.id, createdAt: saved.createdAt });
    attachSessionCookie(response, sessionId, req);
    return response;
  } catch (e) {
    console.error("Could not save BriefReady analysis", e);
    return NextResponse.json(
      { error: "Analysis finished, but saving it failed. Check your database configuration and connection." },
      { status: 503 },
    );
  }
}
