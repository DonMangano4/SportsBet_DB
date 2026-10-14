"use client";

import { useMemo, useState } from "react";

type Match = { id: number; date: string; home: string; away: string; homeGoals: number | null; awayGoals: number | null; finished: boolean };
type League = { code: string; name: string };

function dayKey(value: string) {
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? "" : d.toISOString().slice(0, 10);
}

export default function CoverageDiagnostics({ leagues, league, matches, loading, source, fetchedAt }: {
  leagues: League[]; league: string; matches: Match[]; loading: boolean; source: string; fetchedAt: string;
}) {
  const [view, setView] = useState<"today" | "next" | "missing" | "all">("today");
  const [reports, setReports] = useState<Record<string, "correct" | "incorrect">>({});
  const reviewKey = (id: number) => `${league}:${id}`;
  const [referenceDay, setReferenceDay] = useState(() => new Date().toISOString().slice(0, 10));
  const today = referenceDay;
  const selected = useMemo(() => {
    const now = Date.parse(today + "T00:00:00Z");
    const end = now + 24 * 60 * 60 * 1000;
    if (!today) return [];
    return matches.filter(m => {
      const time = Date.parse(m.date || "");
      const malformed = !m.home || m.home === "?" || !m.away || m.away === "?" ||
        !Number.isFinite(time) || (m.finished && (m.homeGoals === null || m.awayGoals === null));
      if (view === "missing") return malformed;
      if (view === "today") return Number.isFinite(time) && time >= now && time < end;
      if (view === "next") return Number.isFinite(time) && time >= end && !m.finished;
      return true;
    }).sort((a,b) => Date.parse(a.date || "") - Date.parse(b.date || "")).slice(0,250);
  }, [matches, today, view]);
  const missing = matches.filter(m => !m.home || m.home === "?" || !m.away || m.away === "?" ||
    !dayKey(m.date) || (m.finished && (m.homeGoals === null || m.awayGoals === null)));
  const reviewed = Object.entries(reports).filter(([key,v]) => key.startsWith(league + ":") && v === "incorrect").length;
  const frame: React.CSSProperties = { border:"1px solid #2d4e64", background:"rgba(9,19,29,.91)",padding:18,borderRadius:12,marginTop:16 };
  const input: React.CSSProperties = { background:"#132331",color:"#ecf5fa",padding:9,border:"1px solid #4b7386",borderRadius:8 };
  function downloadReview() {
    const payload = { generated_at: new Date().toISOString(), source, competition: league, reference_date:today,
      scope:"Local browser session only; not submitted or persisted on the server.",
      reviews: Object.entries(reports).filter(([key]) => key.startsWith(league + ":")).map(([key, decision]) => ({ id: key.slice(league.length + 1), decision })) };
    const blob = new Blob([JSON.stringify(payload,null,2)], { type:"application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a"); a.href=url; a.download="matchlens-review-"+league+".json";a.click();URL.revokeObjectURL(url);
  }
  return <section style={frame}>
    <h2 style={{fontSize:20,marginBottom:8}}>Diagnostic de couverture · {source}</h2>
    <p style={{fontSize:13,color:"#acbfcc"}}>Compétitions découvertes : {leagues.length} · Matchs du championnat sélectionné : {matches.length} · Anomalies détectées : {missing.length} · Signalements incorrects : {reviewed}</p>
    <p style={{fontSize:12,color:"#aac0cc"}}>Dernière consultation navigateur : {fetchedAt || "non chargée"} · Cela ne prouve pas la date réelle de mise à jour du fournisseur. Le collecteur GitHub Actions est indépendant de cette page.</p>
    <div style={{display:"flex",gap:10,flexWrap:"wrap",alignItems:"center",margin:"12px 0"}}>
      <label>Date (UTC) <input type="date" style={input} value={referenceDay} onChange={e=>setReferenceDay(e.target.value)} /></label>
      <label>Affichage <select style={input} value={view} onChange={e=>setView(e.target.value as typeof view)}><option value="today">Matchs du jour</option><option value="next">Prochains matchs</option><option value="missing">Données incomplètes</option><option value="all">Tous les matchs</option></select></label>
      <button style={input} disabled={!Object.keys(reports).some(key => key.startsWith(league + ":"))} onClick={downloadReview}>Exporter les vérifications JSON</button>
    </div>
    {!league ? <p>Choisis d’abord une compétition ci-dessus.</p> : loading ? <p>Collecte en cours…</p> : selected.length === 0 ? <p>Aucun match dans ce filtre. Cela ne démontre pas que le calendrier est complet.</p> :
      <div style={{maxHeight:460,overflowY:"auto"}}>
        {selected.map(m=><div key={m.id} style={{display:"flex",flexWrap:"wrap",alignItems:"center",justifyContent:"space-between",gap:10,padding:"10px 0",borderBottom:"1px solid #263f50"}}>
          <div><strong>{m.home} — {m.away}</strong><div style={{fontSize:12,color:"#a8bfcb"}}>{dayKey(m.date) ? new Date(m.date).toLocaleString("fr-BE") : "Date invalide ou absente"} · {m.finished ? `Terminé ${m.homeGoals ?? "?"}–${m.awayGoals ?? "?"}` : "À jouer / non confirmé"} · ID {m.id}</div></div>
          <label style={{fontSize:12}}>Vérification <select style={input} value={reports[reviewKey(m.id)] || ""} onChange={e=>setReports(prev=>({...prev,[reviewKey(m.id)]:e.target.value as "correct" | "incorrect"}))}><option value="">Non vérifié</option><option value="correct">Correct</option><option value="incorrect">Incorrect</option></select></label>
        </div>)}
      </div>}
    <p style={{marginTop:12,fontSize:12,color:"#a8bfcb"}}>Les vérifications sont conservées uniquement pendant cette session de page et peuvent être exportées; aucune correction n’est envoyée à GitHub ni à la production. Les matchs non présents chez la source ne peuvent pas être détectés automatiquement sans source de référence indépendante.</p>
  </section>;
}
