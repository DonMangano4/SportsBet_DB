"use client";

import { useEffect, useMemo, useState } from "react";
import { AlertTriangle, BarChart3, BookOpen, Bot, ChevronDown, CirclePlus, Clock3, History, LayoutDashboard, Menu, Search, ShieldCheck, Sparkles, Trash2, Trophy, Upload, Volleyball, X } from "lucide-react";
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from "recharts";

type Component = { marketType: string; selectionLabel: string; direction?: string; line?: number };
type Selection = { id: number; sport: string; event_name: string; market_type: string; direction?: string; line?: number; selection_label: string; odds: number; status: string; score?: string; referee?: string; rationale?: string; builder_components: Component[] };
type Ticket = { id: number; external_id?: string; ticket_date: string; ticket_time?: string; title: string; sport: string; status: string; total_odds: number; source: string; selections: Selection[] };
type DraftSelection = { sport: string; league: string; eventName: string; teamChoice: string; marketType: string; direction: string; line: string; selectionLabel: string; odds: string; rationale: string; reasons: string[] };
type CalendarMatch = { country: string; league: string; date: string; home_team: string; away_team: string };

const statusMeta: Record<string, { label: string; cls: string }> = {
  won: { label: "Gagné", cls: "won" }, lost: { label: "Perdu", cls: "lost" },
  pending: { label: "En attente", cls: "pending" }, void: { label: "Exclu", cls: "void" },
};
const nav = [
  { id: "dashboard", label: "Accueil", icon: LayoutDashboard },
  { id: "assistant", label: "Assistant IA", icon: Bot },
  { id: "create", label: "Créer un combiné", icon: CirclePlus },
  { id: "history", label: "Mes paris", icon: History },
  { id: "stats", label: "Statistiques", icon: BarChart3 },
  { id: "lessons", label: "Leçons", icon: BookOpen },
];
const footballMarkets = ["Buts équipe", "Buts match", "Résultat du match", "Cartons équipe", "Cartons match", "Corners", "Tirs cadrés", "Fautes", "Bet Builder"];
const basketballMarkets = ["Vainqueur du match", "Handicap points", "Total de points", "Points équipe", "Quart-temps", "Marché joueur"];
const volleyMarkets = ["Handicap sets", "Total de sets", "Vainqueur du match", "Score exact en sets", "Points équipe", "Total de points"];
const reasonOptions = ["Équipe en forme", "Supériorité offensive", "Défense adverse fragile", "Bilan domicile favorable", "Bilan extérieur favorable", "Confrontations favorables", "Motivation au classement", "Repos favorable", "Arbitre analysé", "Cote intéressante", "Marché simple et robuste", "Une seule réalisation nécessaire", "Rotation vérifiée"];
const countryFlags: Record<string, string> = { England:"🇬🇧", Scotland:"🏴󠁧󠁢󠁳󠁣󠁴󠁿", France:"🇫🇷", Germany:"🇩🇪", Italy:"🇮🇹", Spain:"🇪🇸", Portugal:"🇵🇹", Belgium:"🇧🇪", Netherlands:"🇳🇱", Denmark:"🇩🇰", Austria:"🇦🇹", Turkey:"🇹🇷", Switzerland:"🇨🇭", Sweden:"🇸🇪", Norway:"🇳🇴", Europe:"🇪🇺", "Saudi Arabia":"🇸🇦" };
const blankSelection = (): DraftSelection => ({ sport: "Football", league: "Toutes", eventName: "", teamChoice: "Les deux", marketType: "Buts équipe", direction: "Plus de", line: "1.5", selectionLabel: "", odds: "", rationale: "", reasons: [] });

function formatDate(value: string) {
  return new Intl.DateTimeFormat("fr-BE", { day: "2-digit", month: "2-digit", year: "numeric" }).format(new Date(value + "T12:00:00"));
}
function formatOdds(value: number) { return Number(value).toFixed(2).replace(".", ","); }
function formatMoney(value: number) { return new Intl.NumberFormat("fr-BE", { style: "currency", currency: "EUR", minimumFractionDigits: 0, maximumFractionDigits: 2 }).format(value); }
function nextSeriesLetter(value: string) {
  const chars = value.toUpperCase().split("");
  for (let index = chars.length - 1; index >= 0; index--) {
    if (chars[index] !== "Z") { chars[index] = String.fromCharCode(chars[index].charCodeAt(0) + 1); return chars.join(""); }
    chars[index] = "A";
  }
  return `A${chars.join("")}`;
}
function suggestedSeriesTitle(tickets: Ticket[]) {
  const latest = tickets.find((ticket) => /^Combiné [A-Z]+\d+$/i.test(ticket.title));
  const match = latest?.title.match(/^Combiné ([A-Z]+)(\d+)$/i);
  if (!latest || !match) return "Combiné A1";
  return latest.status === "lost" ? `Combiné ${nextSeriesLetter(match[1])}1` : `Combiné ${match[1].toUpperCase()}${Number(match[2]) + 1}`;
}
function statMarketLabel(marketType: string, direction?: string, line?: number) {
  const formattedLine = typeof line === "number" ? String(line).replace(".", ",") : "";
  if (/but/i.test(marketType) && formattedLine) return `${direction === "Moins de" ? "−" : "+"}${formattedLine} buts`;
  if (/carton/i.test(marketType) && formattedLine) return `${direction === "Moins de" ? "−" : "+"}${formattedLine} cartons`;
  if (/set/i.test(marketType) && formattedLine) return `${direction === "Moins de" ? "−" : "+"}${formattedLine} sets`;
  return marketType;
}
function parseCsv(text: string): CalendarMatch[] {
  const lines = text.replace(/^\uFEFF/, "").trim().split(/\r?\n/);
  const headers = lines.shift()!.split(",");
  return lines.map((line) => {
    const values = line.split(",");
    return Object.fromEntries(headers.map((h, i) => [h, values[i] ?? ""])) as unknown as CalendarMatch;
  });
}

export default function MangaBetApp({ displayName }: { displayName: string }) {
  const [view, setView] = useState("dashboard");
  const [mobileNav, setMobileNav] = useState(false);
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [loading, setLoading] = useState(true);
  const [expanded, setExpanded] = useState<number | null>(null);
  const [matches, setMatches] = useState<CalendarMatch[]>([]);
  const [assistantSearch, setAssistantSearch] = useState("");
  const [assistantLeague, setAssistantLeague] = useState("Toutes");
  const [date, setDate] = useState("2026-09-02");
  const [drafts, setDrafts] = useState<DraftSelection[]>([blankSelection()]);
  const [saving, setSaving] = useState(false);
  const [assistantQuestion, setAssistantQuestion] = useState("");
  const [assistantOdds, setAssistantOdds] = useState<Record<string, string>>({});
  const [assistantAnswer, setAssistantAnswer] = useState("");
  const [assistantBusy, setAssistantBusy] = useState(false);
  const [discordSend, setDiscordSend] = useState(true);
  const [ocrBusy, setOcrBusy] = useState(false);
  const [statFilter, setStatFilter] = useState("Tous les paris");

  const loadTickets = async () => {
    setLoading(true);
    const response = await fetch("/api/tickets", { cache: "no-store" });
    if (response.ok) setTickets(await response.json());
    setLoading(false);
  };
  useEffect(() => {
    loadTickets();
    fetch("/data/football-calendars-2026-2027.csv").then((r) => r.text()).then((text) => setMatches(parseCsv(text)));
  }, []);

  const settled = tickets.filter((ticket) => ticket.status !== "pending");
  const won = settled.filter((ticket) => ticket.status === "won").length;
  const success = settled.length ? Math.round((won / settled.length) * 100) : 0;
  const completedRuns = settled.reduce((runs, ticket) => {
    if (ticket.status === "won") runs[runs.length - 1]++;
    else if (runs[runs.length - 1] > 0) runs.push(0);
    return runs;
  }, [0]);
  const visibleWinStreak = Math.max(...completedRuns);
  const completedLossRuns = settled.reduce((runs, ticket) => {
    if (ticket.status === "lost") runs[runs.length - 1]++;
    else if (runs[runs.length - 1] > 0) runs.push(0);
    return runs;
  }, [0]);
  const maxLossStreak = Math.max(...completedLossRuns);
  let currentLossStreak = 0;
  for (const ticket of settled) {
    if (ticket.status !== "lost") break;
    currentLossStreak++;
  }
  let currentWinStreak = 0;
  for (const ticket of settled) {
    if (ticket.status !== "won") break;
    currentWinStreak++;
  }
  const ticketUnits = settled.reduce((total, ticket) => total + (ticket.status === "won" ? Number(ticket.total_odds) - 1 : ticket.status === "lost" ? -1 : 0), 0);
  const ticketRoi = settled.length ? Math.round(ticketUnits / settled.length * 100) : 0;
  const initialBankroll = 150;
  const fixedStake = 50;
  const simulatedProfit = ticketUnits * fixedStake;
  const simulatedBankroll = initialBankroll + simulatedProfit;
  const bankrollMultiplier = initialBankroll ? simulatedBankroll / initialBankroll : 0;
  const recentSettled = settled.slice(0, 10);
  const recentSuccess = recentSettled.length ? Math.round(recentSettled.filter((ticket) => ticket.status === "won").length / recentSettled.length * 100) : 0;
  const nextTicketTitle = suggestedSeriesTitle(tickets);
  const current = tickets.find((ticket) => ticket.status === "pending");
  const allMarkets = useMemo(() => tickets.flatMap((t) => t.selections.flatMap((s) => s.builder_components?.length ? s.builder_components.map((c) => ({ sport: s.sport, market: c.marketType, status: s.status, odds: s.odds })) : [{ sport: s.sport, market: s.market_type, status: s.status, odds: s.odds }])).filter((row) => row.status === "won" || row.status === "lost"), [tickets]);
  const marketStats = useMemo(() => Object.values(allMarkets.reduce((acc, row) => {
    const key = `${row.sport}::${row.market}`;
    acc[key] ??= { sport: row.sport, market: row.market, played: 0, won: 0, odds: 0 };
    acc[key].played++; acc[key].won += row.status === "won" ? 1 : 0; acc[key].odds += row.odds;
    return acc;
  }, {} as Record<string, { sport: string; market: string; played: number; won: number; odds: number }>)).sort((a, b) => b.played - a.played), [allMarkets]);
  const bestMarket = [...marketStats].sort((a, b) => (b.won / b.played) - (a.won / a.played) || b.played - a.played)[0];
  const granularStats = useMemo(() => tickets.flatMap((ticket) => ticket.selections.flatMap((selection) => {
    const rows = selection.builder_components?.length
      ? selection.builder_components.map((component) => ({ label: `${selection.sport} · ${statMarketLabel(component.marketType, component.direction, component.line)}`, status: selection.status }))
      : [{ label: `${selection.sport} · ${statMarketLabel(selection.market_type, selection.direction, selection.line)}`, status: selection.status }];
    return rows.filter((row) => row.status === "won" || row.status === "lost");
  })), [tickets]);
  const statOptions = useMemo(() => ["Tous les paris", ...Array.from(new Set(granularStats.map((row) => row.label))).sort((a, b) => a.localeCompare(b, "fr"))], [granularStats]);
  const filteredStats = statFilter === "Tous les paris" ? granularStats : granularStats.filter((row) => row.label === statFilter);
  const filteredWon = filteredStats.filter((row) => row.status === "won").length;
  const filteredLost = filteredStats.filter((row) => row.status === "lost").length;
  const filteredSuccess = filteredStats.length ? Math.round(filteredWon / filteredStats.length * 100) : 0;
  const pieData = [{ name: "Gagnés", value: filteredWon, color: "#58c989" }, { name: "Perdus", value: filteredLost, color: "#df6268" }];
  const draftTotal = drafts.reduce((acc, item) => acc * (Number(item.odds.replace(",", ".")) || 1), 1);
  const dayMatches = useMemo(() => matches.filter((m) => m.date === date), [matches, date]);
  const assistantLeagues = useMemo(() => ["Toutes", ...Array.from(new Set(dayMatches.map((m) => m.league))).sort()], [dayMatches]);
  const assistantMatches = useMemo(() => dayMatches.filter((m) => {
    const query = assistantSearch.trim().toLowerCase();
    return (assistantLeague === "Toutes" || m.league === assistantLeague) && (!query || `${m.home_team} ${m.away_team} ${m.league}`.toLowerCase().includes(query));
  }).sort((a, b) => Number(Boolean(assistantOdds[`${b.home_team} – ${b.away_team}`])) - Number(Boolean(assistantOdds[`${a.home_team} – ${a.away_team}`]))).slice(0, 40), [dayMatches, assistantLeague, assistantSearch, assistantOdds]);
  const lostSelections = useMemo(() => tickets.flatMap((ticket) => ticket.selections.filter((selection) => selection.status === "lost").map((selection) => ({ ...selection, ticketTitle: ticket.title, ticketDate: ticket.ticket_date }))), [tickets]);

  const updateDraft = (index: number, key: keyof DraftSelection, value: string) => setDrafts((items) => items.map((item, i) => i === index ? { ...item, [key]: value, ...(key === "sport" ? { marketType: value === "Volleyball" ? "Handicap sets" : value === "Basketball" ? "Vainqueur du match" : "Buts équipe", league: "Toutes", eventName: "" } : {}) } : item));
  const submitTicket = async () => {
    if (drafts.some((d) => !d.eventName || !d.selectionLabel || !d.odds)) return;
    setSaving(true);
    const payload = { ticketDate: date, title: nextTicketTitle, status: "pending", source: "manual", sport: new Set(drafts.map((d) => d.sport)).size > 1 ? "Multi-sports" : drafts[0].sport, selections: drafts.map((d) => ({ ...d, rationale: [...d.reasons, d.rationale].filter(Boolean).join(" · "), line: Number(d.line) || null, odds: Number(d.odds.replace(",", ".")), status: "pending" })) };
    const response = await fetch("/api/tickets", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(payload) });
    setSaving(false);
    if (response.ok) { setDrafts([blankSelection()]); await loadTickets(); setView("history"); }
  };
  const updateSelection = async (ticketId: number, selectionId: number, selectionStatus: string) => {
    await fetch(`/api/tickets/${ticketId}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ selectionId, selectionStatus }) });
    await loadTickets();
  };
  const deleteTicket = async (ticketId: number) => {
    if (!confirm("Supprimer définitivement ce combiné ?")) return;
    await fetch(`/api/tickets/${ticketId}`, { method: "DELETE" });
    await loadTickets();
  };
  const runAnalysis = async () => {
    setAssistantBusy(true); setAssistantAnswer("");
    const candidates = dayMatches.filter((m) => assistantOdds[`${m.home_team} – ${m.away_team}`]).map((m) => ({ ...m, bookmakerOdds: assistantOdds[`${m.home_team} – ${m.away_team}`] }));
    const response = await fetch("/api/assistant", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ date, question: assistantQuestion, matches: dayMatches.slice(0, 120), candidates, sendToDiscord: discordSend }) });
    const data = await response.json();
    setAssistantAnswer(data.analysis ?? data.error ?? "Analyse indisponible.");
    setAssistantBusy(false);
  };
  const importCapture = async (file?: File) => {
    if (!file) return;
    setOcrBusy(true);
    const form = new FormData(); form.append("capture", file);
    const response = await fetch("/api/ocr", { method: "POST", body: form });
    const data = await response.json();
    if (response.ok && data.selections?.length) {
      setDate(data.ticketDate || date);
      setDrafts(data.selections.map((s: any) => ({ ...blankSelection(), ...s, odds: String(s.odds ?? "").replace(".", ","), line: String(s.line ?? ""), reasons: s.reasons ?? [] })));
    } else alert(data.error ?? "La capture n’a pas pu être reconnue.");
    setOcrBusy(false);
  };

  return (
    <main className="app-shell">
      <div className={`backdrop backdrop-${view}`} />
      <aside className={`sidebar ${mobileNav ? "open" : ""}`}>
        <div className="brand"><div className="brand-mark">M</div><div><strong>MangaBet</strong></div></div>
        <nav>{nav.map((item) => <button key={item.id} className={view === item.id ? "active" : ""} onClick={() => { setView(item.id); setMobileNav(false); }}><item.icon size={19} /><span>{item.label}</span></button>)}</nav>
        <div className="privacy"><ShieldCheck size={18} /><div><strong>Espace privé</strong><span>{displayName}</span></div></div>
        <a className="signout" href="/signout-with-chatgpt?return_to=/">Se déconnecter</a>
      </aside>
      {mobileNav && <button className="mobile-overlay" aria-label="Fermer le menu" onClick={() => setMobileNav(false)} />}

      <section className="main-panel">
        <header className="topbar">
          <button className="menu-button" aria-label="Ouvrir le menu" onClick={() => setMobileNav(true)}><Menu /></button>
          <div><h1>{nav.find((item) => item.id === view)?.label}</h1></div>
          <div className="live-pill"><span /> Données personnelles</div>
        </header>

        {view === "dashboard" && <div className="content dashboard">
          <section className="hero-card">
            <div><span className="eyebrow">DÉCISION DU JOUR</span><h2>{currentLossStreak >= 2 ? "STOP — réévaluation obligatoire" : current ? `${current.title} en cours` : `${nextTicketTitle} à préparer`}</h2><p>{currentLossStreak >= 2 ? "Deux pertes consécutives : aucun nouveau ticket avant d’avoir revu les erreurs." : `Série actuelle : ${currentWinStreak} victoire${currentWinStreak > 1 ? "s" : ""} · solde global ${ticketUnits >= 0 ? "+" : ""}${ticketUnits.toFixed(2).replace(".", ",")} unités.`}</p></div>
            <button className="primary" onClick={() => setView("create")}><CirclePlus size={18} /> Nouveau combiné</button>
          </section>
          <section className="kpi-grid">
            <article><span>Série gagnante actuelle</span><strong>{currentWinStreak}</strong><small>Record historique : {visibleWinStreak}</small></article>
            <article><span>Forme sur 10 tickets</span><strong>{recentSuccess}%</strong><small>{recentSettled.length} ticket{recentSettled.length > 1 ? "s" : ""} terminé{recentSettled.length > 1 ? "s" : ""}</small></article>
            <article><span>Solde théorique</span><strong>{ticketUnits >= 0 ? "+" : ""}{ticketUnits.toFixed(2).replace(".", ",")}u</strong><small>ROI à mise fixe : {ticketRoi >= 0 ? "+" : ""}{ticketRoi}%</small></article>
            <article className={currentLossStreak >= 2 ? "danger-kpi" : ""}><span>Pertes consécutives</span><strong>{currentLossStreak}/2</strong><small>{currentLossStreak >= 2 ? "STOP : analyser avant de rejouer" : `Maximum historique : ${maxLossStreak} · seuil d’arrêt : 2`}</small></article>
          </section>
          <section className="glass-card bankroll-story">
            <div className="bankroll-copy"><span className="eyebrow">SIMULATION DEPUIS LE 28/08</span><h3>{formatMoney(initialBankroll)} seraient devenus <em>{formatMoney(simulatedBankroll)}</em></h3><p>En divisant le capital de départ en trois réserves et en conservant une mise fixe de <strong>{formatMoney(fixedStake)} par combiné</strong>, le suivi affiche un résultat théorique de <strong className={simulatedProfit >= 0 ? "positive" : "negative"}>{simulatedProfit >= 0 ? "+" : ""}{formatMoney(simulatedProfit)}</strong>. Sur toute la période, la série n’a jamais dépassé <strong>{maxLossStreak} tickets perdus consécutifs</strong>.</p><small>Simulation calculée sur les cotes et résultats enregistrés, hors frais et limites bookmaker. Les performances passées ne garantissent pas les résultats futurs.</small></div>
            <div className="bankroll-score"><span>CAPITAL</span><strong>×{bankrollMultiplier.toFixed(2).replace(".", ",")}</strong><small>{won}/{settled.length} combinés gagnés</small></div>
          </section>
          {current && <section className="glass-card current-ticket">
            <div className="section-head"><div><span className="eyebrow"><Clock3 size={14} /> EN COURS</span><h3>{current.title}</h3></div><strong className="odds">{formatOdds(current.total_odds)}</strong></div>
            <div className="selection-grid">{current.selections.map((s) => <article key={s.id}><div className="sport-icon">⚽</div><div><strong>{s.selection_label}</strong><span>{s.event_name}</span></div><b>{formatOdds(s.odds)}</b></article>)}</div>
          </section>}
          <section className="dashboard-lower">
            <article className="glass-card"><div className="section-head"><h3>Derniers résultats</h3><button onClick={() => setView("history")}>Tout voir</button></div>{tickets.filter((t) => t.status !== "pending").slice(0, 4).map((t) => <button className="compact-ticket" key={t.id} onClick={() => { setExpanded(t.id); setView("history"); }}><span className={`status-dot ${statusMeta[t.status]?.cls}`} /><div><strong>{t.title}</strong><span>{t.selections.length} sélections · {formatDate(t.ticket_date)}</span></div><b>{formatOdds(t.total_odds)}</b></button>)}</article>
            <article className="glass-card insight"><span className="eyebrow">SIGNAL CALCULÉ</span><Trophy size={28} /><h3>{bestMarket ? `${bestMarket.sport} · ${bestMarket.market}` : "Historique insuffisant"}</h3><p>{bestMarket ? `${Math.round(bestMarket.won / bestMarket.played * 100)} % de réussite sur ${bestMarket.played} pari${bestMarket.played > 1 ? "s" : ""}.${bestMarket.played < 10 ? " Échantillon encore limité." : " Échantillon exploitable."}` : "Ajoute des résultats pour faire émerger le marché le plus fiable."}</p></article>
          </section>
        </div>}

        {view === "assistant" && <div className="content assistant-page">
          <section className="glass-card assistant-hero">
            <div><span className="eyebrow"><Sparkles size={14} /> ANALYSE QUOTIDIENNE</span><h2>Le radar à value</h2><p>L’IA balise les championnats de la journée, puis retient uniquement 2 à 3 choix cohérents entre 2,00 et 3,20 au total.</p></div>
            <div className="assistant-date"><label>Journée analysée<input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></label><strong>{dayMatches.length}</strong><span>matchs</span></div>
          </section>
          <section className="assistant-layout">
            <article className="glass-card assistant-input">
              <div className="section-head"><div><span className="eyebrow">COTES BOOKMAKER</span><h3>Matchs à comparer</h3></div></div>
              <p className="helper">Recherche d’abord une équipe ou une ligue, puis saisis uniquement les cotes des affiches réellement envisagées.</p>
              <div className="assistant-filters"><label><Search size={16} /><input placeholder="Équipe ou championnat" value={assistantSearch} onChange={(e) => setAssistantSearch(e.target.value)} /></label><select aria-label="Filtrer par ligue" value={assistantLeague} onChange={(e) => setAssistantLeague(e.target.value)}>{assistantLeagues.map((item) => <option key={item}>{item}</option>)}</select></div>
              <div className="odds-entry-list">{assistantMatches.map((m, index) => { const key = `${m.home_team} – ${m.away_team}`; return <label key={index} className={assistantOdds[key] ? "has-odds" : ""}><span>{countryFlags[m.country] ?? "🌐"} ⚽ {key}<small>{m.league}</small></span><input inputMode="decimal" placeholder="Cote" value={assistantOdds[key] ?? ""} onChange={(e) => setAssistantOdds((o) => ({ ...o, [key]: e.target.value }))} /></label> })}</div>
              <label className="question-field">Question ou consigne<textarea placeholder="Ex. Analyse tous les matchs et cherche uniquement les buts d’équipe avec une vraie value." value={assistantQuestion} onChange={(e) => setAssistantQuestion(e.target.value)} /></label>
              <label className="discord-toggle"><input type="checkbox" checked={discordSend} onChange={(e) => setDiscordSend(e.target.checked)} /> Envoyer aussi le rapport détaillé sur Discord</label>
              <button className="primary" onClick={runAnalysis} disabled={assistantBusy || dayMatches.length === 0}><Bot size={18} />{assistantBusy ? "Analyse en cours…" : "Lancer l’analyse IA"}</button>
            </article>
            <article className="glass-card assistant-report">
              <div className="section-head"><div><span className="eyebrow">RAPPORT IA</span><h3>Sélection finale</h3></div></div>
              {assistantAnswer ? <div className="analysis-copy">{assistantAnswer}</div> : <div className="analysis-empty"><Sparkles size={34} /><strong>Prêt pour l’analyse</strong><span>La solidité, la value, les absences, les rotations et le rapport risque/cote seront contrôlés avant toute proposition.</span></div>}
            </article>
          </section>
        </div>}

        {view === "create" && <div className="content">
          <section className="glass-card create-card">
            <div className="section-head"><div><span className="eyebrow">NOUVEAU TICKET</span><h2>Construire un combiné</h2></div><div className="total-preview"><span>Cote totale</span><strong>{formatOdds(draftTotal)}</strong></div></div>
            <div className="ticket-fields"><label>Journée<input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></label><div className="auto-ticket-name"><span>Nom automatique</span><strong>{nextTicketTitle}</strong><small>La lettre change après une défaite.</small></div><label className="capture-upload"><Upload size={18} /><span>{ocrBusy ? "Lecture de la capture…" : "Importer une capture"}</span><input type="file" disabled={ocrBusy} accept="image/png,image/jpeg,image/webp" onChange={(e) => importCapture(e.target.files?.[0])} /></label></div>
            <div className="draft-list">{drafts.map((draft, index) => <article className="draft-selection" key={index}>
              <div className="draft-number">SÉLECTION {index + 1}</div><button className="remove" aria-label="Supprimer la sélection" onClick={() => setDrafts((items) => items.filter((_, i) => i !== index))} disabled={drafts.length === 1}><X size={17} /></button>
              <div className="form-grid">
                <label>Sport<select value={draft.sport} onChange={(e) => updateDraft(index, "sport", e.target.value)}><option>Football</option><option>Basketball</option><option>Volleyball</option></select></label>
                <label>Ligue<select value={draft.league} onChange={(e) => updateDraft(index, "league", e.target.value)}><option>Toutes</option>{Array.from(new Set(dayMatches.map((m) => m.league))).sort().map((m) => <option key={m}>{m}</option>)}</select></label>
                <label>Match{draft.sport === "Football" ? <select value={draft.eventName} onChange={(e) => updateDraft(index, "eventName", e.target.value)}><option value="">Choisir une affiche</option>{dayMatches.filter((m) => draft.league === "Toutes" || m.league === draft.league).map((m, i) => <option key={i} value={`${m.home_team} – ${m.away_team}`}>{countryFlags[m.country] ?? "🌐"} {m.home_team} – {m.away_team}</option>)}</select> : <input placeholder="Équipe A – Équipe B" value={draft.eventName} onChange={(e) => updateDraft(index, "eventName", e.target.value)} />}</label>
                <label>Sélection<select value={draft.teamChoice} onChange={(e) => updateDraft(index, "teamChoice", e.target.value)}><option>Équipe A</option><option>Équipe B</option><option>Les deux</option></select></label>
                <label>Marché<select value={draft.marketType} onChange={(e) => updateDraft(index, "marketType", e.target.value)}>{(draft.sport === "Volleyball" ? volleyMarkets : draft.sport === "Basketball" ? basketballMarkets : footballMarkets).map((m) => <option key={m}>{m}</option>)}</select></label>
                <label>Sens<select value={draft.direction} onChange={(e) => updateDraft(index, "direction", e.target.value)}><option>Plus de</option><option>Moins de</option><option>Pour</option></select></label>
                <label>Nombre<input inputMode="decimal" value={draft.line} onChange={(e) => updateDraft(index, "line", e.target.value)} /></label>
                <label>Cote<input inputMode="decimal" placeholder="1,50" value={draft.odds} onChange={(e) => updateDraft(index, "odds", e.target.value)} /></label>
                <label className="wide">Sélection exacte<input placeholder="Ex. Allemagne (F) +1,5 set" value={draft.selectionLabel} onChange={(e) => updateDraft(index, "selectionLabel", e.target.value)} /></label>
                <fieldset className="wide reason-field"><legend>Pourquoi ce pari ?</legend><div>{reasonOptions.map((reason) => <label key={reason}><input type="checkbox" checked={draft.reasons.includes(reason)} onChange={(e) => setDrafts((items) => items.map((item, i) => i === index ? { ...item, reasons: e.target.checked ? [...item.reasons, reason] : item.reasons.filter((r) => r !== reason) } : item))} />{reason}</label>)}</div></fieldset>
                <label className="wide">Précision libre<textarea placeholder="Statistique particulière, risque identifié ou source consultée…" value={draft.rationale} onChange={(e) => updateDraft(index, "rationale", e.target.value)} /></label>
              </div>
            </article>)}</div>
            <div className="create-actions"><button className="secondary" onClick={() => setDrafts((items) => [...items, blankSelection()])}><CirclePlus size={17} /> Ajouter une sélection</button><button className="primary" disabled={saving} onClick={submitTicket}>{saving ? "Enregistrement…" : "Enregistrer le combiné"}</button></div>
          </section>
        </div>}

        {view === "history" && <div className="content">
          <div className="history-title"><div><span className="eyebrow">BIBLIOTHÈQUE</span><h2>Historique des paris</h2></div><button className="primary" onClick={() => setView("create")}><CirclePlus size={17} /> Ajouter</button></div>
          {loading ? <div className="glass-card empty">Chargement de l’historique…</div> : <div className="history-list">{tickets.map((ticket) => <article className="glass-card ticket-card" key={ticket.id}>
            <div className="ticket-summary-row"><button className="ticket-summary" onClick={() => setExpanded(expanded === ticket.id ? null : ticket.id)}>
              <span className={`ticket-status ${statusMeta[ticket.status]?.cls}`}>{statusMeta[ticket.status]?.label}</span><div><strong>{ticket.title}</strong><span>{formatDate(ticket.ticket_date)}{ticket.ticket_time ? ` · ${ticket.ticket_time}` : ""} · {ticket.selections.length} sélections</span></div><div className="ticket-odds"><span>Cote</span><strong>{formatOdds(ticket.total_odds)}</strong></div><ChevronDown className={expanded === ticket.id ? "rotated" : ""} />
            </button><button className="ticket-delete" aria-label={`Supprimer ${ticket.title}`} title="Supprimer ce combiné" onClick={() => deleteTicket(ticket.id)}><Trash2 size={18} /></button></div>
            {expanded === ticket.id && <div className="ticket-detail">{ticket.selections.map((s) => <div className="history-selection" key={s.id}>
              <div className="sport-icon">{s.sport === "Volley" || s.sport === "Volleyball" ? <Volleyball size={18} /> : "⚽"}</div><div className="selection-copy"><strong>{s.selection_label}</strong><span>{s.event_name} · {s.market_type}</span>{s.referee && <small className="referee">Arbitre : {s.referee}</small>}{s.builder_components?.map((c, i) => <small key={i}>↳ {c.selectionLabel}</small>)}{s.rationale && <ul className="result-analysis">{s.rationale.split("\n").map((point, index) => <li key={index}>{point.replace(/^[•✓✕]\s*/, "")}</li>)}</ul>}</div><div className="score">{s.score ?? "—"}</div><b>{formatOdds(s.odds)}</b>
              <select aria-label="Statut de la sélection" value={s.status} onChange={(e) => updateSelection(ticket.id, s.id, e.target.value)}><option value="pending">En attente</option><option value="won">Gagné</option><option value="lost">Perdu</option><option value="void">Exclu</option></select>
            </div>)}<div className="ticket-footer"><span>{ticket.external_id ? `ID : ${ticket.external_id}` : "Ajout manuel"}</span><button className="danger-link" onClick={() => deleteTicket(ticket.id)}><Trash2 size={15} /> Supprimer</button></div></div>}
          </article>)}</div>}
        </div>}

        {view === "stats" && <div className="content">
          <section className="kpi-grid stats-kpi"><article><span>Série actuelle</span><strong>{currentWinStreak}</strong><small>victoire{currentWinStreak > 1 ? "s" : ""} consécutive{currentWinStreak > 1 ? "s" : ""}</small></article><article><span>Record de victoires</span><strong>{visibleWinStreak}</strong><small>meilleure série historique</small></article><article className={currentLossStreak >= 2 ? "danger-kpi" : ""}><span>Pertes consécutives</span><strong>{currentLossStreak}/2</strong><small>{currentLossStreak >= 2 ? "Seuil atteint : pause obligatoire" : `Record : ${maxLossStreak} · limite : 2`}</small></article><article><span>Solde à 1 unité</span><strong>{ticketUnits >= 0 ? "+" : ""}{ticketUnits.toFixed(2).replace(".", ",")}u</strong><small>ROI : {ticketRoi >= 0 ? "+" : ""}{ticketRoi}%</small></article><article><span>Taux global</span><strong>{success}%</strong><small>{won} gagné{won > 1 ? "s" : ""} sur {settled.length}</small></article></section>
          <section className="glass-card success-chart-card">
            <div className="chart-copy"><span className="eyebrow">TAUX PAR TYPE DE PARI</span><h2>Paris gagnants</h2><p>Choisis un marché précis pour afficher son rendement réel. Les paris en attente et exclus ne sont pas comptés.</p><label>Type de pari<select value={statFilter} onChange={(event) => setStatFilter(event.target.value)}>{statOptions.map((option) => <option key={option}>{option}</option>)}</select></label><div className="chart-legend"><span><i className="legend-won" />{filteredWon} gagné{filteredWon > 1 ? "s" : ""}</span><span><i className="legend-lost" />{filteredLost} perdu{filteredLost > 1 ? "s" : ""}</span></div></div>
            <div className="donut-wrap">{filteredStats.length ? <><ResponsiveContainer width="100%" height="100%"><PieChart><Pie data={pieData} dataKey="value" nameKey="name" innerRadius="67%" outerRadius="91%" paddingAngle={2} stroke="none">{pieData.map((entry) => <Cell key={entry.name} fill={entry.color} />)}</Pie><Tooltip formatter={(value) => [`${value} pari${Number(value) > 1 ? "s" : ""}`, ""]} contentStyle={{ background: "#11100d", border: "1px solid rgba(236,196,105,.22)", borderRadius: 8 }} /></PieChart></ResponsiveContainer><div className="donut-center"><strong>{filteredSuccess}%</strong><span>de réussite</span></div></> : <div className="chart-empty">Pas encore de pari terminé pour ce filtre.</div>}</div>
          </section>
          <section className="glass-card stats-card"><div className="section-head"><div><span className="eyebrow">PAR SPORT ET MARCHÉ</span><h2>Performance détaillée</h2></div></div><div className="stat-table"><div className="stat-row head"><span>Sport</span><span>Marché</span><span>Paris</span><span>Réussite</span><span>Cote moy.</span></div>{marketStats.map((m) => <div className="stat-row" key={`${m.sport}-${m.market}`}><strong>{m.sport}</strong><strong>{m.market}</strong><span>{m.played}</span><span><i style={{ width: `${Math.round(m.won / m.played * 100)}%` }} />{Math.round(m.won / m.played * 100)}%</span><span>{formatOdds(m.odds / m.played)}</span>{m.played < 10 && <small className="sample-warning">Échantillon limité</small>}</div>)}</div><p className="stat-note">Le solde et le ROI sont calculés au niveau des combinés avec une mise fixe de 1 unité. Les composants d’un Bet Builder restent séparés pour l’analyse des marchés, sans multiplier artificiellement sa rentabilité.</p></section>
        </div>}

        {view === "lessons" && <div className="content lessons-page">
          <div className="history-title"><div><span className="eyebrow">RETOUR D’EXPÉRIENCE</span><h2>Leçons des tickets perdus</h2></div><span className={`decision-badge ${currentLossStreak >= 2 ? "stop" : "ready"}`}>{currentLossStreak >= 2 ? "STOP — PAUSE" : "MÉTHODE ACTIVE"}</span></div>
          <section className="lesson-summary"><article className="glass-card"><AlertTriangle size={24} /><div><span>Pertes à ne pas dépasser</span><strong>2 consécutives</strong><small>Au deuxième échec, on interrompt la série et on réévalue.</small></div></article><article className="glass-card"><BookOpen size={24} /><div><span>Erreurs documentées</span><strong>{lostSelections.length}</strong><small>Chaque sélection perdue nourrit la prochaine analyse.</small></div></article></section>
          <section className="lesson-list">{lostSelections.length ? lostSelections.map((selection) => <article className="glass-card lesson-card" key={`${selection.ticketTitle}-${selection.id}`}><div className="lesson-meta"><span>{selection.sport}</span><time>{formatDate(selection.ticketDate)}</time></div><h3>{selection.selection_label}</h3><p>{selection.event_name} · {selection.market_type} · cote {formatOdds(selection.odds)}</p>{selection.referee && <small>Arbitre : {selection.referee}</small>}<ul>{(selection.rationale || "Résultat non conforme au scénario prévu.").split("\n").map((point, index) => <li key={index}>{point.replace(/^[•✓✕]\s*/, "")}</li>)}</ul><button onClick={() => { const ticket = tickets.find((item) => item.title === selection.ticketTitle); if (ticket) { setExpanded(ticket.id); setView("history"); } }}>Ouvrir {selection.ticketTitle}</button></article>) : <div className="glass-card empty">Aucune sélection perdue à analyser.</div>}</section>
        </div>}
      </section>
    </main>
  );
}
