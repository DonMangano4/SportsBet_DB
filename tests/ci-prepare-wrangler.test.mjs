import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { prepareWrangler } from '../scripts/ci-prepare-wrangler.mjs';

const base = readFileSync('wrangler.jsonc', 'utf8');
const ID = '123e4567-e89b-42d3-a456-426614174000';

test('injects the D1 id and Access variables, nothing else changes', () => {
  const out = prepareWrangler(base, { D1_ID: ID, CF_ACCESS_TEAM_DOMAIN: 'anthony.cloudflareaccess.com', CF_ACCESS_AUD: 'abc123', ADMIN_EMAIL: 'moi@example.com' });
  assert.ok(out.includes(`"database_id": "${ID}"`));
  assert.ok(out.includes('"CF_ACCESS_TEAM_DOMAIN": "anthony.cloudflareaccess.com"'));
  assert.ok(out.includes('"CF_ACCESS_AUD": "abc123"'));
  assert.ok(out.includes('"ADMIN_EMAIL": "moi@example.com"'));
  assert.ok(out.includes('"binding": "ASSETS"'));
});
test('empty values leave the file untouched', () => assert.equal(prepareWrangler(base, {}), base));
test('malformed ids and quotes cannot break the file', () => {
  assert.throws(() => prepareWrangler(base, { D1_ID: 'pas-un-uuid' }), /invalide/);
  const out = prepareWrangler(base, { CF_ACCESS_AUD: 'a"b' });
  assert.ok(out.includes('"CF_ACCESS_AUD": "a\\"b"'));
});
