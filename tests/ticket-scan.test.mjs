import test from "node:test";
import assert from "node:assert/strict";
import { normaliseScan, classifyMarket } from "../lib/ticket-scan.ts";

test("capture Betano : triple du 08/12", () => {
  const scan = normaliseScan({ bet_id: "200 014 99", total_odds: "2,07", stake: 50, legs: [
    { sport: "Football", event: "Napoli - Club Brugge", market: "Total de buts - Club Brugge", selection: "Plus de 0.5", odds: "1,21" },
    { sport: "Football", event: "Millwall vs Sheffield United", market: "Total de buts", selection: "Plus de 1.5", odds: 1.33 },
    { sport: "Football", event: "West Ham – Middlesbrough", market: "Buts Middlesbrough", selection: "Middlesbrough +0,5 buts", odds: 1.29 },
  ] });
  assert.equal(scan.legs.length, 3);
  assert.equal(scan.legs[0].eventName, "Napoli – Club Brugge");
  assert.equal(scan.legs[0].marketType, "Buts équipe");
  assert.equal(scan.legs[0].line, 0.5);
  assert.equal(scan.legs[1].marketType, "Buts match");
  assert.equal(scan.legs[1].line, 1.5);
  assert.equal(scan.legs[2].direction, "Plus de");
  assert.equal(scan.totalOdds, 2.07);
  assert.equal(scan.betId, "20001499");
  assert.deepEqual(scan.warnings, []);
});

test("capture Betano : réponse en texte, cote incohérente et lignes illisibles", () => {
  const scan = normaliseScan('Voici : {"total_odds": 5, "legs": [{"event":"A - B","selection":"A +1,5 buts","odds":1.4},{"event":"","selection":"x","odds":2}]}');
  assert.equal(scan.legs.length, 1);
  assert.ok(scan.warnings.length >= 2);
  assert.equal(normaliseScan("n'importe quoi").legs.length, 0);
});

test("classification volley et cartons", () => {
  assert.equal(classifyMarket("Handicap de sets", "Pologne -1,5", "Volleyball").marketType, "Handicap sets");
  assert.equal(classifyMarket("Cartons - AS Roma", "Plus de 2.5", "Football").marketType, "Cartons équipe");
  assert.equal(classifyMarket("Total de buts", "Moins de 3.5", "Football").direction, "Moins de");
});
