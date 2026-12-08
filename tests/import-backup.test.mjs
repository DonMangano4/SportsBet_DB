import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync, readdirSync } from 'node:fs';
import { buildImportSql, sqlValue } from '../scripts/import-backup.mjs';

function freshDb() {
  const db = new DatabaseSync(':memory:');
  for (const name of readdirSync('drizzle').filter((n) => /^\d+_.*\.sql$/.test(n) && !n.includes('_combine_')).sort())
    for (const s of readFileSync(`drizzle/${name}`, 'utf8').split('--> statement-breakpoint')) if (s.trim()) db.exec(s);
  return db;
}
const backup = [{
  id: 7, owner_email: 'a@b.c', external_id: null, ticket_date: '2026-10-01', ticket_time: null, title: "Combiné d'essai", sport: 'Football',
  status: 'won', total_odds: 2.1, stake: 50, source: 'manual', note: "l'apostrophe ; point-virgule", created_at: '2026-10-01T10:00:00Z',
  selections: [{ id: 70, sort_order: 0, sport: 'Football', event_name: 'A – B', market_type: 'Buts match', selection_label: "Plus de 2,5 buts", odds: 1.5, status: 'won', model_probability: 0.8, builder_components: [{ k: 1 }] }],
}];

test('sqlValue escapes quotes and nulls', () => {
  assert.equal(sqlValue("l'a"), "'l''a'"); assert.equal(sqlValue(null), 'NULL'); assert.equal(sqlValue(1.5), '1.5');
  assert.throws(() => sqlValue(NaN));
});
test('backup round-trips into a fresh migrated database, idempotently', () => {
  const db = freshDb(); const sql = buildImportSql(backup);
  db.exec(sql); db.exec(sql);
  assert.equal(db.prepare('SELECT COUNT(*) c FROM tickets').get().c, 1);
  assert.equal(db.prepare('SELECT COUNT(*) c FROM selections').get().c, 1);
  assert.equal(db.prepare('SELECT note FROM tickets').get().note, "l'apostrophe ; point-virgule");
  const s = db.prepare('SELECT * FROM selections').get();
  assert.equal(s.ticket_id, 7); assert.equal(s.model_probability, 0.8); assert.equal(s.builder_components, '[{"k":1}]');
});
test('incomplete backups are refused', () => {
  assert.throws(() => buildImportSql({}), /liste de tickets/);
  assert.throws(() => buildImportSql([{ id: 1 }]), /incomplète/);
});
