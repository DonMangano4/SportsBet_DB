"use client";

import { useEffect, useMemo, useState } from "react";
import { BarChart3, CalendarDays, ChevronDown, CirclePlus, Clock3, History, LayoutDashboard, Menu, Search, ShieldCheck, Trash2, Trophy, Volleyball, X } from "lucide-react";

type Component = { marketType: string; selectionLabel: string; direction?: string; line?: number };
type Selection = { id: number; sport: string; event_name: string; market_type: string; selection_label: string; odds: number; status: string; score?: string; rationale?: string; builder_components: Component[] };
type Ticket = { id: number; external_id?: string; ticket_date: string; ticket_time?: string; title: string; sport: string; status: string; total_odds: number; source: string; selections: Selection[] };
type DraftSelection = { sport: string; eventName: string; marketType: string; direction: string; line: string; selectionLabel: string; odds: string; rationale: string };
type CalendarMatch = { country: string; league: string; date: string; home_team: string; away_team: string };

const statusMeta: Record<string, { label: string; cls: string }> = {
  won: { label: "Gagné", cls: "won" }, lost: { label: "Perdu", cls: "lost" },
  pending: { label: "En attente", cls: "pending" }, void: { label: "Exclu", cls: "void" },
};
const nav = [
  { id: "dashboard", label: "Accueil", icon: LayoutDashboard },
  { id: "create", label: "Créer un combiné", icon: CirclePlus },
  { id: "calendar", label: "Calendrier", icon: CalendarDays },
  { id: "history", label: "Mes paris", icon: History },
  { id: "stats", label: "Statistiques", icon: BarChart3 },
];
const footballMarkets = ["Buts équipe", "Buts match", "Résultat du match", "Cartons équipe", "Cartons match", "Corners", "Tirs cadrés", "Fautes", "Bet Builder"];
const volleyMarkets = ["Handicap sets", "Total de sets", "Vainqueur du match", "Score exact en sets", "Points équipe", "Total de points"];
const blankSelection = (): DraftSelection => ({ sport: "Football", eventName: "", marketType: "Buts équipe", direction: "Plus de", line: "1.5", selectionLabel: "", odds: "", rationale: "" });

function formatDate(value: string) {
  return new Intl.DateTimeFormat("fr-BE", { day: "2-digit", month: "2-digit", year: "numeric" }).format(new Date(value + "T12:00:00"));
}
function formatOdds(value: number) { return Number(value).toFixed(2).replace(".", ","); }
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
  const [search, setSearch] = useState("");
  const [league, setLeague] = useState("Toutes");
  const [date, setDate] = useState("2026-09-02");
  const [title, setTitle] = useState("Mon combiné");
  const [drafts, setDrafts] = useState<DraftSelection[]>([blankSelection()]);
  const [saving, setSaving] = useState(false);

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
  const current = tickets.find((ticket) => ticket.status === "pending");
  const allMarkets = useMemo(() => tickets.flatMap((t) => t.selections.flatMap((s) => s.builder_components?.length ? s.builder_components.map((c) => ({ market: c.marketType, status: s.status, odds: s.odds })) : [{ market: s.market_type, status: s.status, odds: s.odds }])), [tickets]);
  const marketStats = useMemo(() => Object.values(allMarkets.reduce((acc, row) => {
    acc[row.market] ??= { market: row.market, played: 0, won: 0, odds: 0 };
    acc[row.market].played++; acc[row.market].won += row.status === "won" ? 1 : 0; acc[row.market].odds += row.odds;
    return acc;
  }, {} as Record<string, { market: string; played: number; won: number; odds: number }>)).sort((a, b) => b.played - a.played), [allMarkets]);
  const leagues = useMemo(() => ["Toutes", ...Array.from(new Set(matches.map((m) => m.league))).sort()], [matches]);
  const filteredMatches = useMemo(() => matches.filter((m) => {
    const q = search.toLowerCase();
    return (!date || m.date === date) && (league === "Toutes" || m.league === league) && (!q || `${m.home_team} ${m.away_team} ${m.league}`.toLowerCase().includes(q));
  }).slice(0, 80), [matches, search, league, date]);
  const draftTotal = drafts.reduce((acc, item) => acc * (Number(item.odds.replace(",", ".")) || 1), 1);

  const updateDraft = (index: number, key: keyof DraftSelection, value: string) => setDrafts((items) => items.map((item, i) => i === index ? { ...item, [key]: value, ...(key === "sport" ? { marketType: value === "Volley" ? "Handicap sets" : "Buts équipe" } : {}) } : item));
  const submitTicket = async () => {
    if (!title || drafts.some((d) => !d.eventName || !d.selectionLabel || !d.odds)) return;
    setSaving(true);
    const payload = { ticketDate: date, title, status: "pending", source: "manual", sport: new Set(drafts.map((d) => d.sport)).size > 1 ? "Multi-sports" : drafts[0].sport, selections: drafts.map((d) => ({ ...d, line: Number(d.line) || null, odds: Number(d.odds.replace(",", ".")), status: "pending" })) };
    const response = await fetch("/api/tickets", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(payload) });
    setSaving(false);
    if (response.ok) { setDrafts([blankSelection()]); setTitle("Mon combiné"); await loadTickets(); setView("history"); }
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

  return (
    <main className="app-shell">
      <div className="backdrop" />
      <aside className={`sidebar ${mobileNav ? "open" : ""}`}>
        <div className="brand"><div className="brand-mark">M</div><div><strong>MangaBet</strong><span>SportsBet DB</span></div></div>
        <nav>{nav.map((item) => <button key={item.id} className={view === item.id ? "active" : ""} onClick={() => { setView(item.id); setMobileNav(false); }}><item.icon size={19} /><span>{item.label}</span></button>)}</nav>
        <div className="privacy"><ShieldCheck size={18} /><div><strong>Espace privé</strong><span>{displayName}</span></div></div>
        <a className="signout" href="/signout-with-chatgpt?return_to=/">Se déconnecter</a>
      </aside>
      {mobileNav && <button className="mobile-overlay" aria-label="Fermer le menu" onClick={() => setMobileNav(false)} />}

      <section className="main-panel">
        <header className="topbar">
          <button className="menu-button" aria-label="Ouvrir le menu" onClick={() => setMobileNav(true)}><Menu /></button>
          <div><p>SPORTSBET DB</p><h1>{nav.find((item) => item.id === view)?.label}</h1></div>
          <div className="live-pill"><span /> Données personnelles</div>
        </header>

        {view === "dashboard" && <div className="content dashboard">
          <section className="hero-card">
            <div><span className="eyebrow">TABLEAU DE BORD</span><h2>Décider moins. Analyser mieux.</h2><p>Tes tickets, tes marchés et les leçons qui améliorent les prochains choix.</p></div>
            <button className="primary" onClick={() => setView("create")}><CirclePlus size={18} /> Nouveau combiné</button>
          </section>
          <section className="kpi-grid">
            <article><span>Tickets suivis</span><strong>{tickets.length}</strong><small>{current ? "1 combiné en cours" : "Aucun en attente"}</small></article>
            <article><span>Taux de réussite</span><strong>{success}%</strong><small>{won} gagné{won > 1 ? "s" : ""} sur {settled.length}</small></article>
            <article><span>Marchés analysés</span><strong>{allMarkets.length}</strong><small>Bet Builders détaillés</small></article>
            <article><span>Matchs disponibles</span><strong>{matches.length.toLocaleString("fr-BE")}</strong><small>{leagues.length - 1} compétitions</small></article>
          </section>
          {current && <section className="glass-card current-ticket">
            <div className="section-head"><div><span className="eyebrow"><Clock3 size={14} /> EN COURS</span><h3>{current.title}</h3></div><strong className="odds">{formatOdds(current.total_odds)}</strong></div>
            <div className="selection-grid">{current.selections.map((s) => <article key={s.id}><div className="sport-icon">⚽</div><div><strong>{s.selection_label}</strong><span>{s.event_name}</span></div><b>{formatOdds(s.odds)}</b></article>)}</div>
          </section>}
          <section className="dashboard-lower">
            <article className="glass-card"><div className="section-head"><h3>Derniers résultats</h3><button onClick={() => setView("history")}>Tout voir</button></div>{tickets.filter((t) => t.status !== "pending").slice(0, 4).map((t) => <div className="compact-ticket" key={t.id}><span className={`status-dot ${statusMeta[t.status]?.cls}`} /><div><strong>{t.title}</strong><span>{t.selections.length} sélections · {formatDate(t.ticket_date)}</span></div><b>{formatOdds(t.total_odds)}</b></div>)}</article>
            <article className="glass-card insight"><span className="eyebrow">SIGNAL ACTUEL</span><Trophy size={28} /><h3>Les buts d’équipe dominent</h3><p>Ton historique confirme que ce marché est le cœur de ta stratégie. Le volley est désormais analysé séparément.</p></article>
          </section>
        </div>}

        {view === "create" && <div className="content">
          <section className="glass-card create-card">
            <div className="section-head"><div><span className="eyebrow">NOUVEAU TICKET</span><h2>Construire un combiné</h2></div><div className="total-preview"><span>Cote totale</span><strong>{formatOdds(draftTotal)}</strong></div></div>
            <div className="ticket-fields"><label>Date<input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></label><label>Nom du ticket<input value={title} onChange={(e) => setTitle(e.target.value)} /></label></div>
            <div className="draft-list">{drafts.map((draft, index) => <article className="draft-selection" key={index}>
              <div className="draft-number">SÉLECTION {index + 1}</div><button className="remove" aria-label="Supprimer la sélection" onClick={() => setDrafts((items) => items.filter((_, i) => i !== index))} disabled={drafts.length === 1}><X size={17} /></button>
              <div className="form-grid">
                <label>Sport<select value={draft.sport} onChange={(e) => updateDraft(index, "sport", e.target.value)}><option>Football</option><option>Volley</option></select></label>
                <label>Match<input placeholder={draft.sport === "Volley" ? "Belgique (F) – Allemagne (F)" : "Équipe A – Équipe B"} value={draft.eventName} onChange={(e) => updateDraft(index, "eventName", e.target.value)} /></label>
                <label>Type de pari<select value={draft.marketType} onChange={(e) => updateDraft(index, "marketType", e.target.value)}>{(draft.sport === "Volley" ? volleyMarkets : footballMarkets).map((m) => <option key={m}>{m}</option>)}</select></label>
                <label>Sens<select value={draft.direction} onChange={(e) => updateDraft(index, "direction", e.target.value)}><option>Plus de</option><option>Moins de</option><option>Pour</option></select></label>
                <label>Ligne<input inputMode="decimal" value={draft.line} onChange={(e) => updateDraft(index, "line", e.target.value)} /></label>
                <label>Cote<input inputMode="decimal" placeholder="1,50" value={draft.odds} onChange={(e) => updateDraft(index, "odds", e.target.value)} /></label>
                <label className="wide">Sélection exacte<input placeholder="Ex. Allemagne (F) +1,5 set" value={draft.selectionLabel} onChange={(e) => updateDraft(index, "selectionLabel", e.target.value)} /></label>
                <label className="wide">Pourquoi ce pari ?<textarea placeholder="Solidité, value, statistiques et risques observés…" value={draft.rationale} onChange={(e) => updateDraft(index, "rationale", e.target.value)} /></label>
              </div>
            </article>)}</div>
            <div className="create-actions"><button className="secondary" onClick={() => setDrafts((items) => [...items, blankSelection()])}><CirclePlus size={17} /> Ajouter une sélection</button><button className="primary" disabled={saving} onClick={submitTicket}>{saving ? "Enregistrement…" : "Enregistrer le combiné"}</button></div>
          </section>
        </div>}

        {view === "calendar" && <div className="content"><section className="glass-card calendar-card">
          <div className="section-head"><div><span className="eyebrow">11 106 RENCONTRES</span><h2>Calendrier 2026–2027</h2></div></div>
          <div className="filters"><label><Search size={17} /><input placeholder="Rechercher une équipe…" value={search} onChange={(e) => setSearch(e.target.value)} /></label><input type="date" value={date} onChange={(e) => setDate(e.target.value)} /><select value={league} onChange={(e) => setLeague(e.target.value)}>{leagues.map((l) => <option key={l}>{l}</option>)}</select></div>
          <div className="match-list">{filteredMatches.length ? filteredMatches.map((m, i) => <article key={i}><div><span>{m.country} · {m.league}</span><strong>{m.home_team} <em>—</em> {m.away_team}</strong></div><time>{formatDate(m.date)}</time></article>) : <div className="empty">Aucun match pour ces filtres.</div>}</div>
        </section></div>}

        {view === "history" && <div className="content">
          <div className="history-title"><div><span className="eyebrow">BIBLIOTHÈQUE</span><h2>Historique des paris</h2></div><button className="primary" onClick={() => setView("create")}><CirclePlus size={17} /> Ajouter</button></div>
          {loading ? <div className="glass-card empty">Chargement de l’historique…</div> : <div className="history-list">{tickets.map((ticket) => <article className="glass-card ticket-card" key={ticket.id}>
            <button className="ticket-summary" onClick={() => setExpanded(expanded === ticket.id ? null : ticket.id)}>
              <span className={`ticket-status ${statusMeta[ticket.status]?.cls}`}>{statusMeta[ticket.status]?.label}</span><div><strong>{ticket.title}</strong><span>{formatDate(ticket.ticket_date)}{ticket.ticket_time ? ` · ${ticket.ticket_time}` : ""} · {ticket.selections.length} sélections</span></div><div className="ticket-odds"><span>Cote</span><strong>{formatOdds(ticket.total_odds)}</strong></div><ChevronDown className={expanded === ticket.id ? "rotated" : ""} />
            </button>
            {expanded === ticket.id && <div className="ticket-detail">{ticket.selections.map((s) => <div className="history-selection" key={s.id}>
              <div className="sport-icon">{s.sport === "Volley" ? <Volleyball size={18} /> : "⚽"}</div><div className="selection-copy"><strong>{s.selection_label}</strong><span>{s.event_name} · {s.market_type}</span>{s.builder_components?.map((c, i) => <small key={i}>↳ {c.selectionLabel}</small>)}{s.rationale && <em>{s.rationale}</em>}</div><div className="score">{s.score ?? "—"}</div><b>{formatOdds(s.odds)}</b>
              <select aria-label="Statut de la sélection" value={s.status} onChange={(e) => updateSelection(ticket.id, s.id, e.target.value)}><option value="pending">En attente</option><option value="won">Gagné</option><option value="lost">Perdu</option><option value="void">Exclu</option></select>
            </div>)}<div className="ticket-footer"><span>{ticket.external_id ? `ID : ${ticket.external_id}` : "Ajout manuel"}</span><button className="danger-link" onClick={() => deleteTicket(ticket.id)}><Trash2 size={15} /> Supprimer</button></div></div>}
          </article>)}</div>}
        </div>}

        {view === "stats" && <div className="content">
          <section className="kpi-grid stats-kpi"><article><span>Combinés gagnés</span><strong>{won}</strong><small>sur {settled.length} terminés</small></article><article><span>Combinés perdus</span><strong>{settled.length - won}</strong><small>Leçons enregistrées</small></article><article><span>Meilleur taux</span><strong>{marketStats[0] ? Math.round(marketStats[0].won / marketStats[0].played * 100) : 0}%</strong><small>{marketStats[0]?.market ?? "—"}</small></article></section>
          <section className="glass-card stats-card"><div className="section-head"><div><span className="eyebrow">PAR MARCHÉ</span><h2>Performance détaillée</h2></div></div><div className="stat-table"><div className="stat-row head"><span>Marché</span><span>Paris</span><span>Réussite</span><span>Cote moy.</span></div>{marketStats.map((m) => <div className="stat-row" key={m.market}><strong>{m.market}</strong><span>{m.played}</span><span><i style={{ width: `${Math.round(m.won / m.played * 100)}%` }} />{Math.round(m.won / m.played * 100)}%</span><span>{formatOdds(m.odds / m.played)}</span></div>)}</div><p className="stat-note">Les composants d’un Bet Builder sont comptés séparément ici, mais sa cote n’est multipliée qu’une seule fois dans le combiné.</p></section>
        </div>}
      </section>
    </main>
  );
}
