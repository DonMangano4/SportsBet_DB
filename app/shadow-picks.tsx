"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { solidityTierStats } from "@/lib/leg-stats";
import { shadowToLeg, type ShadowRow } from "@/lib/shadow-picks";
import LegReliability from "./leg-reliability";

type Scope = "shortlist" | "digest" | "all";
type ImportResult = { inserted: number; alreadyKnown: number; rejected?: unknown[]; error?: string };

async function readJson<T>(response: Response): Promise<T | null> {
  try { return (await response.json()) as T; } catch { return null; }
}
const SETTLE: Array<{ status: "won" | "lost" | "void"; label: string; aria: string }> = [
  { status: "won", label: "✓", aria: "Marquer gagné" },
  { status: "lost", label: "×", aria: "Marquer perdu" },
  { status: "void", label: "—", aria: "Marquer exclu (annulé, reporté)" },
];
const MAX_PENDING_SHOWN = 40;
const buttonStyle = { minWidth: 38, minHeight: 34, border: "1px solid rgba(255,255,255,.18)", background: "rgba(255,255,255,.05)", color: "inherit", borderRadius: 8, cursor: "pointer" } as const;

export default function ShadowPicks() {
  const [rows, setRows] = useState<ShadowRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [importText, setImportText] = useState("");
  const [scope, setScope] = useState<Scope>("shortlist");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const response = await fetch("/api/shadow-picks");
      if (!response.ok) throw new Error((await readJson<{ error?: string }>(response))?.error ?? `Erreur ${response.status}`);
      setRows((await readJson<ShadowRow[]>(response)) ?? []);
      setError("");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Chargement impossible");
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const scoped = useMemo(() => (scope === "all" ? rows : rows.filter((row) => row.source === scope)), [rows, scope]);
  const tiers = useMemo(() => solidityTierStats(rows.filter((row) => row.source === "digest").map(shadowToLeg)), [rows]);
  const pending = useMemo(() => scoped.filter((row) => row.status === "pending").sort((a, b) => a.pick_date.localeCompare(b.pick_date) || a.id - b.id), [scoped]);
  const settledCount = scoped.filter((row) => row.status === "won" || row.status === "lost").length;
  const legTickets = useMemo(() => [{ status: "pending", selections: scoped.map(shadowToLeg) }], [scoped]);

  async function importPicks() {
    setMessage(""); setError("");
    let body: unknown;
    try { body = JSON.parse(importText); } catch { return setError("Ce texte n’est pas du JSON valide."); }
    setBusy(true);
    try {
      const response = await fetch("/api/shadow-picks", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
      const data = await readJson<ImportResult>(response);
      if (!response.ok || !data) throw new Error(data?.error ?? `Erreur ${response.status}`);
      const rejected = Array.isArray(data.rejected) ? data.rejected.length : 0;
      setMessage(`${data.inserted} ajouté${data.inserted > 1 ? "s" : ""}, ${data.alreadyKnown} déjà connu${data.alreadyKnown > 1 ? "s" : ""}${rejected ? `, ${rejected} rejeté${rejected > 1 ? "s" : ""}` : ""}.`);
      setImportText("");
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Import impossible");
    } finally {
      setBusy(false);
    }
  }

  async function settle(id: number, status: "won" | "lost" | "void") {
    const previous = rows;
    setRows((current) => current.map((row) => (row.id === id ? { ...row, status } : row)));
    const response = await fetch(`/api/shadow-picks/${id}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ status }) });
    if (!response.ok) { setRows(previous); setError("Le résultat n’a pas pu être enregistré."); }
  }

  return (
    <>
      <section className="glass-card stats-card" aria-labelledby="shadow-title">
        <div className="section-head"><div><span className="eyebrow">PAPER TRADING · ADMIN</span><h2 id="shadow-title">Picks suivis sans être joués</h2></div>
          <label style={{ fontSize: 12 }}>Périmètre{" "}
            <select value={scope} onChange={(event) => setScope(event.target.value as Scope)}>
              <option value="shortlist">Shortlist du jour</option><option value="digest">Digest du matin (solidité)</option><option value="all">Tout (shortlist, digest, scan)</option>
            </select>
          </label>
        </div>
        <p className="stat-note" style={{ fontSize: 13, color: "var(--muted)", marginTop: 14 }}>
          {loading ? "Chargement…" : `${scoped.length} picks suivis · ${settledCount} réglés · ${pending.length} en attente.`} Cible : au moins 30 jambes réglées par marché avant toute conclusion.
        </p>
        {error && <p role="alert" style={{ color: "#df6268", fontSize: 13 }}>{error}</p>}
        {message && <p role="status" style={{ color: "#58c989", fontSize: 13 }}>{message}</p>}

        <details style={{ marginTop: 12 }}>
          <summary style={{ cursor: "pointer" }}>Importer le fichier shadow-picks.json du scan</summary>
          <p className="stat-note">Télécharge l’artefact du workflow « PropLine A/B scan », ouvre <code>shadow-picks.json</code> et colle son contenu ici. Un second import du même jour n’ajoute aucun doublon.</p>
          <input type="file" accept="application/json,.json" aria-label="Choisir le fichier shadow-picks.json" onChange={async (event) => { const file = event.target.files?.[0]; if (file) setImportText(await file.text()); }} />
          <textarea value={importText} onChange={(event) => setImportText(event.target.value)} aria-label="Contenu JSON à importer" rows={5} style={{ width: "100%", marginTop: 8 }} placeholder='{"date":"2026-12-03","picks":[…]}' />
          <button className="primary" disabled={busy || !importText.trim()} onClick={importPicks} style={{ marginTop: 8 }}>{busy ? "Import…" : "Importer"}</button>
        </details>

        {pending.length > 0 && (
          <div style={{ marginTop: 18 }}>
            <strong style={{ fontSize: 13 }}>À régler ({pending.length}{pending.length > MAX_PENDING_SHOWN ? `, les ${MAX_PENDING_SHOWN} plus anciens affichés` : ""})</strong>
            {pending.slice(0, MAX_PENDING_SHOWN).map((row) => (
              <div key={row.id} style={{ display: "grid", gridTemplateColumns: "1fr auto", gap: 10, alignItems: "center", padding: "10px 0", borderBottom: "1px solid rgba(255,255,255,.06)" }}>
                <div><strong style={{ fontSize: 13 }}>{row.selection_label}</strong>
                  <small style={{ display: "block", color: "var(--muted)", fontSize: 11 }}>{row.pick_date} · {row.event_name} · cote {row.odds.toFixed(2)}{row.source === "scan" ? " · scan" : ""}</small></div>
                <div style={{ display: "flex", gap: 6 }}>
                  {SETTLE.map((option) => <button key={option.status} style={buttonStyle} aria-label={`${option.aria} : ${row.selection_label}`} onClick={() => settle(row.id, option.status)}>{option.label}</button>)}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
      {tiers.length > 0 && (
        <section className="glass-card stats-card" aria-labelledby="solidity-title">
          <div className="section-head"><div><span className="eyebrow">CALIBRATION · DIGEST</span><h2 id="solidity-title">Le score de solidité dit-il vrai ?</h2></div></div>
          <p className="stat-note" style={{ fontSize: 13, color: "var(--muted)", marginTop: 14 }}>
            Chaque matin, toutes les jambes analysées du digest sont enregistrées puis réglées avec les résultats. Si le score est fiable, les jambes « Solide » doivent passer plus souvent que les « Fragile ».
          </p>
          <div className="stat-table">
            <div className="stat-row head" style={{ gridTemplateColumns: "1.6fr .6fr .8fr .9fr .9fr" }}><span>Palier</span><span>Jambes</span><span>Réel</span><span>Modèle</span><span>Implicite</span></div>
            {tiers.map((row) => (
              <div className="stat-row" style={{ gridTemplateColumns: "1.6fr .6fr .8fr .9fr .9fr" }} key={row.family}>
                <span>{row.family}</span><span>{row.legs}</span><span>{(row.hitRate * 100).toFixed(0)} %</span>
                <span>{row.modelAverage == null ? "n/d" : `${(row.modelAverage * 100).toFixed(0)} %`}</span><span>{(row.impliedRate * 100).toFixed(0)} %</span>
              </div>
            ))}
          </div>
          <p className="stat-note">En dessous de 30 jambes par palier, la différence reste compatible avec le hasard.</p>
        </section>
      )}
      <LegReliability tickets={legTickets} eyebrow="PAPER TRADING" title="Résultats des picks suivis" showStreak={false} />
    </>
  );
}
