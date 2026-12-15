import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const read = path => JSON.parse(readFileSync(path, 'utf8'));

// Only the selected site's public fields are serialized into the client.
export function readSite(directory = root, requested = process.env.FOOTBALL_LEAGUE) {
  const configs = read(join(directory, 'leagues.json'));
  const keys = Object.keys(configs);
  const slug = requested || (keys.length === 1 && keys[0]);
  if (!slug || !Object.hasOwn(configs, slug) || !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug))
    throw new Error('Set FOOTBALL_LEAGUE to a configured league slug');
  const { leagueId, season, supabaseUrl, siteUrl } = configs[slug];
  const data = join(directory, 'frontend/public/data');
  const manifest = read(join(data, 'site.json'));
  if (manifest.leaguePath !== slug + '/' + season + '/league.json')
    throw new Error('Manifest does not match selected league');
  if (readdirSync(data).some(name => name !== slug && name !== 'site.json'))
    throw new Error('Unexpected league data in the public directory');
  const { league } = read(join(data, manifest.leaguePath));
  if (league.id !== leagueId || league.slug !== slug || league.season !== season)
    throw new Error('Snapshot does not match selected league');
  const branding = join(directory, 'leagues', slug, 'team-branding.json');
  return {
    slug, leagueId, name: league.name, supabaseUrl, siteUrl,
    branding: existsSync(branding) ? read(branding) : {teams:{}},
    logoCatalog: read(join(data, slug, 'team-logos.json')),
  };
}

export function sitePlugin(site) {
  return {
    name: 'football-site',
    enforce: 'pre',
    resolveId(id) { if (id === '#site') return '\0football-site'; },
    load(id) { if (id === '\0football-site') return 'export default ' + JSON.stringify(site); },
  };
}
