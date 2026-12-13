"use client";

import { useState } from "react";
import { Camera, CheckCircle2, RotateCcw, XCircle } from "lucide-react";

type Leg = { team: string; sport: string; league: string; eventName: string; marketType: string; direction: string; line: string; selectionLabel: string; odds: string };
type SelectionRow = { id: number; event_name: string; selection_label: string; odds: number; status: string };
export type CaptureTicket = { id: number; ticket_date: string; title: string; status: string; total_odds: number; stake?: number | null; source: string; selections: SelectionRow[] };
type CalendarRow = { league: string; date: string; home_team: string; away_team: string };

const MARKETS = ["Buts équipe", "Buts match", "Cartons équipe", "Cartons match", "Corners", "Résultat du match", "Les deux équipes marquent", "Handicap sets", "Score exact en sets", "Vainqueur du match", "Bet Builder"];
const STAKE = 50;
const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const num = (v: string) => Number(String(v).replace(",", "."));
const fmt = (v: number) => Number(v).toFixed(2).replace(".", ",");
const euro = (v: number) => `${v >= 0 ? "+" : "−"}${Math.abs(v).toFixed(2).replace(".", ",")} €`;

// Noms français lus sur les captures -> nom utilisé dans le calendrier (ex. « Séville » -> « Sevilla »).
const FR_TEAM_WORDS: Record<string, string> = { seville: "sevilla", valence: "valencia", naples: "napoli" };
const normTeam = (s: string) => norm(s).split(" ").map((w) => FR_TEAM_WORDS[w] ?? w).join(" ");

const splitEvent = (event: string) => event.split(/\s+[–-]\s+/).map((x) => x.trim()).filter(Boolean);
const TEAM_MARKETS = ["Buts équipe", "Cartons équipe"];
const buildLabel = (marketType: string, team: string, direction: string, line: string) => {
  const sign = direction === "Moins de" ? "-" : "+";
  return `${team} ${sign}${line} ${marketType === "Cartons équipe" ? "carton" : "but"}`;
};
const MATCH_MARKETS: Record<string, string> = { "Buts match": "buts", "Cartons match": "cartons", Corners: "corners" };
/** Libellé explicite : « Elche CF +0,5 but » (équipe + marché) ou « Plus de 1,5 buts dans le match » (marché du match entier). */
const matchLabel = (marketType: string, direction: string, line: string) => `${direction === "Moins de" ? "Moins de" : "Plus de"} ${line} ${MATCH_MARKETS[marketType]} dans le match`;
const detectTeam = (event: string, ...texts: string[]) => {
  const hay = normTeam(texts.join(" "));
  return splitEvent(event).find((t) => hay.includes(normTeam(t))) ?? "";
};

/** Championnat + ordre domicile/extérieur d'après le calendrier (la lecture de la capture peut inverser les deux équipes). */
function matchInfo(event: string, date: string, matches: CalendarRow[]): { league: string; eventName: string } {
  const names = splitEvent(event);
  const [a, b] = names.map(normTeam);
  if (!a || !b) return { league: "", eventName: event };
  const t = Date.parse(date);
  const same = (x: string, y: string) => x.includes(y) || y.includes(x);
  for (const m of matches) {
    if (Math.abs(Date.parse(m.date) - t) > 86_400_000) continue;
    const h = normTeam(m.home_team), w = normTeam(m.away_team);
    if (same(h, a) && same(w, b)) return { league: m.league, eventName: `${names[0]} – ${names[1]}` };
    if (same(h, b) && same(w, a)) return { league: m.league, eventName: `${names[1]} – ${names[0]}` };
  }
  return { league: "", eventName: event };
}

async function shrink(file: File): Promise<string> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, 2200 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale); canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL("image/jpeg", 0.82);
}

export default function TicketCapture({ tickets, matches, today, onChanged }: { tickets: CaptureTicket[]; matches: CalendarRow[]; today: string; onChanged: () => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [legs, setLegs] = useState<Leg[] | null>(null);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [date, setDate] = useState(today);
  const [stake, setStake] = useState(String(STAKE));
  const [total, setTotal] = useState("");
  const [betId, setBetId] = useState<string | null>(null);
  const [preview, setPreview] = useState("");
  const [offMethod, setOffMethod] = useState(false);

  const scan = async (file: File | undefined) => {
    if (!file) return;
    setBusy(true); setMessage("Lecture de la capture…"); setLegs(null);
    try {
      const image = await shrink(file);
      setPreview(image);
      const response = await fetch("/api/ticket-scan", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ image }) });
      const data = await response.json() as { error?: string; legs?: Array<{ raw?: string; sport: string; eventName: string; marketType: string; direction: string; line: number | null; selectionLabel: string; odds: number }>; totalOdds?: number | null; stake?: number | null; betId?: string | null; warnings?: string[] };
      if (!response.ok) { setMessage(data.error ?? "Lecture impossible."); return; }
      const read = (data.legs ?? []).map((l) => {
        const info = matchInfo(l.eventName, date, matches);
        const team = TEAM_MARKETS.includes(l.marketType) ? detectTeam(info.eventName, l.selectionLabel, l.raw ?? "") : "";
        const line = l.line === null ? "" : String(l.line).replace(".", ",");
        const selectionLabel = team && line ? buildLabel(l.marketType, team, l.direction, line) : MATCH_MARKETS[l.marketType] && line ? matchLabel(l.marketType, l.direction, line) : l.selectionLabel;
        return { team, sport: l.sport, league: info.league, eventName: info.eventName, marketType: l.marketType, direction: l.direction, line, selectionLabel, odds: String(l.odds).replace(".", ",") };
      });
      setLegs(read.length ? read : [{ team: "", sport: "Football", league: "", eventName: "", marketType: "Buts équipe", direction: "Plus de", line: "", selectionLabel: "", odds: "" }]);
      setWarnings(data.warnings ?? []);
      setTotal(data.totalOdds ? String(data.totalOdds).replace(".", ",") : "");
      setStake(String(data.stake ?? STAKE)); setBetId(data.betId ?? null);
      setMessage(read.length ? "Vérifie les lignes ci-dessous, corrige si besoin, puis crée le ticket." : "");
    } catch (error) {
      setMessage(`Erreur : ${error instanceof Error ? error.message : "lecture impossible"}`);
    } finally { setBusy(false); }
  };

  const edit = (i: number, key: keyof Leg, value: string) => setLegs((items) => items && items.map((l, k) => {
    if (k !== i) return l;
    const next = { ...l, [key]: value };
    if (key === "eventName" && !splitEvent(value).includes(next.team)) next.team = "";
    // Marché d'équipe : le libellé suit l'équipe choisie, le sens et la ligne (le résultat est réglé sur cette équipe).
    if (TEAM_MARKETS.includes(next.marketType) && next.team && next.line && ["team", "direction", "line", "marketType"].includes(key)) next.selectionLabel = buildLabel(next.marketType, next.team, next.direction, next.line);
    if (MATCH_MARKETS[next.marketType] && next.line && ["direction", "line", "marketType"].includes(key)) next.selectionLabel = matchLabel(next.marketType, next.direction, next.line);
    return next;
  }));
  const swapTeams = (i: number) => setLegs((items) => items && items.map((l, k) => {
    if (k !== i) return l;
    const names = splitEvent(l.eventName);
    return names.length === 2 ? { ...l, eventName: `${names[1]} – ${names[0]}` } : l;
  }));
  const product = legs ? legs.reduce((a, l) => a * (num(l.odds) || 1), 1) : 0;
  const valid = !!legs?.length && legs.every((l) => l.eventName.trim() && l.selectionLabel.trim() && num(l.odds) > 1 && (!TEAM_MARKETS.includes(l.marketType) || splitEvent(l.eventName).length < 2 || l.team));

  const create = async () => {
    if (!legs || !valid) return;
    setBusy(true);
    const sports = new Set(legs.map((l) => l.sport));
    const payload = {
      ticketDate: date, title: "", status: "pending", source: "betano-capture", method: offMethod ? "off_method" : "validated", sport: sports.size > 1 ? "Multi-sports" : legs[0].sport,
      stake: num(stake) || STAKE, totalOdds: num(total) > 1 ? num(total) : Number(product.toFixed(2)),
      externalId: betId ? `betano-${betId}` : undefined, note: "Créé depuis une capture Betano",
      selections: legs.map((l) => ({ sport: l.sport, league: l.league || undefined, eventName: l.eventName.trim(), marketType: l.marketType, direction: l.direction, line: l.line === "" ? null : num(l.line), selectionLabel: l.selectionLabel.trim(), odds: num(l.odds) })),
    };
    const response = await fetch("/api/tickets", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(payload) });
    setBusy(false);
    if (response.ok) { setLegs(null); setPreview(""); setMessage("Ticket créé « en cours ». Il apparaît dans la liste ci-dessous."); await onChanged(); }
    else setMessage("Création impossible (ticket déjà enregistré ou données invalides).");
  };

  const patch = async (id: number, body: Record<string, unknown>) => {
    setBusy(true);
    await fetch(`/api/tickets/${id}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    await onChanged(); setBusy(false);
  };

  const pending = tickets.filter((t) => t.status === "pending");
  const recent = tickets.filter((t) => t.status === "won" || t.status === "lost").slice(0, 3);

  return <>
    <section className="glass-card capture-card">
      <div className="section-head"><div><span className="eyebrow">CAPTURE BETANO</span><h2>Ajouter un ticket depuis une capture</h2><p className="helper">Dépose la capture de ton ticket : les sélections, cotes et mise sont lues automatiquement. Tu vérifies, puis le ticket est créé « en cours ».</p></div></div>
      <label className="capture-drop"><Camera size={22} /><span>{busy && !legs ? "Lecture en cours…" : "Choisir ou prendre une capture"}</span><input type="file" accept="image/*" disabled={busy} onChange={(e) => { scan(e.target.files?.[0]); e.target.value = ""; }} /></label>
      {message && <p className="capture-message" role="status">{message}</p>}
      {legs && <div className="capture-review">
        {preview && <img className="capture-thumb" src={preview} alt="Capture envoyée" />}
        {warnings.map((w) => <p className="capture-warning" key={w}>⚠ {w}</p>)}
        <div className="capture-meta">
          <label>Date du ticket<input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></label>
          <label>Mise (€)<input inputMode="decimal" value={stake} onChange={(e) => setStake(e.target.value)} /></label>
          <label>Cote totale<input inputMode="decimal" placeholder={fmt(product)} value={total} onChange={(e) => setTotal(e.target.value)} /></label>
        </div>
        {legs.map((l, i) => <article className="capture-leg" key={i}>
          <div className="form-grid">
            <label className="wide">Match (domicile – visiteur)<input value={l.eventName} onChange={(e) => edit(i, "eventName", e.target.value)} placeholder="Équipe à domicile – Équipe visiteuse" /></label>
            {splitEvent(l.eventName).length === 2 && <button type="button" className="link-button" onClick={() => swapTeams(i)}>⇄ Inverser domicile / visiteur</button>}
            {TEAM_MARKETS.includes(l.marketType) && splitEvent(l.eventName).length > 1 && <label className="wide">Équipe concernée<select value={l.team} onChange={(e) => edit(i, "team", e.target.value)}><option value="">Choisir l'équipe…</option>{splitEvent(l.eventName).map((t) => <option key={t} value={t}>{t}</option>)}</select></label>}
            <label className="wide">Sélection<input value={l.selectionLabel} onChange={(e) => edit(i, "selectionLabel", e.target.value)} /></label>
            <label>Marché<select value={l.marketType} onChange={(e) => edit(i, "marketType", e.target.value)}>{MARKETS.includes(l.marketType) ? null : <option>{l.marketType}</option>}{MARKETS.map((m) => <option key={m}>{m}</option>)}</select></label>
            <label>Sens<select value={l.direction} onChange={(e) => edit(i, "direction", e.target.value)}><option>Plus de</option><option>Moins de</option><option>Pour</option></select></label>
            <label>Ligne<input inputMode="decimal" value={l.line} onChange={(e) => edit(i, "line", e.target.value)} /></label>
            <label>Cote<input inputMode="decimal" value={l.odds} onChange={(e) => edit(i, "odds", e.target.value)} /></label>
            <label>Sport<select value={l.sport} onChange={(e) => edit(i, "sport", e.target.value)}><option>Football</option><option>Volleyball</option><option>Basketball</option></select></label>
            <label>Ligue<input value={l.league} onChange={(e) => edit(i, "league", e.target.value)} placeholder="Auto si trouvée" /></label>
          </div>
          <button className="link-button" onClick={() => setLegs((items) => items && items.filter((_, k) => k !== i))} disabled={legs.length === 1}>Retirer cette ligne</button>
        </article>)}
        <label className="method-check"><input type="checkbox" checked={offMethod} onChange={(e) => setOffMethod(e.target.checked)} /> Ticket joué hors méthode (non validé par le scan) : suivi à part, non compté dans les statistiques de la méthode</label>
        <div className="create-actions">
          <button className="secondary" onClick={() => setLegs((items) => items && [...items, { team: "", sport: "Football", league: "", eventName: "", marketType: "Buts équipe", direction: "Plus de", line: "", selectionLabel: "", odds: "" }])}>Ajouter une ligne</button>
          <button className="primary" disabled={busy || !valid} onClick={create}>Créer le ticket « en cours »</button>
        </div>
      </div>}
    </section>

    <section className="glass-card capture-card">
      <div className="section-head"><div><span className="eyebrow">TICKETS EN COURS</span><h2>Valider le résultat</h2><p className="helper">Un clic met à jour tout le site : historique, statistiques, courbe de gains.</p></div></div>
      {!pending.length && <p className="helper">Aucun ticket en cours.</p>}
      {pending.map((t) => { const stakeValue = Number(t.stake) || STAKE; return <article className="pending-ticket" key={t.id}>
        <header><div><strong>{t.title}</strong><small>{t.ticket_date.split("-").reverse().join("/")} · cote {fmt(t.total_odds)} · mise {stakeValue} €</small></div><span className="pending-gain">Gain possible {euro(stakeValue * (t.total_odds - 1))}</span></header>
        <ul>{t.selections.map((s) => <li key={s.id}><span>{s.event_name}<small>{s.selection_label} · {fmt(s.odds)}</small></span>
          <span className="leg-buttons"><button className={s.status === "won" ? "on won" : ""} disabled={busy} onClick={() => patch(t.id, { selectionId: s.id, selectionStatus: "won" })}>Gagné</button><button className={s.status === "lost" ? "on lost" : ""} disabled={busy} onClick={() => patch(t.id, { selectionId: s.id, selectionStatus: "lost" })}>Perdu</button></span></li>)}</ul>
        <div className="settle-actions"><button className="settle won" disabled={busy} onClick={() => patch(t.id, { status: "won" })}><CheckCircle2 size={18} /> Ticket gagné</button><button className="settle lost" disabled={busy} onClick={() => patch(t.id, { status: "lost" })}><XCircle size={18} /> Ticket perdu</button></div>
      </article>; })}
      {!!recent.length && <details className="recent-closed"><summary>Derniers tickets clôturés (annuler une erreur)</summary>{recent.map((t) => <div key={t.id} className="recent-row"><span>{t.title} · {t.ticket_date.split("-").reverse().join("/")} · {t.status === "won" ? "Gagné" : "Perdu"}</span><button disabled={busy} onClick={() => patch(t.id, { status: "pending", resetSelections: true })}><RotateCcw size={14} /> Remettre en cours</button></div>)}</details>}
    </section>
  </>;
}
