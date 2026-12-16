"use client";

import { useEffect, useMemo, useState } from "react";
import type { AnalysisLanguage, AnalysisResult, ReviewItem } from "@/lib/schema";
import { buildBrief, buildChecklist } from "@/lib/brief";

const SAMPLE = `Hi, I need a modern website for my shop. It should be simple and fast, ASAP. Add an online payment option. Budget is around 20k. Customers should be able to see our product catalogue.`;
type Tab = "confirmed" | "unclear" | "missing";
type SavedBriefSummary = {
  id: string;
  preview: string;
  summary: string;
  mode: "gemini" | "demo";
  createdAt: string;
  updatedAt: string;
};

function formatSavedAt(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? "Saved date unavailable"
    : date.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
}

function ActionButton({
  children,
  onClick,
  variant = "secondary",
  disabled = false,
}: {
  children: React.ReactNode;
  onClick: () => void;
  variant?: "primary" | "secondary" | "quiet";
  disabled?: boolean;
}) {
  return (
    <button className={`button button-${variant}`} onClick={onClick} disabled={disabled}>
      {children}
    </button>
  );
}

function Original({
  text,
  items,
  active,
  onPick,
}: {
  text: string;
  items: ReviewItem[];
  active: string | null;
  onPick: (id: string) => void;
}) {
  const spans = items
    .filter((item) => item.verified && item.start !== undefined && item.status !== "missing")
    .sort((a, b) => a.start! - b.start!);
  const output: React.ReactNode[] = [];
  let position = 0;

  for (const item of spans) {
    if (item.start! < position) continue;
    output.push(text.slice(position, item.start));
    output.push(
      <button
        type="button"
        key={item.id}
        onClick={() => onPick(item.id)}
        className={`source-mark source-mark-${item.status}${active === item.id ? " is-active" : ""}`}
        aria-label={`${item.status} item: ${item.text}`}
      >
        {text.slice(item.start, item.end)}
      </button>,
    );
    position = item.end!;
  }
  output.push(text.slice(position));

  return <p className="source-text">{output}</p>;
}

export default function Home() {
  const [text, setText] = useState("");
  const [language, setLanguage] = useState<AnalysisLanguage>("auto");
  const [res, setRes] = useState<AnalysisResult | null>(null);
  const [src, setSrc] = useState("");
  const [brief, setBrief] = useState("");
  const [tab, setTab] = useState<Tab>("confirmed");
  const [active, setActive] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [history, setHistory] = useState<SavedBriefSummary[]>([]);
  const [historyLoading, setHistoryLoading] = useState(true);
  const [historyBusy, setHistoryBusy] = useState<string | null>(null);
  const [historyError, setHistoryError] = useState("");
  const [storage, setStorage] = useState<"local" | "turso" | "unconfigured">("local");
  const [currentId, setCurrentId] = useState<string | null>(null);
  const [briefSaveState, setBriefSaveState] = useState<"saved" | "unsaved" | "saving" | "error">("saved");
  const [shareUrl, setShareUrl] = useState("");
  const [shareExpiresAt, setShareExpiresAt] = useState("");
  const [shareBusy, setShareBusy] = useState(false);
  const [shareError, setShareError] = useState("");
  const [docxBusy, setDocxBusy] = useState(false);
  const [actionNotice, setActionNotice] = useState("");

  useEffect(() => {
    let active = true;
    async function loadHistory() {
      try {
        const response = await fetch("/api/history");
        const data = await response.json();
        if (!response.ok) {
          if (data.storage === "unconfigured") setStorage("unconfigured");
          throw new Error(data.error || "Could not load saved briefs.");
        }
        if (active) {
          setHistory(data.records);
          setStorage(data.storage);
        }
      } catch (error) {
        if (active) setHistoryError(error instanceof Error ? error.message : "Could not load saved briefs.");
      } finally {
        if (active) setHistoryLoading(false);
      }
    }
    void loadHistory();
    return () => { active = false; };
  }, []);

  async function analyse() {
    if ((briefSaveState === "unsaved" || briefSaveState === "error") && !window.confirm("Your brief has unsaved edits. Continue and replace it with a new analysis?")) return;
    setBusy(true);
    setErr("");
    try {
      const response = await fetch("/api/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text, language }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Analysis failed.");
      if (typeof data.id !== "string" || typeof data.createdAt !== "string") {
        throw new Error("The analysis completed, but no saved brief was returned.");
      }
      setRes(data);
      setSrc(text);
      setBrief(buildBrief(data));
      setCurrentId(data.id);
      setBriefSaveState("saved");
      setShareUrl("");
      setShareExpiresAt("");
      setShareError("");
      setActionNotice("");
      setActive(null);
      setTab("confirmed");
      setHistory((previous) => [{
        id: data.id,
        preview: text.trim().slice(0, 180),
        summary: data.summary,
        mode: data.mode,
        createdAt: data.createdAt,
        updatedAt: data.createdAt,
      }, ...previous.filter((item) => item.id !== data.id)].slice(0, 50));
    } catch (error) {
      setErr(error instanceof Error ? error.message : "Something went wrong.");
    } finally {
      setBusy(false);
    }
  }

  async function copy(textToCopy: string) {
    try {
      await navigator.clipboard.writeText(textToCopy);
      setActionNotice("Copied to clipboard.");
    } catch {
      setActionNotice("Could not access the clipboard. Select and copy the text manually.");
    }
  }

  async function exportDocx() {
    setDocxBusy(true);
    setActionNotice("");
    try {
      const response = await fetch("/api/export/docx", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ briefText: brief }),
      });
      if (!response.ok) {
        const data = await response.json();
        throw new Error(data.error || "Could not export the Word document.");
      }
      const file = await response.blob();
      const url = URL.createObjectURL(file);
      const link = document.createElement("a");
      link.href = url;
      link.download = "briefready-brief.docx";
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      setActionNotice("Word document downloaded.");
    } catch (error) {
      setActionNotice(error instanceof Error ? error.message : "Could not export the Word document.");
    } finally {
      setDocxBusy(false);
    }
  }

  function clearWorkspace() {
    if ((briefSaveState === "unsaved" || briefSaveState === "error") && !window.confirm("Discard your unsaved brief edits?")) return;
    setText("");
    setRes(null);
    setSrc("");
    setBrief("");
    setCurrentId(null);
    setErr("");
    setHistoryError("");
    setBriefSaveState("saved");
    setShareUrl("");
    setShareExpiresAt("");
    setShareError("");
    setActionNotice("");
    setActive(null);
    setTab("confirmed");
  }

  async function openSavedBrief(id: string) {
    if ((briefSaveState === "unsaved" || briefSaveState === "error") && !window.confirm("Discard your unsaved brief edits and open another saved brief?")) return;
    setHistoryBusy(id);
    setHistoryError("");
    try {
      const response = await fetch(`/api/history?id=${encodeURIComponent(id)}`);
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not open this saved brief.");
      const record = data.record;
      setText(record.requestText);
      setSrc(record.requestText);
      setRes(record.analysis);
      setBrief(record.briefText);
      setCurrentId(record.id);
      setBriefSaveState("saved");
      setShareUrl("");
      setShareExpiresAt("");
      setShareError("");
      setActionNotice("");
      setActive(null);
      setTab("confirmed");
      window.setTimeout(() => document.getElementById("results")?.scrollIntoView({ behavior: "smooth" }), 0);
    } catch (error) {
      setHistoryError(error instanceof Error ? error.message : "Could not open this saved brief.");
    } finally {
      setHistoryBusy(null);
    }
  }

  async function saveBrief() {
    if (!currentId) return;
    setBriefSaveState("saving");
    setHistoryError("");
    try {
      const response = await fetch(`/api/history?id=${encodeURIComponent(currentId)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ briefText: brief }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not save your edits.");
      const updatedAt = new Date().toISOString();
      setHistory((previous) => previous.map((item) => item.id === currentId ? { ...item, updatedAt } : item));
      setBriefSaveState("saved");
    } catch (error) {
      setBriefSaveState("error");
      setHistoryError(error instanceof Error ? error.message : "Could not save your edits.");
    }
  }

  async function createShareLink() {
    if (!currentId || briefSaveState !== "saved") return;
    setShareBusy(true);
    setShareError("");
    try {
      const response = await fetch("/api/history/share", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ analysisId: currentId }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not create a share link.");
      setShareUrl(data.shareUrl);
      setShareExpiresAt(data.expiresAt);
    } catch (error) {
      setShareError(error instanceof Error ? error.message : "Could not create a share link.");
    } finally {
      setShareBusy(false);
    }
  }

  async function revokeShareLink() {
    if (!currentId) return;
    setShareBusy(true);
    setShareError("");
    try {
      const response = await fetch("/api/history/share", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ analysisId: currentId }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not revoke the share link.");
      setShareUrl("");
      setShareExpiresAt("");
    } catch (error) {
      setShareError(error instanceof Error ? error.message : "Could not revoke the share link.");
    } finally {
      setShareBusy(false);
    }
  }

  async function copyShareLink() {
    try {
      await navigator.clipboard.writeText(shareUrl);
    } catch {
      setShareError("Could not copy the link. Select and copy it from the field.");
    }
  }

  async function removeSavedBrief(id: string) {
    const discardsEdits = currentId === id && (briefSaveState === "unsaved" || briefSaveState === "error");
    const message = discardsEdits
      ? "Delete this saved brief and discard its unsaved edits? This cannot be undone."
      : "Delete this saved brief? This cannot be undone.";
    if (!window.confirm(message)) return;
    setHistoryBusy(id);
    setHistoryError("");
    try {
      const response = await fetch(`/api/history?id=${encodeURIComponent(id)}`, { method: "DELETE" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not delete this saved brief.");
      setHistory((previous) => previous.filter((item) => item.id !== id));
      if (currentId === id) {
        setCurrentId(null);
        setRes(null);
        setSrc("");
        setBrief("");
        setShareUrl("");
        setShareExpiresAt("");
        setShareError("");
        setBriefSaveState("saved");
        setActionNotice("");
      }
    } catch (error) {
      setHistoryError(error instanceof Error ? error.message : "Could not delete this saved brief.");
    } finally {
      setHistoryBusy(null);
    }
  }

  const counts = useMemo(
    () => ({
      confirmed: res?.items.filter((item) => item.status === "confirmed").length ?? 0,
      unclear: res?.items.filter((item) => item.status === "unclear").length ?? 0,
      missing: res?.items.filter((item) => item.status === "missing").length ?? 0,
    }),
    [res],
  );
  const questions = res?.questions ?? [];
  const checklist = res ? buildChecklist(res) : [];
  const vagueTerms = res ? [...new Set(res.vague.map((hit) => hit.term.toLowerCase()))] : [];

  return (
    <div className="site-shell">
      <header className="site-header">
        <a className="brand" href="#" aria-label="BriefReady home">
          <span className="brand-mark">B</span>
          <span>Brief<span className="brand-accent">Ready</span></span>
        </a>
        <nav className="header-nav" aria-label="Main navigation">
          <a href="#how-it-works">How it works</a>
          <a href="#analyzer">Analyzer</a>
          <a className="button button-primary header-cta" href="#analyzer">Start a brief <span aria-hidden="true">↗</span></a>
        </nav>
      </header>

      <main>
        <section className="hero page-width" id="how-it-works">
          <div className="hero-copy">
            <p className="eyebrow"><span className="eyebrow-dot" /> Evidence-first project intelligence</p>
            <h1>Make every project request <span className="headline-accent">crystal clear.</span></h1>
            <p className="hero-description">
              Turn a client message into a verified brief. See what is confirmed, what needs clarification,
              and what is still missing.
            </p>
            <div className="hero-actions">
              <a className="button button-primary" href="#analyzer">Build my brief <span aria-hidden="true">↘</span></a>
              <a className="button button-secondary" href="#results">Explore the workflow <span aria-hidden="true">→</span></a>
            </div>
            <div className="value-points" aria-label="BriefReady benefits">
              <div><span className="value-number">01</span><span>Evidence backed</span></div>
              <div><span className="value-number">02</span><span>Easy to edit</span></div>
              <div><span className="value-number">03</span><span>Ready to share</span></div>
            </div>
          </div>

          <aside className="hero-preview" aria-label="BriefReady analysis preview">
            <div className="preview-topline">
              <span className="preview-icon" aria-hidden="true">✳</span>
              <span>From message to brief</span>
              <span className="preview-live"><i /> Live</span>
            </div>
            <div className="preview-quote">
              “I need a <span className="quote-vague">modern</span> website, with online payments by June 30.”
            </div>
            <div className="preview-divider" />
            <div className="preview-item">
              <span className="status-dot status-confirmed" />
              <span><b>Online payments</b><small>Confirmed · source linked</small></span>
              <span className="preview-check" aria-hidden="true">✓</span>
            </div>
            <div className="preview-item">
              <span className="status-dot status-unclear" />
              <span><b>“Modern” design</b><small>Unclear · needs an example</small></span>
              <span className="preview-question" aria-hidden="true">?</span>
            </div>
            <div className="preview-item">
              <span className="status-dot status-missing" />
              <span><b>Target audience</b><small>Missing · add to questions</small></span>
              <span className="preview-plus" aria-hidden="true">+</span>
            </div>
            <div className="preview-foot">
              <span className="preview-sparkle" aria-hidden="true">✦</span>
              Every detail stays tied to the original request.
            </div>
          </aside>
        </section>

        <section className="workspace page-width" id="analyzer">
          <div className="section-heading">
            <div>
              <p className="eyebrow"><span className="eyebrow-dot" /> Your workspace</p>
              <h2>Start with the <span className="headline-accent">client’s words.</span></h2>
            </div>
            <p className="section-aside">Paste a chat or email. We’ll keep the original wording close to every finding.</p>
          </div>

          <div className="request-card">
            <div className="request-card-heading">
              <label htmlFor="req"><span className="field-icon" aria-hidden="true">↳</span> Project request</label>
              <div className="request-heading-tools">
                <label className="language-control" htmlFor="analysis-language">
                  Output language
                  <select
                    id="analysis-language"
                    value={language}
                    onChange={(event) => {
                      const selected = event.target.value;
                      if (selected === "auto" || selected === "en" || selected === "hi" || selected === "mr") {
                        setLanguage(selected);
                      }
                    }}
                  >
                    <option value="auto">Match request</option>
                    <option value="en">English</option>
                    <option value="hi">Hindi</option>
                    <option value="mr">Marathi</option>
                  </select>
                </label>
                <span className="privacy-chip"><span /> Private by design</span>
              </div>
            </div>
            <textarea
              id="req"
              value={text}
              onChange={(event) => setText(event.target.value)}
              rows={7}
              maxLength={8000}
              placeholder="Paste the client’s request here. Include their exact wording for the clearest evidence..."
              className="request-input"
            />
            <div className="request-footer">
              <div className="request-actions">
                <ActionButton onClick={analyse} disabled={busy || briefSaveState === "saving" || text.trim().length < 20} variant="primary">
                  {busy ? <><span className="button-spinner" /> Analysing request…</> : <>Analyse request <span aria-hidden="true">→</span></>}
                </ActionButton>
                <ActionButton onClick={() => setText(SAMPLE)} disabled={busy}>Use sample</ActionButton>
                <ActionButton onClick={clearWorkspace} disabled={busy || docxBusy || shareBusy || historyBusy !== null || briefSaveState === "saving"} variant="quiet">Clear</ActionButton>
              </div>
              <span className="character-count">{text.length.toLocaleString()}/8,000 characters</span>
            </div>
            {err && <p role="alert" className="notice notice-error"><span aria-hidden="true">!</span>{err}</p>}
          </div>
          <p className="privacy-note">Requests, analysis results and edited briefs are saved in your database and scoped to this browser. Delete saved briefs anytime.</p>
        </section>

        <section className="history page-width" aria-labelledby="history-title">
          <div className="history-heading">
            <div>
              <p className="eyebrow"><span className="eyebrow-dot" /> Your workspace</p>
              <h2 id="history-title">Saved <span className="headline-accent">briefs.</span></h2>
            </div>
            <span className={`storage-chip${storage === "unconfigured" ? " storage-chip-warning" : ""}`}>
              <span className="storage-chip-dot" />
              {storage === "turso" ? "Turso database" : storage === "local" ? "Local database" : "Turso setup required"}
            </span>
          </div>
          {historyError && <p role="alert" className="notice notice-error history-error">{historyError}</p>}
          {historyLoading ? (
            <p className="history-empty">Loading your saved briefs…</p>
          ) : history.length ? (
            <ul className="history-list">
              {history.map((item) => (
                <li className={`history-entry${currentId === item.id ? " is-current" : ""}`} key={item.id}>
                  <button
                    type="button"
                    className="history-open"
                    onClick={() => openSavedBrief(item.id)}
                    aria-pressed={currentId === item.id}
                    disabled={historyBusy === item.id || briefSaveState === "saving"}
                  >
                    <span className="history-meta">
                      <span>{formatSavedAt(item.updatedAt)}</span>
                      <span className={`history-mode history-mode-${item.mode}`}>{item.mode === "gemini" ? "AI assisted" : "Rule-based"}</span>
                    </span>
                    <span className="history-summary">{item.summary}</span>
                    <span className="history-preview">{item.preview || "Empty request"}</span>
                  </button>
                  <button
                    type="button"
                    className="history-delete"
                    onClick={() => removeSavedBrief(item.id)}
                    disabled={historyBusy === item.id || briefSaveState === "saving"}
                    aria-label={`Delete saved brief from ${formatSavedAt(item.updatedAt)}`}
                  >
                    {historyBusy === item.id ? "Working…" : "Delete"}
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="history-empty">Your saved briefs will appear here after your first analysis.</p>
          )}
        </section>

        {res && (
          <section className="results page-width" id="results" aria-live="polite">
            <div className="results-heading">
              <div>
                <p className="eyebrow"><span className="eyebrow-dot" /> Your first draft</p>
                <h2>Project brief <span className="headline-accent">at a glance.</span></h2>
                <p className="results-summary">{res.summary}</p>
              </div>
              <span className={`mode-chip mode-${res.mode}`}>{res.mode === "gemini" ? "✦ AI assisted" : "● Rule-based analysis"}</span>
            </div>

            {res.warnings.length > 0 && (
              <details className="notice notice-info">
                <summary>Analysis notes <span className="note-count">{res.warnings.length}</span></summary>
                <ul>{res.warnings.map((warning, index) => <li key={index}>{warning}</li>)}</ul>
              </details>
            )}

            <div className="status-overview" aria-label="Analysis totals">
              {(["confirmed", "unclear", "missing"] as Tab[]).map((status) => (
                <button
                  type="button"
                  key={status}
                  className={`status-summary status-summary-${status}`}
                  onClick={() => { setTab(status); document.getElementById("review-items")?.scrollIntoView({ behavior: "smooth", block: "center" }); }}
                >
                  <span className="summary-count">{counts[status]}</span>
                  <span className="summary-label">{status}<small>{status === "confirmed" ? "Ready to go" : status === "unclear" ? "Needs definition" : "Not mentioned"}</small></span>
                  <span className="summary-arrow" aria-hidden="true">↗</span>
                </button>
              ))}
            </div>

            <div className="analysis-grid">
              <article className="panel original-panel">
                <div className="panel-heading">
                  <div><p className="panel-kicker">01 / SOURCE</p><h3>Original request</h3></div>
                  <span className="panel-icon" aria-hidden="true">“ ”</span>
                </div>
                <Original
                  text={src}
                  items={res.items}
                  active={active}
                  onPick={(id) => {
                    setActive(id);
                    const item = res.items.find((candidate) => candidate.id === id);
                    if (item && item.status !== "missing") setTab(item.status);
                  }}
                />
                <div className="source-legend">
                  <span><i className="legend-confirmed" /> Confirmed</span>
                  <span><i className="legend-unclear" /> Unclear</span>
                </div>
                {vagueTerms.length > 0 && (
                  <p className="vague-note"><b>Vague language:</b> {vagueTerms.join(", ")}</p>
                )}
              </article>

              <article className="panel review-panel" id="review-items">
                <div className="panel-heading">
                  <div><p className="panel-kicker">02 / REQUIREMENTS</p><h3>Review the details</h3></div>
                  <span className="panel-icon" aria-hidden="true">↗</span>
                </div>
                <div className="review-tabs" role="tablist" aria-label="Filter requirements by status">
                  {(["confirmed", "unclear", "missing"] as Tab[]).map((status) => (
                    <button
                      type="button"
                      key={status}
                      role="tab"
                      aria-selected={tab === status}
                      onClick={() => setTab(status)}
                      className={`review-tab${tab === status ? " is-selected" : ""}`}
                    >
                      {status}<span>{counts[status]}</span>
                    </button>
                  ))}
                </div>
                <ul className="item-list">
                  {res.items.filter((item) => item.status === tab).map((item) => (
                    <li key={item.id}>
                      <button
                        type="button"
                        onClick={() => setActive(item.id)}
                        className={`requirement-item${active === item.id ? " is-active" : ""}`}
                      >
                        <span className={`item-status item-status-${item.status}`} />
                        <span className="item-content">
                          <span className="item-meta">{item.category}<span>{item.status === "confirmed" ? "Verified" : "To be confirmed"}</span></span>
                          <span className="item-title">{item.text}</span>
                          {item.evidence && <span className="item-evidence">“{item.evidence}”</span>}
                          {item.issue && <span className="item-issue">{item.issue}</span>}
                        </span>
                        <span className="item-arrow" aria-hidden="true">↗</span>
                      </button>
                    </li>
                  ))}
                  {counts[tab] === 0 && <li className="empty-state">Nothing in this category yet.</li>}
                </ul>
                {res.conflicts.length > 0 && (
                  <div className="conflicts">
                    <p className="panel-kicker">POTENTIAL CONFLICTS</p>
                    <ul>{res.conflicts.map((conflict, index) => (
                      <li key={index}>{conflict.description}<small>{conflict.evidence.map((evidence) => `“${evidence.quote}”`).join(" vs ")}</small></li>
                    ))}</ul>
                  </div>
                )}
              </article>
            </div>

            <div className="deliverables-grid">
              <article className="panel brief-panel">
                <div className="panel-heading">
                  <div><p className="panel-kicker">03 / YOUR DOCUMENT</p><h3>Editable project brief</h3></div>
                  <span className="editable-chip">Editable</span>
                </div>
                <div className="document-actions">
                  <span className={`brief-save-status brief-save-status-${briefSaveState}`} role="status">
                    {briefSaveState === "saved" ? "All changes saved" : briefSaveState === "saving" ? "Saving…" : briefSaveState === "error" ? "Save failed" : "Unsaved changes"}
                  </span>
                  <ActionButton
                    onClick={() => { setBrief(buildBrief(res)); setBriefSaveState("unsaved"); }}
                    disabled={briefSaveState === "saving"}
                    variant="quiet"
                  >
                    Reset brief
                  </ActionButton>
                  <ActionButton
                    onClick={saveBrief}
                    disabled={briefSaveState === "saved" || briefSaveState === "saving" || !currentId}
                    variant="secondary"
                  >
                    Save changes
                  </ActionButton>
                  <ActionButton onClick={() => copy(brief)} variant="secondary">Copy brief <span aria-hidden="true">↗</span></ActionButton>
                  <ActionButton onClick={() => window.print()} variant="secondary">Export PDF</ActionButton>
                  <ActionButton onClick={exportDocx} disabled={docxBusy} variant="secondary">
                    {docxBusy ? "Preparing Word file…" : "Export DOCX"}
                  </ActionButton>
                  <ActionButton
                    onClick={createShareLink}
                    disabled={!currentId || briefSaveState !== "saved" || shareBusy}
                    variant="secondary"
                  >
                    {shareBusy && !shareUrl ? "Creating link…" : "Create share link"}
                  </ActionButton>
                </div>
                {actionNotice && <p className="action-notice" role="status">{actionNotice}</p>}
                <div className="share-panel">
                  <p>Share links are unlisted, view-only, and expire after 30 days. Anyone with the link can view the saved brief.</p>
                  {shareUrl && (
                    <div className="share-link-row">
                      <input aria-label="Share link" readOnly value={shareUrl} onFocus={(event) => event.currentTarget.select()} />
                      <ActionButton onClick={copyShareLink} variant="secondary">Copy link</ActionButton>
                      <ActionButton onClick={revokeShareLink} disabled={shareBusy} variant="quiet">Revoke</ActionButton>
                      {shareExpiresAt && <span>Expires {formatSavedAt(shareExpiresAt)}</span>}
                    </div>
                  )}
                  {briefSaveState !== "saved" && <p className="share-hint">Save your latest edits before creating a share link.</p>}
                  {shareError && <p role="alert" className="share-error">{shareError}</p>}
                </div>
                <textarea
                  aria-label="Editable project brief"
                  value={brief}
                  onChange={(event) => { setBrief(event.target.value); setBriefSaveState("unsaved"); }}
                  disabled={briefSaveState === "saving"}
                  rows={15}
                  className="brief-editor"
                />
                <div className="brief-print-content" aria-hidden="true">
                  <h1>Project brief</h1>
                  <p>{res.summary}</p>
                  <pre>{brief}</pre>
                  <h2>Deliverables checklist</h2>
                  <ul>{checklist.map((item, index) => <li key={`${item}-${index}`}>{item}</li>)}</ul>
                </div>
                <div className="checklist-block">
                  <div className="checklist-heading"><h4>Deliverables checklist</h4><span>{checklist.length} items</span></div>
                  <ul className="checklist">
                    {checklist.map((item, index) => (
                      <li key={`${item}-${index}`}><label><input type="checkbox" /><span>{item}</span></label></li>
                    ))}
                    {!checklist.length && <li className="empty-state">Nothing confirmed yet. Review requirements above.</li>}
                  </ul>
                </div>
              </article>

              <article className="panel questions-panel">
                <div className="panel-heading">
                  <div><p className="panel-kicker">04 / NEXT STEPS</p><h3>Questions for your client</h3></div>
                  <span className="panel-icon panel-icon-pink" aria-hidden="true">?</span>
                </div>
                <div className="questions-intro">
                  These are the decisions to confirm before work begins.
                  <button
                    type="button"
                    className="text-action"
                    onClick={() => void copy(questions.map((question, index) => `${index + 1}. ${question.question}`).join("\n"))}
                  >
                    Copy all <span aria-hidden="true">↗</span>
                  </button>
                </div>
                <ol className="question-list">
                  {questions.map((question, index) => (
                    <li key={`${question.itemId ?? "question"}-${index}`}>
                      <span className={`priority priority-${question.priority}`}>{question.priority}</span>
                      <span className="question-number">{String(index + 1).padStart(2, "0")}</span>
                      <p>{question.question}</p>
                    </li>
                  ))}
                  {!questions.length && <li className="empty-state">No questions to ask. Your brief is ready.</li>}
                </ol>
              </article>
            </div>
          </section>
        )}
      </main>

      <footer className="site-footer">
        <div className="footer-inner">
          <a className="brand footer-brand" href="#"><span className="brand-mark">B</span><span>Brief<span className="brand-accent">Ready</span></span></a>
          <p>Clear scope. Better projects. <span>Saved briefs are scoped to this browser and can be deleted anytime.</span></p>
          <span className="footer-credit">Made for teams who build <span aria-hidden="true">✳</span></span>
        </div>
      </footer>
    </div>
  );
}
