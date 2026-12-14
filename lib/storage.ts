import { createHash, randomBytes, randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { createClient, type Client, type Row } from "@libsql/client";
import type { NextResponse } from "next/server";
import { buildBrief } from "@/lib/brief";
import { AnalysisResultSchema, type AnalysisResult } from "@/lib/schema";

const SESSION_COOKIE = "briefready_session";
export const ANALYSIS_RATE_LIMIT = 5;
export const ANALYSIS_RATE_WINDOW_MS = 10 * 60 * 1000;

export type HistoryEntry = {
  id: string;
  preview: string;
  summary: string;
  mode: "gemini" | "demo";
  createdAt: string;
  updatedAt: string;
};

export type SavedAnalysis = HistoryEntry & {
  requestText: string;
  analysis: AnalysisResult;
  briefText: string;
};

export type StorageProvider = "local" | "turso" | "unconfigured";

export type SharedBrief = {
  summary: string;
  briefText: string;
  expiresAt: string;
};

const SHARE_TTL_MS = 30 * 24 * 60 * 60 * 1000;
let client: Client | undefined;
let schemaReady: Promise<void> | undefined;

export function getSessionId(request: Request): string {
  const cookie = request.headers.get("cookie")
    ?.split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${SESSION_COOKIE}=`));
  const value = cookie?.slice(SESSION_COOKIE.length + 1);
  return value && /^[a-f0-9]{64}$/.test(value) ? value : randomBytes(32).toString("hex");
}

export function attachSessionCookie(response: NextResponse, sessionId: string, request: Request): void {
  const forwardedProtocol = request.headers.get("x-forwarded-proto")?.split(",")[0].trim();
  response.cookies.set(SESSION_COOKIE, sessionId, {
    httpOnly: true,
    sameSite: "lax",
    secure: new URL(request.url).protocol === "https:" || forwardedProtocol === "https",
    path: "/",
    maxAge: 60 * 60 * 24 * 365,
  });
}

export function storageProvider(): StorageProvider {
  if (process.env.TURSO_DATABASE_URL) return "turso";
  return process.env.VERCEL === "1" ? "unconfigured" : "local";
}

function getClient(): Client {
  if (client) return client;

  const url = process.env.TURSO_DATABASE_URL?.trim();
  const authToken = process.env.TURSO_AUTH_TOKEN?.trim();
  if (Boolean(url) !== Boolean(authToken)) {
    throw new Error("Set both TURSO_DATABASE_URL and TURSO_AUTH_TOKEN to use Turso.");
  }

  if (url && authToken) {
    client = createClient({ url, authToken });
  } else {
    if (process.env.VERCEL === "1") {
      throw new Error("Configure TURSO_DATABASE_URL and TURSO_AUTH_TOKEN in Vercel before using saved briefs.");
    }
    mkdirSync(join(process.cwd(), "data"), { recursive: true });
    client = createClient({ url: "file:./data/briefready.db" });
  }
  return client;
}

async function getDatabase(): Promise<Client> {
  const database = getClient();
  if (!schemaReady) {
    schemaReady = database.batch([
      `CREATE TABLE IF NOT EXISTS brief_analyses (
        id TEXT PRIMARY KEY NOT NULL,
        session_id TEXT NOT NULL,
        request_text TEXT NOT NULL,
        summary TEXT NOT NULL,
        mode TEXT NOT NULL CHECK (mode IN ('gemini', 'demo')),
        analysis_json TEXT NOT NULL,
        brief_text TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      )`,
      "CREATE INDEX IF NOT EXISTS brief_analyses_session_created ON brief_analyses(session_id, created_at DESC)",
      `CREATE TABLE IF NOT EXISTS brief_shares (
        token_hash TEXT PRIMARY KEY NOT NULL,
        analysis_id TEXT NOT NULL,
        session_id TEXT NOT NULL,
        expires_at TEXT NOT NULL,
        created_at TEXT NOT NULL
      )`,
      "CREATE INDEX IF NOT EXISTS brief_shares_analysis ON brief_shares(session_id, analysis_id)",
      `CREATE TABLE IF NOT EXISTS analysis_rate_limits (
        rate_key TEXT PRIMARY KEY NOT NULL,
        window_started_at INTEGER NOT NULL,
        request_count INTEGER NOT NULL
      )`,
    ], "write").then(() => undefined).catch((error: unknown) => {
      schemaReady = undefined;
      throw error;
    });
  }
  await schemaReady;
  return database;
}

export async function consumeAnalysisRateLimit(
  identity: string,
  now = Date.now(),
): Promise<{ allowed: boolean; retryAfterSeconds: number }> {
  const database = await getDatabase();
  const rateKey = createHash("sha256").update(identity).digest("hex");
  const windowStartThreshold = now - ANALYSIS_RATE_WINDOW_MS;
  const results = await database.batch([
    {
      sql: "DELETE FROM analysis_rate_limits WHERE window_started_at < ?",
      args: [now - 24 * 60 * 60 * 1000],
    },
    {
      sql: `INSERT INTO analysis_rate_limits (rate_key, window_started_at, request_count)
        VALUES (?, ?, 1)
        ON CONFLICT(rate_key) DO UPDATE SET
          window_started_at = CASE
            WHEN analysis_rate_limits.window_started_at <= ? THEN excluded.window_started_at
            ELSE analysis_rate_limits.window_started_at
          END,
          request_count = CASE
            WHEN analysis_rate_limits.window_started_at <= ? THEN 1
            ELSE analysis_rate_limits.request_count + 1
          END
        RETURNING window_started_at, request_count`,
      args: [rateKey, now, windowStartThreshold, windowStartThreshold],
    },
  ], "write");
  const row = results[1].rows[0];
  if (!row || typeof row.window_started_at !== "number" || typeof row.request_count !== "number") {
    throw new Error("Could not read the analysis rate-limit state.");
  }
  const retryAfterSeconds = Math.max(
    1,
    Math.ceil((row.window_started_at + ANALYSIS_RATE_WINDOW_MS - now) / 1000),
  );
  return { allowed: row.request_count <= ANALYSIS_RATE_LIMIT, retryAfterSeconds };
}

function value(row: Row, key: string): string {
  const item = row[key];
  if (typeof item !== "string") throw new Error(`Invalid stored analysis field: ${key}`);
  return item;
}

function mode(row: Row): HistoryEntry["mode"] {
  const storedMode = value(row, "mode");
  if (storedMode !== "gemini" && storedMode !== "demo") {
    throw new Error("Invalid stored analysis mode.");
  }
  return storedMode;
}

export async function saveAnalysis(
  sessionId: string,
  requestText: string,
  analysis: AnalysisResult,
): Promise<SavedAnalysis> {
  const database = await getDatabase();
  const id = randomUUID();
  const timestamp = new Date().toISOString();
  const briefText = buildBrief(analysis);

  await database.execute({
    sql: `INSERT INTO brief_analyses
      (id, session_id, request_text, summary, mode, analysis_json, brief_text, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    args: [id, sessionId, requestText, analysis.summary, analysis.mode, JSON.stringify(analysis), briefText, timestamp, timestamp],
  });

  return {
    id,
    preview: requestText.slice(0, 180),
    summary: analysis.summary,
    mode: analysis.mode,
    createdAt: timestamp,
    updatedAt: timestamp,
    requestText,
    analysis,
    briefText,
  };
}

export async function listAnalyses(sessionId: string): Promise<HistoryEntry[]> {
  const database = await getDatabase();
  const result = await database.execute({
    sql: `SELECT id, substr(request_text, 1, 180) AS preview, summary, mode, created_at, updated_at
      FROM brief_analyses WHERE session_id = ? ORDER BY created_at DESC`,
    args: [sessionId],
  });

  return result.rows.map((row) => ({
    id: value(row, "id"),
    preview: value(row, "preview"),
    summary: value(row, "summary"),
    mode: mode(row),
    createdAt: value(row, "created_at"),
    updatedAt: value(row, "updated_at"),
  }));
}

export async function getAnalysis(sessionId: string, id: string): Promise<SavedAnalysis | null> {
  const database = await getDatabase();
  const result = await database.execute({
    sql: `SELECT id, request_text, summary, mode, analysis_json, brief_text, created_at, updated_at
      FROM brief_analyses WHERE session_id = ? AND id = ?`,
    args: [sessionId, id],
  });
  const row = result.rows[0];
  if (!row) return null;

  const requestText = value(row, "request_text");
  const analysis = AnalysisResultSchema.parse(JSON.parse(value(row, "analysis_json")));
  return {
    id: value(row, "id"),
    preview: requestText.slice(0, 180),
    summary: value(row, "summary"),
    mode: mode(row),
    createdAt: value(row, "created_at"),
    updatedAt: value(row, "updated_at"),
    requestText,
    analysis,
    briefText: value(row, "brief_text"),
  };
}

export async function updateBrief(
  sessionId: string,
  id: string,
  briefText: string,
): Promise<boolean> {
  const database = await getDatabase();
  const result = await database.execute({
    sql: "UPDATE brief_analyses SET brief_text = ?, updated_at = ? WHERE session_id = ? AND id = ?",
    args: [briefText, new Date().toISOString(), sessionId, id],
  });
  return result.rowsAffected > 0;
}

export async function deleteAnalysis(sessionId: string, id: string): Promise<boolean> {
  const database = await getDatabase();
  const results = await database.batch([
    {
      sql: "DELETE FROM brief_shares WHERE session_id = ? AND analysis_id = ?",
      args: [sessionId, id],
    },
    {
      sql: "DELETE FROM brief_analyses WHERE session_id = ? AND id = ?",
      args: [sessionId, id],
    },
  ], "write");
  return results[1].rowsAffected > 0;
}

function hashShareToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export async function createShare(
  sessionId: string,
  analysisId: string,
): Promise<{ token: string; expiresAt: string } | null> {
  const database = await getDatabase();
  const owned = await database.execute({
    sql: "SELECT id FROM brief_analyses WHERE session_id = ? AND id = ?",
    args: [sessionId, analysisId],
  });
  if (!owned.rows.length) return null;

  const token = randomBytes(32).toString("hex");
  const timestamp = new Date();
  const expiresAt = new Date(timestamp.getTime() + SHARE_TTL_MS).toISOString();
  await database.batch([
    {
      sql: "DELETE FROM brief_shares WHERE session_id = ? AND analysis_id = ?",
      args: [sessionId, analysisId],
    },
    {
      sql: `INSERT INTO brief_shares (token_hash, analysis_id, session_id, expires_at, created_at)
        VALUES (?, ?, ?, ?, ?)`,
      args: [hashShareToken(token), analysisId, sessionId, expiresAt, timestamp.toISOString()],
    },
  ], "write");
  return { token, expiresAt };
}

export async function revokeShare(sessionId: string, analysisId: string): Promise<boolean> {
  const database = await getDatabase();
  const owned = await database.execute({
    sql: "SELECT id FROM brief_analyses WHERE session_id = ? AND id = ?",
    args: [sessionId, analysisId],
  });
  if (!owned.rows.length) return false;
  await database.execute({
    sql: "DELETE FROM brief_shares WHERE session_id = ? AND analysis_id = ?",
    args: [sessionId, analysisId],
  });
  return true;
}

export async function getSharedBrief(token: string): Promise<SharedBrief | null> {
  if (!/^[a-f0-9]{64}$/.test(token)) return null;
  const database = await getDatabase();
  const result = await database.execute({
    sql: `SELECT a.summary, a.brief_text, s.expires_at
      FROM brief_shares s
      JOIN brief_analyses a ON a.id = s.analysis_id AND a.session_id = s.session_id
      WHERE s.token_hash = ?`,
    args: [hashShareToken(token)],
  });
  const row = result.rows[0];
  if (!row) return null;
  const expiresAt = value(row, "expires_at");
  if (Date.parse(expiresAt) <= Date.now()) return null;
  return {
    summary: value(row, "summary"),
    briefText: value(row, "brief_text"),
    expiresAt,
  };
}
