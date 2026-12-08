import test from 'node:test';
import assert from 'node:assert/strict';
import { verifyAccessJwt, checkAccessJwt, resolveDevUser, normalizeTeamDomain, clearAccessKeyCache } from '../lib/access-jwt.ts';

const TEAM = 'equipe.cloudflareaccess.com';
const AUD = 'aud-tag-123';
const b64u = (input) => Buffer.from(input).toString('base64url');
const NOW = 1_800_000_000_000;

async function makeKey(kid = 'k1') {
  const pair = await crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']);
  const jwk = await crypto.subtle.exportKey('jwk', pair.publicKey);
  return { pair, kid, jwk: { kid, kty: 'RSA', alg: 'RS256', n: jwk.n, e: jwk.e } };
}
async function sign(pair, kid, payloadOverrides = {}, headerOverrides = {}) {
  const header = { alg: 'RS256', kid, typ: 'JWT', ...headerOverrides };
  const payload = { aud: [AUD], iss: `https://${TEAM}`, email: 'Anthony@Example.com', exp: NOW / 1000 + 3600, iat: NOW / 1000 - 10, ...payloadOverrides };
  const body = `${b64u(JSON.stringify(header))}.${b64u(JSON.stringify(payload))}`;
  const signature = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', pair.privateKey, new TextEncoder().encode(body));
  return `${body}.${Buffer.from(signature).toString('base64url')}`;
}
const fetcherFor = (...keys) => { const calls = []; const fn = async (url) => { calls.push(url); return { keys: keys.map(k => k.jwk) }; }; fn.calls = calls; return fn; };
const check = (token, fetchKeys, over = {}) => verifyAccessJwt(token, { teamDomain: TEAM, audience: AUD, ...over }, { fetchKeys, nowMs: NOW });

test('a genuine token is accepted and the email is normalised', async () => {
  clearAccessKeyCache();
  const key = await makeKey();
  const id = await check(await sign(key.pair, key.kid), fetcherFor(key));
  assert.deepEqual(id, { email: 'anthony@example.com' });
});

test('forged, tampered or foreign tokens are rejected (fail closed)', async () => {
  clearAccessKeyCache();
  const key = await makeKey(); const attacker = await makeKey('k1');           // same kid, different key
  const fetcher = fetcherFor(key);
  assert.equal(await check(await sign(attacker.pair, 'k1'), fetcher), null, 'signed with the wrong private key');
  const good = await sign(key.pair, key.kid);
  const [h, p, s] = good.split('.');
  const tamperedPayload = b64u(JSON.stringify({ ...JSON.parse(Buffer.from(p, 'base64url')), email: 'pirate@evil.com' }));
  assert.equal(await check(`${h}.${tamperedPayload}.${s}`, fetcher), null, 'payload modified after signing');
  assert.equal(await check(await sign(key.pair, key.kid, { aud: ['autre-app'] }), fetcher), null, 'wrong audience');
  assert.equal(await check(await sign(key.pair, key.kid, { iss: 'https://pirate.cloudflareaccess.com' }), fetcher), null, 'wrong issuer');
  assert.equal(await check(await sign(key.pair, key.kid, { exp: NOW / 1000 - 3600 }), fetcher), null, 'expired');
  assert.equal(await check(await sign(key.pair, key.kid, { nbf: NOW / 1000 + 3600 }), fetcher), null, 'not yet valid');
  assert.equal(await check(await sign(key.pair, key.kid, { email: 'pas-un-email' }), fetcher), null, 'no usable email');
  assert.equal(await check(await sign(key.pair, key.kid, {}, { alg: 'none' }), fetcher), null, 'alg none');
  assert.equal(await check(await sign(key.pair, 'inconnue'), fetcher), null, 'unknown key id');
});

test('missing token or configuration never authenticates', async () => {
  clearAccessKeyCache();
  const key = await makeKey(); const token = await sign(key.pair, key.kid); const fetcher = fetcherFor(key);
  for (const bad of [null, undefined, '', 'a.b', 'a.b.c.d', '..']) assert.equal(await check(bad, fetcher), null);
  assert.equal(await check(token, fetcher, { teamDomain: undefined }), null);
  assert.equal(await check(token, fetcher, { teamDomain: 'pas-cloudflare.example.com' }), null);
  assert.equal(await check(token, fetcher, { audience: '' }), null);
  assert.equal(await check(token, async () => { throw new Error('réseau'); }), null, 'key endpoint down');
});

test('keys are cached, and refreshed once when the key id is unknown (rotation)', async () => {
  clearAccessKeyCache();
  const old = await makeKey('old'); const fresh = await makeKey('new');
  const fetcher = fetcherFor(old);
  await check(await sign(old.pair, 'old'), fetcher); await check(await sign(old.pair, 'old'), fetcher);
  assert.equal(fetcher.calls.length, 1, 'second call served from cache');
  assert.equal(fetcher.calls[0], `https://${TEAM}/cdn-cgi/access/certs`);
  const rotated = fetcherFor(old, fresh);
  assert.deepEqual(await check(await sign(fresh.pair, 'new'), rotated), { email: 'anthony@example.com' });
  assert.equal(rotated.calls.length, 1);
});

test('team domain normalisation accepts only *.cloudflareaccess.com', () => {
  assert.equal(normalizeTeamDomain('https://Equipe.cloudflareaccess.com/'), TEAM);
  assert.equal(normalizeTeamDomain(TEAM), TEAM);
  for (const bad of ['', undefined, 'evil.com', 'equipe.cloudflareaccess.com.evil.com', 'x.cloudflareaccess.org']) assert.equal(normalizeTeamDomain(bad), null);
});

test('dev identity needs AUTH_MODE=dev AND a local host', () => {
  const vars = { AUTH_MODE: 'dev', DEV_USER_EMAIL: 'Moi@Example.com' };
  assert.deepEqual(resolveDevUser(vars, 'localhost:3000'), { email: 'moi@example.com' });
  assert.deepEqual(resolveDevUser(vars, '127.0.0.1:5173'), { email: 'moi@example.com' });
  assert.equal(resolveDevUser(vars, 'matchlens.example.workers.dev'), null, 'never on a public host');
  assert.equal(resolveDevUser({ ...vars, AUTH_MODE: undefined }, 'localhost'), null, 'never without the flag');
  assert.equal(resolveDevUser({ AUTH_MODE: 'dev' }, 'localhost'), null, 'never without an email');
  assert.equal(resolveDevUser(vars, null), null);
});

test('failures explain themselves with a reason code', async () => {
  clearAccessKeyCache();
  const key = await makeKey(); const fetcher = fetcherFor(key);
  const run = (token, over = {}) => checkAccessJwt(token, { teamDomain: TEAM, audience: AUD, ...over }, { fetchKeys: fetcher, nowMs: NOW });
  assert.equal((await run(null)).reason, 'NO_TOKEN');
  assert.equal((await run(await sign(key.pair, key.kid, { iss: 'https://still-feather-6e84.cloudflareaccess.com' }))).reason, 'ISSUER_MISMATCH');
  assert.match((await run(await sign(key.pair, key.kid, { iss: 'https://still-feather-6e84.cloudflareaccess.com' }))).detail, /still-feather-6e84/);
  assert.equal((await run(await sign(key.pair, key.kid, { aud: ['autre'] }))).reason, 'AUDIENCE_MISMATCH');
  assert.equal((await run(await sign(key.pair, key.kid, { exp: NOW / 1000 - 3600 }))).reason, 'TOKEN_EXPIRED');
  assert.equal((await run(await sign(key.pair, key.kid), { teamDomain: 'matchlens.workers.dev' })).reason, 'TEAM_DOMAIN_INVALID');
  assert.equal((await run(await sign(key.pair, key.kid), { audience: '' })).reason, 'AUDIENCE_MISSING');
  const ok = await run(await sign(key.pair, key.kid)); assert.equal(ok.ok, true);
});

test('several team domains may be configured; only listed issuers are accepted', async () => {
  clearAccessKeyCache();
  const key = await makeKey(); const fetcher = fetcherFor(key);
  const both = { teamDomain: `${TEAM}, ancien.cloudflareaccess.com`, audience: AUD };
  const run = (token, cfg = both) => checkAccessJwt(token, cfg, { fetchKeys: fetcher, nowMs: NOW });
  assert.equal((await run(await sign(key.pair, key.kid))).ok, true);
  assert.equal((await run(await sign(key.pair, key.kid, { iss: 'https://ancien.cloudflareaccess.com' }))).ok, true);
  const foreign = await run(await sign(key.pair, key.kid, { iss: 'https://pirate.cloudflareaccess.com' }));
  assert.equal(foreign.reason, 'ISSUER_MISMATCH');
});

test('keys come from another listed domain when the issuer domain answers 404', async () => {
  clearAccessKeyCache();
  const key = await makeKey();
  const fetcher = async (url) => { if (url.includes('ancien.')) throw new Error('certs 404'); return { keys: [key.jwk] }; };
  const cfg = { teamDomain: `ancien.cloudflareaccess.com,${TEAM}`, audience: AUD };
  const ok = await checkAccessJwt(await sign(key.pair, key.kid, { iss: 'https://ancien.cloudflareaccess.com' }), cfg, { fetchKeys: fetcher, nowMs: NOW });
  assert.equal(ok.ok, true);
  clearAccessKeyCache();
  const all404 = await checkAccessJwt(await sign(key.pair, key.kid), cfg, { fetchKeys: async () => { throw new Error('certs 404'); }, nowMs: NOW });
  assert.equal(all404.ok, false);
});
