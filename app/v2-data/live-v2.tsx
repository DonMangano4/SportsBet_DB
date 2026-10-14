"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import CoverageDiagnostics from "./coverage-diagnostics";

type League = { code: string; name: string };
type Match = { id: number; date: string; home: string; away: string; homeGoals: number | null; awayGoals: number | null; finished: boolean };
const currentYear = new Date().getUTCFullYear();

export default function LiveV2() {
  const requestId = useRef(0);
  const [season, setSeason] = useState(currentYear);
  const [leagues, setLeagues] = useState<League[]>([]);
  const [league, setLeague] = useState("");
  const [matches, setMatches] = useState<Match[]>([]);
  const [team, setTeam] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [updated, setUpdated] = useState("");
  useEffect(() => {
    let cancelled = false;
    requestId.current += 1;
    setLoading(false); setUpdated(""); setTeam("");
    setLeague(""); setMatches([]); setLeagues([]); setError("");
    fetch("/api/v2-data?type=leagues&season=" + season, { signal: AbortSignal.timeout(20000) })
      .then(async r => { const data = await r.json(); if (!r.ok) throw new Error(data.error || "Erreur"); return data; })
      .then(data => { if (!cancelled) setLeagues(data.leagues); })
      .catch(e => { if (!cancelled) setError(e.message); });
    return () => { cancelled = true; };
  }, [season]);

  async function loadMatches(code: string) {
    const id = ++requestId.current;
    setUpdated(""); setLoading(false);
    setLeague(code); setTeam(""); setMatches([]); setError("");
    if (!code) return;
    setLoading(true);
    try {
      const response = await fetch("/api/v2-data?type=matches&season=" + season + "&league=" + encodeURIComponent(code), { signal: AbortSignal.timeout(20000) });
      const data = await response.json();
      if (id !== requestId.current) return;
      if (!response.ok) throw new Error(data.error || "Collecte impossible");
      setMatches(data.matches); setUpdated(new Date().toLocaleString("fr-BE"));
    } catch (e) { if (id === requestId.current) setError(e instanceof Error ? e.message : "Erreur"); }
    finally { if (id === requestId.current) setLoading(false); }
  }

  const finished = useMemo(() => matches.filter(m => m.finished && m.homeGoals !== null && m.awayGoals !== null && m.date && !Number.isNaN(Date.parse(m.date)) &&
    Date.parse(m.date) <= Date.now()), [matches]);
  const teams = useMemo(() => Array.from(new Set(matches.flatMap(m => [m.home, m.away]))).filter(t => t !== "?").sort(), [matches]);
  const lastTen = useMemo(() => finished.filter(m => m.home === team || m.away === team)
    .sort((a,b) => Date.parse(b.date) - Date.parse(a.date)).slice(0,10), [finished, team]);
  function rate(predicate: (m: Match) => boolean) {
    return lastTen.length ? `${lastTen.filter(predicate).length}/${lastTen.length} (${Math.round(100 * lastTen.filter(predicate).length / lastTen.length)} %)` : "—";
  }
  const scored = (m: Match) => m.home === team ? m.homeGoals! : m.awayGoals!;
  const total = (m: Match) => m.homeGoals! + m.awayGoals!;
  const panel: React.CSSProperties = { border: "1px solid rgba(109,190,235,.3)", background: "rgba(9,13,18,.85)", padding: 22, borderRadius: 14, marginBottom: 16 };
  const input: React.CSSProperties = { background: "#101c27", color: "#f2f8ff", padding: 10, border: "1px solid #44718a", borderRadius: 8, maxWidth: "100%" };
  return <main style={{minHeight:"100vh",padding:"30px max(20px, 5vw)",background:"#080b10",color:"#f2f8ff"}}>
    <a href="/" style={{color:"#9bdcff"}}>← Retour à MatchLens</a>
    <h1 style={{fontSize:30,margin:"22px 0 8px"}}>MatchLens · Laboratoire V2</h1>
    <p style={{color:"#b6c5d0",maxWidth:800}}>Données directement récupérées depuis OpenLigaDB. Ce module expérimental affiche les résultats réellement disponibles : il ne fournit ni cotes, ni probabilités calibrées, ni conseils de paris.</p>
    <section style={panel}>
      <div style={{display:"flex",gap:16,flexWrap:"wrap",alignItems:"end"}}>
        <label> Saison<br/><select style={input} value={season} onChange={e=>setSeason(Number(e.target.value))}><option value={currentYear}>{currentYear}/{currentYear+1}</option><option value={currentYear-1}>{currentYear-1}/{currentYear}</option></select></label>
        <label> Compétition ({leagues.length} découvertes)<br/><select style={{...input,minWidth:280}} value={league} onChange={e=>void loadMatches(e.target.value)}><option value="">Choisir une compétition</option>{leagues.map(l=><option key={l.code} value={l.code}>{l.name} ({l.code})</option>)}</select></label>
        <button style={{...input,cursor:"pointer"}} disabled={!league || loading} onClick={()=>void loadMatches(league)}>{loading?"Chargement…":"Actualiser"}</button>
      </div>
      {error && <p role="alert" style={{color:"#ff9ca1"}}>Erreur : {error}</p>}
      {updated && <p style={{fontSize:12,color:"#a8b5c0"}}>Dernière consultation : {updated} · Les réponses serveur peuvent être mises en cache pendant une heure.</p>}
    </section>
    <section style={panel}>
      <h2 style={{fontSize:20,marginBottom:12}}>Couverture de la compétition</h2>
      <p>{matches.length} matchs récupérés · {finished.length} terminés et datés · {teams.length} équipes identifiées</p>
      <label>Équipe<br/><select style={{...input,minWidth:280}} value={team} onChange={e=>setTeam(e.target.value)}><option value="">Choisir une équipe</option>{teams.map(t=><option key={t}>{t}</option>)}</select></label>
    </section>
    <CoverageDiagnostics leagues={leagues} league={league} matches={matches} loading={loading} source="OpenLigaDB" fetchedAt={updated} />
    {team && <section style={panel}>
      <h2 style={{fontSize:20,marginBottom:12}}>{team} · {lastTen.length}/10 derniers matchs</h2>
      {lastTen.length < 10 && <p style={{color:"#ffd39b"}}>Couverture incomplète : moins de 10 rencontres dans cette compétition et cette saison.</p>}
      <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(180px,1fr))",gap:12,marginBottom:20}}>
        {[
          ["Équipe +0,5 but",rate(m=>scored(m)>=1)],
          ["Équipe +1,5 but",rate(m=>scored(m)>=2)],
          ["Match +1,5 buts",rate(m=>total(m)>=2)],
          ["Match +2,5 buts",rate(m=>total(m)>=3)],
          ["Match -2,5 buts",rate(m=>total(m)<=2)],
          ["BTTS Oui",rate(m=>m.homeGoals!>0 && m.awayGoals!>0)],
          ["BTTS Non",rate(m=>m.homeGoals===0 || m.awayGoals===0)],
        ].map(([name,value])=><div key={name} style={{border:"1px solid #2b4555",borderRadius:9,padding:14}}><div style={{color:"#b6c5d0",fontSize:13}}>{name}</div><strong>{value}</strong></div>)}
      </div>
      <h3 style={{marginBottom:8}}>Matchs utilisés dans le calcul</h3>
      {lastTen.map(m=><p key={m.id} style={{borderBottom:"1px solid #263847",padding:"7px 0"}}>{new Date(m.date).toLocaleDateString("fr-BE")} · {m.home} {m.homeGoals}–{m.awayGoals} {m.away}</p>)}
      <p style={{fontSize:12,color:"#a8b5c0"}}>Les matchs des autres compétitions et des saisons précédentes ne sont pas encore réunis ici. Fréquence observée ≠ probabilité future.</p>
    </section>}
  </main>;
}

