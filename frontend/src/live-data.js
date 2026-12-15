// A single verified overlay supplies Home, Scoreboard and current rosters.
// No timers: browser auto-refresh is intentionally a later stage.
import site from '#site';
const { slug, leagueId, supabaseUrl } = site;
const revisionPattern = /^[a-f0-9]{64}$/;

export async function contentHash(value) {
  const bytes = new TextEncoder().encode(value);
  return Array.from(new Uint8Array(await globalThis.crypto.subtle.digest('SHA-256', bytes)), n => n.toString(16).padStart(2, '0')).join('');
}

async function loadPublishedLive(meta, season) {
  const key = import.meta.env?.VITE_FOOTBALL_LIVE_PUBLIC_KEY;
  if (!supabaseUrl || !key?.startsWith('sb_publishable_') || !Number.isInteger(season)) return null;
  try {
    const url = new URL('/rest/v1/football_live_snapshots', supabaseUrl);
    url.search = new URLSearchParams({league_id:`eq.${leagueId}`, season:`eq.${season}`,
      select:'week,revision,generation_id,source_at,snapshot'});
    const response = await fetch(url, {headers:{apikey:key}, cache:'no-store', redirect:'error',
      signal:AbortSignal.timeout(2500)});
    if (!response.ok) return null;
    const rows = await response.json();
    if (!Array.isArray(rows) || rows.length !== 1) return null;
    const {week, revision, generation_id: generationId, source_at: sourceAt, snapshot: live} = rows[0];
    const baseGenerationId = meta.mode === 'live' ? meta.baseGenerationId : meta.generationId;
    const fetched = Date.parse(live?.fetchedAt);
    const baseline = Date.parse(meta.lastSuccessfulEspnFetchAt);
    if (live?.schemaVersion !== 1 || live.leagueId !== leagueId || live.season !== season ||
        !Number.isInteger(week) || week < 1 || week > 25 || week !== live.week ||
        week !== meta.latestMatchupPeriod || live.baseGenerationId !== baseGenerationId ||
        !revisionPattern.test(revision) || revision !== live.snapshotId || !revisionPattern.test(generationId) ||
        fetched !== Date.parse(sourceAt) || !(fetched >= baseline) || fetched > Date.now() + 300_000 ||
        !Array.isArray(live.matchups) || !live.matchups.length || !live.matchups.every(match =>
          match?.week === week && ['upcoming', 'live', 'final', 'bye'].includes(match.status)) ||
        !live.lineups?.teams || !Object.values(live.lineups.teams).every(Array.isArray) ||
        live.lineups.week !== week || live.lineups.season !== season ||
        !['league', 'home', 'teams'].every(name =>
          revisionPattern.test(live.sourceFileHashes?.[`${slug}/${season}/${name}.json`]))) return null;
    return {meta:{...meta, generationId}, live};
  } catch { return null; }
}

export async function loadLive(load, season) {
  try {
    const meta = await load(`${slug}/refresh.json`, {cache:'no-store'});
    const published = await loadPublishedLive(meta, season);
    if (published) return published;
    if (meta.mode !== 'live') return null;
    const path = `${slug}/live.json`;
    const text = await load(`${path}?generation=${meta.generationId}`, {raw:true, cache:'no-store'});
    const live = JSON.parse(text);
    if (live.leagueId !== leagueId || live.season !== season || live.baseGenerationId !== meta.baseGenerationId || await contentHash(text) !== meta.liveContentHash) return null;
    return {meta, live};
  } catch { return null; } // A failed optional overlay never breaks the validated full site.
}

export async function loadCurrent(paths, load, bundle) {
  if (bundle) {
    try {
      const texts = await Promise.all(paths.map(path => path ? load(`${path}?generation=${bundle.meta.generationId}`, {raw:true, cache:'no-store'}) : null));
      const matches = await Promise.all(texts.map((text,i) => text == null || contentHash(text).then(hash => hash === bundle.live.sourceFileHashes[paths[i]])));
      if (matches.every(Boolean)) return texts.map((text,i) => text == null ? null : applyLive(paths[i], JSON.parse(text), bundle.live));
    } catch { /* retain the full-snapshot path if any source/overlay is unavailable */ }
  }
  return Promise.all(paths.map(path => path ? load(path) : null));
}

export function applyLive(path, value, live) {
  const prefix = `${slug}/${live.season}/`;
  if (!path.startsWith(prefix)) return value;
  if (path === `${prefix}home.json` && value.state.currentWeek === live.week) {
    return {...value, currentMatchups:live.matchups};
  }
  if (path === `${prefix}lineups/${live.week}.json`) return live.lineups;
  if (path !== `${prefix}teams.json`) return value;
  const scores = new Map(live.matchups.flatMap(m => [
    [m.homeTeamId, {match:m, score:m.homeScore, opponentScore:m.awayScore}],
    [m.awayTeamId, {match:m, score:m.awayScore, opponentScore:m.homeScore}],
  ]));
  return {...value, matchups:value.matchups.map(m => m.week === live.week ? live.matchups.find(n => n.homeTeamId === m.homeTeamId && n.awayTeamId === m.awayTeamId) || m : m),
    teams:Object.fromEntries(Object.entries(value.teams).map(([tid, team]) => {
      const current = scores.get(Number(tid));
      const roster = live.lineups.teams[tid]?.map(p => ({...team.roster.find(old => old.playerId === p.playerId), ...p, liveWeek:live.week,
        group:p.slot === 'IR' ? 'ir' : ['BE','BN'].includes(p.slot) ? 'bench' : 'starter'}));
      return [tid, {...team, roster:roster || team.roster,
        formerPlayers:team.formerPlayers?.filter(p => !roster?.some(active => active.playerId === p.playerId)),
        weeks:team.weeks.map(w => w.week === live.week && current ? {...w, score:current.score, opponentScore:current.opponentScore,
        status:current.match.status, result:current.match.status !== 'final' ? '—' : current.match.winnerTeamId == null ? 'T' : current.match.winnerTeamId === Number(tid) ? 'W' : 'L'} : w)}];
    }))};
}
