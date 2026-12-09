"use client";

import { useMemo } from "react";
import { brierScores, closingLineValue, legStats, oddsBandStats, streakProbability, type FamilyStats, type TicketWithLegs } from "@/lib/leg-stats";

const pct = (value: number, digits = 0) => `${(value * 100).toFixed(digits)} %`;
const points = (value: number) => `${value >= 0 ? "+" : "−"}${Math.abs(value * 100).toFixed(1)} pts`;

const VERDICT_LABEL: Record<FamilyStats["verdict"], string> = {
  insufficient: "Échantillon trop petit",
  no_edge_detected: "Pas d’avantage démontré",
  above_market: "Au-dessus du marché",
  below_market: "Sous le marché",
};
const VERDICT_COLOR: Record<FamilyStats["verdict"], string> = {
  insufficient: "#9a9388", no_edge_detected: "#bd9550", above_market: "#58c989", below_market: "#df6268",
};
const ROW_COLUMNS = "1.5fr .5fr .7fr .8fr .8fr 1fr 1.3fr";

type Props = { tickets: readonly TicketWithLegs[]; eyebrow?: string; title?: string; showStreak?: boolean };

export default function LegReliability({ tickets, eyebrow = "FIABILITÉ STATISTIQUE", title = "La méthode bat-elle le marché ?", showStreak = true }: Props) {
  const { overall, families, bands, brier, clv, ticketHitRate, settledTickets } = useMemo(() => {
    const stats = legStats(tickets);
    const settled = tickets.filter((ticket) => ticket.status === "won" || ticket.status === "lost");
    return {
      ...stats, bands: oddsBandStats(tickets), brier: brierScores(tickets), clv: closingLineValue(tickets), settledTickets: settled.length,
      ticketHitRate: settled.length ? settled.filter((ticket) => ticket.status === "won").length / settled.length : 0,
    };
  }, [tickets]);

  if (!overall.legs) return null;
  return (
    <section className="glass-card stats-card" aria-labelledby={`leg-reliability-${eyebrow}`}>
      <div className="section-head"><div><span className="eyebrow">{eyebrow}</span><h2 id={`leg-reliability-${eyebrow}`}>{title}</h2></div></div>
      <p className="stat-note" style={{ fontSize: 13, color: "var(--muted)", marginTop: 14 }}>
        Chaque jambe est comparée à la probabilité implicite de sa cote. Sur {overall.legs} jambes réglées : <strong>{pct(overall.hitRate, 1)}</strong> de réussite
        pour {pct(overall.impliedRate, 1)} attendus ({points(overall.edge)}), intervalle à 95 % : {pct(overall.low)} – {pct(overall.high)}.
        {overall.verdict === "no_edge_detected" || overall.verdict === "insufficient" ? " Cet écart reste compatible avec le hasard." : ""}
      </p>
      {showStreak && settledTickets > 0 && ticketHitRate > 0 && (
        <p className="stat-note" style={{ fontSize: 13, color: "var(--muted)" }}>
          À {pct(ticketHitRate, 1)} de tickets gagnants, enchaîner 5 victoires arrive environ {pct(streakProbability(ticketHitRate, 5), 1)} du temps.
        </p>
      )}
      <div className="performance-table-scroll" role="region" aria-label="Fiabilité par famille de marché" tabIndex={0}>
        <div className="stat-table" style={{ minWidth: 640 }}>
          <div className="stat-row head" style={{ gridTemplateColumns: ROW_COLUMNS }}><span>Marché</span><span>Jambes</span><span>Réel</span><span>Implicite</span><span>Écart</span><span>IC 95 %</span><span>Lecture</span></div>
          {families.map((row) => (
            <div className="stat-row" style={{ gridTemplateColumns: ROW_COLUMNS }} key={row.family}>
              <span>{row.family}</span><span>{row.legs}</span><span>{pct(row.hitRate)}</span><span>{pct(row.impliedRate)}</span>
              <span>{points(row.edge)}</span><span>{pct(row.low)} – {pct(row.high)}</span>
              <span style={{ color: VERDICT_COLOR[row.verdict] }}>{VERDICT_LABEL[row.verdict]}</span>
            </div>
          ))}
        </div>
      </div>
      {bands.length > 0 && (
        <div className="performance-table-scroll" role="region" aria-label="Fiabilité par tranche de cote" tabIndex={0}>
          <div className="stat-table" style={{ minWidth: 640 }}>
            <div className="stat-row head" style={{ gridTemplateColumns: ROW_COLUMNS }}><span>Tranche de cote</span><span>Jambes</span><span>Réel</span><span>Implicite</span><span>Écart</span><span>IC 95 %</span><span>Lecture</span></div>
            {bands.map((row) => (
              <div className="stat-row" style={{ gridTemplateColumns: ROW_COLUMNS }} key={row.family}>
                <span>{row.family}</span><span>{row.legs}</span><span>{pct(row.hitRate)}</span><span>{pct(row.impliedRate)}</span>
                <span>{points(row.edge)}</span><span>{pct(row.low)} – {pct(row.high)}</span>
                <span style={{ color: VERDICT_COLOR[row.verdict] }}>{VERDICT_LABEL[row.verdict]}</span>
              </div>
            ))}
          </div>
        </div>
      )}
      <p className="stat-note">En dessous de 30 jambes par marché, aucune conclusion n’est tirée. Le taux observé peut varier de plusieurs points par simple hasard.</p>
      <p className="stat-note">
        {brier.modelLegs
          ? `Brier modèle : ${brier.model?.toFixed(3)} sur ${brier.modelLegs} jambes${brier.marketLegs ? ` · marché : ${brier.market?.toFixed(3)} (plus bas = mieux ; 0,250 = pile ou face)` : ""}.`
          : "Brier : aucune probabilité de modèle enregistrée pour l’instant."}
        {" "}
        {clv.legs && clv.average != null
          ? `CLV moyen : ${points(clv.average)} sur ${clv.legs} jambes (${pct(clv.positiveShare ?? 0)} au-dessus de la clôture).`
          : "CLV : aucune cote de clôture enregistrée pour l’instant."}
      </p>
    </section>
  );
}
