import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { readSite } from '../site-config.js';

test('a second deployment selects only its own settings, branding and data', t => {
  const root = mkdtempSync(join(tmpdir(), 'football-config-'));
  t.after(() => rmSync(root, {recursive:true, force:true}));
  function write(path, data) {
    const file = join(root, path);
    mkdirSync(dirname(file), {recursive:true});
    writeFileSync(file, JSON.stringify(data));
  }
  write('leagues.json', {
    first: {leagueId:1, season:2024},
    second: {leagueId:2, season:2024, credentials:{swidEnv:'PRIVATE_NAME'}},
  });
  write('frontend/public/data/site.json', {leaguePath:'second/2024/league.json'});
  const league = {id:2, slug:'second', name:'Other League', season:2024};
  write('frontend/public/data/second/2024/league.json', {league});
  write('frontend/public/data/second/team-logos.json', {seasons:{}});
  write('leagues/first/team-branding.json', {teams:{1:[]}});
  assert.throws(() => readSite(root, ''), /FOOTBALL_LEAGUE/);
  assert.throws(() => readSite(root, 'first'), /Manifest/);
  const site = readSite(root, 'second');
  assert.equal(site.name, league.name);
  assert.deepEqual(site.branding, {teams:{}});
  assert.ok(!JSON.stringify(site).includes('PRIVATE_NAME'));
  write('leagues/second/team-branding.json', {teams:{2:[]}});
  assert.deepEqual(readSite(root, 'second').branding, {teams:{2:[]}});
  write('frontend/public/data/second/2024/league.json', {league:{...league,id:1}});
  assert.throws(() => readSite(root, 'second'), /Snapshot/);
  write('frontend/public/data/first/secret.json', {});
  assert.throws(() => readSite(root, 'second'), /Unexpected league/);
});
