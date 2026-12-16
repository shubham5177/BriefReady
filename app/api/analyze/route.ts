import { NextResponse } from "next/server";
import { isIP } from "node:net";
import { analyzeWithGemini } from "@/lib/gemini";
import { demoAnalyze } from "@/lib/demo";
import { attachSessionCookie, consumeAnalysisRateLimit, getSessionId, saveAnalysis } from "@/lib/storage";
import { AnalysisLanguageSchema, type AnalysisResult } from "@/lib/schema";
import { validate } from "@/lib/validate";

export const runtime = "nodejs";
export const maxDuration = 60;

function rateLimitIdentity(req: Request, sessionId: string): string {
  const candidates = [
    req.headers.get("x-real-ip"),
    req.headers.get("x-forwarded-for")?.split(",")[0],
  ];
  return candidates.map((candidate) => candidate?.trim() ?? "").find((candidate) => isIP(candidate)) || sessionId;
}

export async function POST(req: Request) {
  let body: { text?: unknown; language?: unknown };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Request body must be valid JSON." }, { status: 400 });
  }
  const text = typeof body?.text === "string" ? body.text.trim() : "";
  if (text.length < 20) return NextResponse.json({ error: "Please paste a longer project request (at least 20 characters)." }, { status: 400 });
  if (text.length > 8000) return NextResponse.json({ error: "Request is too long (max 8000 characters)." }, { status: 400 });
  const languageResult = AnalysisLanguageSchema.safeParse(body.language ?? "auto");
  if (!languageResult.success) {
    return NextResponse.json({ error: "Choose Auto, English, Hindi, or Marathi for the analysis language." }, { status: 400 });
  }

  const sessionId = getSessionId(req);
  let limit: Awaited<ReturnType<typeof consumeAnalysisRateLimit>>;
  try {
    limit = await consumeAnalysisRateLimit(rateLimitIdentity(req, sessionId));
  } catch (error) {
    console.error("Could not enforce BriefReady analysis rate limit", error);
    return NextResponse.json(
      { error: "Analysis is temporarily unavailable because the request limit could not be checked." },
      { status: 503 },
    );
  }
  if (!limit.allowed) {
    return NextResponse.json(
      { error: "Analysis limit reached. Please wait a few minutes before trying again." },
      { status: 429, headers: { "Retry-After": String(limit.retryAfterSeconds) } },
    );
  }

  const key = process.env.GEMINI_API_KEY;
  let result: AnalysisResult;
  try {
    if (!key) {
      result = validate(text, demoAnalyze(text), "demo");
    } else {
      const raw = await analyzeWithGemini(text, key, languageResult.data);
      result = validate(text, raw, "gemini");
    }
  } catch (e) {
    const message = e instanceof Error ? e.message : "Analysis failed.";
    const transientFailure = /Gemini API error (?:429|5\d\d)\b/.test(message)
      || /Gemini API request timed out/.test(message);
    if (!transientFailure) return NextResponse.json({ error: message }, { status: 502 });

    result = validate(text, demoAnalyze(text), "demo");
    result.warnings.unshift("Gemini is temporarily unavailable; rule-based analysis was used instead.");
  }
  if (result.mode === "demo" && languageResult.data !== "auto") {
    result.warnings.unshift("The selected output language applies to Gemini analysis; rule-based demo output uses English.");
  }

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
