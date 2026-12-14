import { NextResponse } from "next/server";
import { createBriefDocx } from "@/lib/docx";

export const runtime = "nodejs";

export async function POST(req: Request) {
  let body: { briefText?: unknown };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Request body must be valid JSON." }, { status: 400 });
  }
  if (typeof body?.briefText !== "string" || !body.briefText.trim()) {
    return NextResponse.json({ error: "A non-empty brief is required." }, { status: 400 });
  }
  if (body.briefText.length > 100_000) {
    return NextResponse.json({ error: "Brief is too long to export." }, { status: 400 });
  }

  try {
    const file = await createBriefDocx(body.briefText);
    return new NextResponse(new Uint8Array(file), {
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        "Content-Disposition": 'attachment; filename="briefready-brief.docx"',
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    console.error("Could not export BriefReady brief as DOCX", error);
    return NextResponse.json({ error: "Could not create the Word document. Please try again." }, { status: 500 });
  }
}
