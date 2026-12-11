import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { getSharedBrief } from "@/lib/storage";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Shared project brief | BriefReady",
  robots: { index: false, follow: false },
};

export default async function SharedBriefPage({ params }: { params: { token: string } }) {
  const shared = await getSharedBrief(params.token);
  if (!shared) notFound();

  return (
    <main className="shared-shell">
      <header className="shared-header">
        <a className="brand" href="/" aria-label="BriefReady home">
          <span className="brand-mark">B</span>
          <span>Brief<span className="brand-accent">Ready</span></span>
        </a>
        <span className="shared-badge">Shared brief</span>
      </header>
      <article className="shared-card">
        <p className="eyebrow"><span className="eyebrow-dot" /> Project brief</p>
        <h1>{shared.summary || "Project brief"}</h1>
        <p className="shared-expiry">
          This unlisted link is available until {new Date(shared.expiresAt).toLocaleDateString()}.
        </p>
        <pre className="shared-document">{shared.briefText}</pre>
        <p className="shared-notice">This page is viewable by anyone with the link. Ask the owner to revoke it if it was shared by mistake.</p>
      </article>
    </main>
  );
}
