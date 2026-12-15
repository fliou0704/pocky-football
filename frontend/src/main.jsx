import site from '#site';
import React, { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { formatRecord } from './record.js';
import { Team, Match, bracketLabel, BrandingSeason } from './Match.jsx';
import ScoreboardPage from './ScoreboardPage.jsx';
import WeeklyRecap, { useWeekly, weeklyPath, PreviewIndicators } from './WeeklyRecap.jsx';
import { routeFromHash, selectedTeamId } from './season-route.js';
import { TEAM_TABS, orderedRoster, validTeamSeasons, resolveTeamSeason } from './team-view.js';
import TeamDraft from './TeamDraft.jsx';
import RecordBookPage from './RecordBookPage.jsx';
import H2HPage from './H2HPage.jsx';
import PlayersPage from './PlayersPage.jsx';
import DraftPage from './DraftPage.jsx';
import { playerHash } from './player-view.js';
import { h2hHash } from './h2h-view.js';
import './style.css';
import { loadLive, loadCurrent } from './live-data.js';

const dataBase = `${import.meta.env.BASE_URL}data/`;
async function getData(path, options = {}) {
  const {raw = false, ...requestOptions} = options;
  const response = await fetch(`${dataBase}${path}`, requestOptions);
  if (!response.ok) throw new Error('Site data is unavailable');
  if (raw) return response.text();
  const value = await response.json();
  if (![1,2].includes(value.schemaVersion)) throw new Error('Unsupported site data');
  return value;
}

function Section({ title, meta, children }) {
  return <section className="home-section"><div className="section-title"><h2>{title}</h2>{meta && <span>{meta}</span>}</div>{children}</section>;
}
function Card({ title, className = '', children }) {
  return <div className={`content-card ${className}`}>{title && <h3 className="card-title">{title}</h3>}{children}</div>;
}

function Matchups({ home, teams, path }) {
  const weekly = useWeekly(path, getData, home.season);
  if (!home.currentMatchups.length) return null;
  const status = home.currentMatchups.every(match => match.status === 'final' || match.status === 'bye') ? 'Final' : home.currentMatchups.some(match => match.status === 'live') ? 'In progress' : 'Upcoming';
  return <Section title={home.state.phase === 'playoffs' ? 'Playoff Matchups' : 'Current Matchups'} meta={`Week ${home.state.currentWeek} · ${status}`}><Card>
    <div className="scoreboard">{home.currentMatchups.map((match, index) => <div key={index}>
      {home.state.phase === 'playoffs' && <p className="match-label">{bracketLabel(match.bracket)}</p>}
      <PreviewIndicators match={match} season={home.season} weekly={weekly}/><Match match={match} teams={teams}/>
    </div>)}</div>
  </Card></Section>;
}

export function Recap({ recap, teams, season, teamOfWeekPath, loadData = getData }) {
  const weekly = useWeekly(weeklyPath(teamOfWeekPath), loadData, season);
  const latest = weekly && Object.keys(weekly.weeks).map(Number).sort((a,b)=>b-a)[0];
  return <WeeklyRecap key={`${season}-${latest || recap?.week}`} recap={weekly ? weekly.weeks[latest] : recap} teams={teams} season={season} teamOfWeekPath={teamOfWeekPath} loadData={loadData}/>;
}

export function Standings({ league, title = 'Standings', linkTeams = false }) {
  const weekly = useWeekly(`${site.slug}/${league.league.season}/weekly.json`, getData, league.league.season);
  const [sort, setSort] = useState(0);
  const value = team => { const r = weekly?.allPlay?.[team.teamId]; const n = r && r.wins+r.losses+r.ties; return n ? (r.wins+r.ties/2)/n : 0; };
  const rows = sort ? [...league.standings].sort((a,b)=>sort*(value(b)-value(a)) || a.rank-b.rank) : league.standings;
  const allPlay = team => { const r = weekly?.allPlay?.[team.teamId]; return r ? `${r.wins}–${r.losses}${r.ties ? `–${r.ties}` : ''}` : '—'; };
  const description = 'Record against every other team in fully scored, completed regular-season weeks. Playoffs excluded.';
  const toggleSort = () => setSort(sort === 0 ? 1 : sort === 1 ? -1 : 0);
  const complete = league.league.complete;
  const divisions = new Set(league.standings.map(team => team.division).filter(Boolean));
  const showDivision = divisions.size > 1;
  return <Section title={title} meta={complete ? 'Regular rank · playoff finish' : 'Regular season'}><div className="content-card table-card">
    <button className="mobile-allplay-sort" title={description} onClick={toggleSort}>Sort all-play {sort === 1 ? "↓" : sort === -1 ? "↑" : "↕"}</button><ol className="mobile-standings" aria-label="Standings">{rows.map(team => <li key={team.teamId}>
      <div className="mobile-team-heading"><span className="mobile-rank">{team.rank}</span><Team team={team} link={linkTeams} season={league.league.season}/><div className="mobile-record"><span className="stat-label">W–L–T</span><strong>{formatRecord(team)}</strong></div></div>
      <dl className="mobile-stats"><div><dt title={description}>All-play</dt><dd>{allPlay(team)}</dd></div><div><dt>PF</dt><dd>{team.pointsFor.toFixed(2)}</dd></div><div><dt>PA</dt><dd>{team.pointsAgainst.toFixed(2)}</dd></div>{showDivision && <div><dt>Division</dt><dd>{team.division}</dd></div>}{complete && <div><dt>Final finish</dt><dd>{team.finalRank ?? '—'}</dd></div>}</dl>
    </li>)}</ol>
    <table className="desktop-standings"><caption className="sr-only">Regular-season standings{complete ? ' and final playoff finish' : ''}</caption><thead><tr><th scope="col" className="rank">#</th><th scope="col">Team</th>{showDivision && <th scope="col">Division</th>}<th scope="col" className="record">W–L–T</th><th scope="col" aria-sort={sort === 1 ? "descending" : sort === -1 ? "ascending" : "none"}><button title={description} onClick={toggleSort}>All-play {sort === 1 ? "↓" : sort === -1 ? "↑" : "↕"}</button></th><th scope="col" className="numeric">Points For</th><th scope="col" className="numeric">Points Against</th>{complete && <th scope="col" className="numeric">Final</th>}</tr></thead><tbody>
      {rows.map(team => <tr key={team.teamId}><td className="rank">{team.rank}</td><th scope="row"><Team team={team} link={linkTeams} season={league.league.season}/></th>{showDivision && <td>{team.division || '—'}</td>}<td className="record">{formatRecord(team)}</td><td className="record">{allPlay(team)}</td><td className="numeric">{team.pointsFor.toFixed(2)}</td><td className="numeric">{team.pointsAgainst.toFixed(2)}</td>{complete && <td className="numeric">{team.finalRank ?? '—'}</td>}</tr>)}
    </tbody></table>
  {weekly?.excludedAllPlayWeeks?.some(w => w <= (league.league.complete ? Infinity : Math.max(0,...Object.keys(weekly.weeks).map(Number)))) && <p className="match-label">All-play excludes weeks without complete, reliable league scoring coverage.</p>}</div></Section>;
}

function Header({ name, page, currentTeams, currentSeason, h2hPair = [] }) {
  const [open, setOpen] = useState(false), [teamsOpen, setTeamsOpen] = useState(false), [h2hOpen, setH2hOpen] = useState(false);
  const close = () => setOpen(false);
  return <header className="masthead"><div className="header-inner">
    <a className="brand" href="#/" onClick={close}><span className="brand-mark" aria-hidden="true"/>{name}</a>
    <button className="menu-button" type="button" aria-label={open ? 'Close menu' : 'Open menu'} aria-expanded={open} aria-controls="site-menu" onClick={() => setOpen(!open)}><span className={`menu-icon ${open ? 'open' : ''}`}><span/><span/><span/></span></button>
    <nav id="site-menu" className={`site-menu ${open ? 'open' : ''}`} aria-label="Main navigation">
      <a href="#/" aria-current={page === 'home' ? 'page' : undefined} onClick={close}>Home</a>
      <a href="#/scoreboard" aria-current={page === 'scoreboard' ? 'page' : undefined} onClick={close}>Scoreboard</a>
      <a href="#/standings" aria-current={page === 'standings' ? 'page' : undefined} onClick={close}>Standings</a>
      <div className="teams-menu"><button type="button" aria-expanded={teamsOpen} aria-controls="teams-options" aria-current={page === 'teams' ? 'page' : undefined} onClick={() => { setTeamsOpen(!teamsOpen); setH2hOpen(false); }}>Teams <span aria-hidden="true">▾</span></button>
        {teamsOpen && <div id="teams-options" className="teams-options">{currentTeams.map(team => <a key={team.teamId} href={`#/teams/${currentSeason}/${team.teamId}`} onClick={() => { setTeamsOpen(false); close(); }}>{team.name}</a>)}</div>}</div><div className="teams-menu"><button type="button" aria-expanded={h2hOpen} aria-controls="h2h-options" aria-current={page === 'h2h' ? 'page' : undefined} onClick={() => { setH2hOpen(!h2hOpen); setTeamsOpen(false); }}>H2H <span aria-hidden="true">▾</span></button>{h2hOpen && <div id="h2h-options" className="teams-options">{['historical','theoretical'].map(mode => <a key={mode} href={h2hHash(mode, ...h2hPair)} onClick={() => { setH2hOpen(false); close(); }}>{mode === 'historical' ? 'Historical' : 'Theoretical'}</a>)}</div>}</div><a href="#/record-book" aria-current={page === 'record-book' ? 'page' : undefined} onClick={close}>Record Book</a><a href="#/draft" aria-current={page === 'draft' ? 'page' : undefined} onClick={close}>Draft</a><a href="#/players" aria-current={page === 'players' ? 'page' : undefined} onClick={close}>Players</a>
    </nav>
  </div></header>;
}

const points = value => value == null ? '—' : value.toFixed(2);

function TeamPage({ league, teamsData, selectedId, onTeamChange, draftPath, activeTab, setActiveTab }) {
  const all = league.standings;
  const selected = all.find(team => team.teamId === selectedTeamId(all, selectedId));
  const data = teamsData.teams[String(selected.teamId)];
  const completed = data.weeks.filter(week => week.phase === 'regular' && week.status === 'final');
  return <>
    <div className="team-identity content-card"><Team team={selected} season={league.league.season}/><div className="team-identity-copy"><p className="page-eyebrow">Fantasy team</p><h2>{selected.name}</h2>{selected.owner && <p>Owner · {selected.owner}</p>}</div>
      <label className="select-control">Team<select aria-label="Team" value={selected.teamId} onChange={event => onTeamChange(Number(event.target.value))}>{all.map(team => <option key={team.teamId} value={team.teamId}>{team.name}</option>)}</select></label></div>
    <Section title="Overview" meta={`${league.league.season} season`}><div className="content-card"><dl className="team-overview">
      <div><dt>Record</dt><dd>{formatRecord(selected)}</dd></div><div><dt>Regular rank</dt><dd>{selected.rank}</dd></div>{league.league.complete && <div><dt>Final finish</dt><dd>{selected.finalRank ?? '—'}</dd></div>}
      <div><dt>Points for</dt><dd>{points(selected.pointsFor)}</dd></div><div><dt>Points against</dt><dd>{points(selected.pointsAgainst)}</dd></div>
      <div><dt>Average / game</dt><dd>{points(data.averageScore)}</dd></div><div><dt>High week</dt><dd>{points(data.highScore)}</dd></div><div><dt>Low week</dt><dd>{points(data.lowScore)}</dd></div>
    </dl></div></Section>
    <div className="team-tabs" role="tablist" aria-label="Team details">{TEAM_TABS.map(tab => <button key={tab} id={`tab-${tab}`} role="tab" aria-selected={activeTab === tab} aria-controls={`panel-${tab}`} onClick={() => setActiveTab(tab)}>{tab}</button>)}</div>
    {activeTab === 'Schedule' && <div role="tabpanel" id="panel-Schedule" aria-labelledby="tab-Schedule">
    <Section title="Schedule" meta="Regular season and playoffs"><div className="content-card table-card">
      <div className="weekly-table-wrap"><table className="weekly-table"><caption className="sr-only">Schedule for {selected.name}</caption><thead><tr><th>Week</th><th>Opponent</th><th>Result</th><th className="numeric">Score</th><th className="numeric">Opp.</th><th>Record</th><th className="numeric">Score rank</th></tr></thead><tbody>
      {data.weeks.map(week => <tr key={week.week} className={week.isPlayoff ? 'playoff-row' : ''}><td><strong>{week.scoringWeeks?.join("–") ?? week.week}</strong>{week.displayRoundLabel && <small>{week.displayRoundLabel}</small>}</td><th scope="row">{week.isBye ? 'Bye' : <Team team={all.find(team => team.teamId === week.opponentTeamId)} season={league.league.season}/>}</th><td>{week.result === '—' && week.status === 'live' ? 'Live' : week.result}</td><td className="numeric">{points(week.score)}</td><td className="numeric">{points(week.opponentScore)}</td><td>{week.cumulativeRecord ? formatRecord(week.cumulativeRecord) : '—'}</td><td className="numeric">{week.scoreRank ?? '—'}</td></tr>)}
      </tbody></table></div><ol className="weekly-mobile">{data.weeks.map(week => <li key={week.week}><div><strong>Week{week.scoringWeeks?.length > 1 ? "s" : ""} {week.scoringWeeks?.join("–") ?? week.week}{week.displayRoundLabel ? ` · ${week.displayRoundLabel}` : ''}</strong><span>{week.result === '—' && week.status === 'live' ? 'Live' : week.result}</span></div><p>{week.isBye ? 'Bye' : <Team team={all.find(team => team.teamId === week.opponentTeamId)} season={league.league.season}/>}</p><div><strong>{points(week.score)}{week.isBye ? '' : ` – ${points(week.opponentScore)}`}</strong><span>{week.scoreRank ? `#${week.scoreRank} weekly score` : week.cumulativeRecord ? formatRecord(week.cumulativeRecord) : ''}</span></div></li>)}</ol>
      </div></Section>
    </div>}
    {activeTab === 'Roster' && <div role="tabpanel" id="panel-Roster" aria-labelledby="tab-Roster">
    <Section title={data.rosterLabel} meta={league.league.complete ? 'Season-end membership' : 'Live season membership'}><div className="content-card">{[['starter', 'Starters'], ['bench', 'Bench'], ['ir', 'Injured Reserve']].map(([group, title]) => { const rows = orderedRoster(data.roster).filter(player => player.group === group); return rows.length > 0 && <div className="roster-group" key={group}><h3>{title}</h3><ul>{rows.map(player => <li className="lineup-row" key={player.playerId}><span className="lineup-slot">{player.displaySlot}</span><div className="lineup-player"><strong>{player.name}</strong><small>{player.nflTeam} · {player.position}{player.injuryStatus && player.injuryStatus !== 'ACTIVE' ? ` · ${player.injuryStatus}` : ''}</small></div><strong>{points(player.liveWeek ? player.points : player.seasonPoints)}<small>{player.liveWeek ? `Week ${player.liveWeek} FPTS` : 'Season FPTS'}</small></strong></li>)}</ul></div>; })}</div></Section>
    {data.formerPlayers.length > 0 && <Section title="Dropped / Former Players" meta="Seen on this team in weekly ESPN rosters"><div className="content-card roster-group"><ul>{data.formerPlayers.map(player => <li key={player.playerId}><div><strong>{player.name}</strong><small>Weeks {player.weeks.join(', ')}</small></div></li>)}</ul></div></Section>}
    {league.league.complete && <p className="archive-note">Final Roster shows season-end membership. Former players were found in weekly roster snapshots; neither list represents every weekly lineup.</p>}
    </div>}
    {activeTab === 'Draft' && <div role="tabpanel" id="panel-Draft" aria-labelledby="tab-Draft"><Section title="Draft" meta={`${league.league.season} selections`}><TeamDraft key={league.league.season} season={league.league.season} teamId={selected.teamId} path={draftPath} loadData={getData}/></Section></div>}
  </>;
}

export function App() {
  const [teamTab,setTeamTab]=useState(TEAM_TABS[0]);
  const [manifest, setManifest] = useState(null), [data, setData] = useState(null), [home, setHome] = useState(null), [currentLeague, setCurrentLeague] = useState(null), [error, setError] = useState(null);
  const [hash, setHash] = useState(window.location.hash);
  useEffect(() => { const update = () => setHash(window.location.hash); window.addEventListener('hashchange', update); return () => window.removeEventListener('hashchange', update); }, []);
  useEffect(() => { let active = true; getData('site.json').then(value => { if (active) setManifest(value); }).catch(problem => { if (active) setError(problem.message); }); return () => { active = false; }; }, []);
  useEffect(() => { if (!manifest) return; let active = true; getData(manifest.leaguePath).then(value => { if (active) setCurrentLeague(value); }).catch(problem => { if (active) setError(problem.message); }); return () => { active = false; }; }, [manifest]);
  const currentSeason = manifest?.seasons?.[0];
  const route = routeFromHash(hash, currentSeason);
  const requestedSeason = manifest?.seasons?.includes(route.season) ? route.season : currentSeason;
  const season = route.page === 'teams' && route.teamId && manifest ? resolveTeamSeason(manifest, route.teamId, requestedSeason) : requestedSeason;
  useEffect(() => {
    if (route.page === 'teams' && route.teamId && season && season !== route.season) window.location.hash = `#/teams/${season}/${route.teamId}`;
  }, [route.page, route.teamId, route.season, season]);
  useEffect(() => {
    if (!manifest || !season) return;
    let active = true; setData(null); setError(null);
    const prefix = manifest.leaguePath.replace(/\d+\/league\.json$/, `${season}/`);
    (season === currentSeason ? loadLive(getData, season) : Promise.resolve(null)).then(bundle => loadCurrent(
      [`${prefix}league.json`, ['teams', 'scoreboard'].includes(route.page) ? `${prefix}teams.json` : null,
       season === currentSeason ? `${prefix}home.json` : null], getData, bundle))
      .then(([league, teamsData, homeData]) => { if (active) { setData({league, teamsData}); if (homeData) setHome(homeData); document.title = league.league.name; } })
      .catch(problem => { if (active) setError(problem.message); });
    return () => { active = false; };
  }, [manifest, season, route.page, currentSeason]);
  useEffect(() => {
    if (route.page === 'teams' && season != null && data && data.league.league.season === season &&
        !data.league.standings.some(team => team.teamId === route.teamId)) {
      window.location.hash = `#/teams/${season}/${data.league.standings[0].teamId}`;
    }
  }, [data, route.page, route.teamId, season]);
  if (error) return <main className="page-shell"><p role="alert">{error}. Regenerate the league data and reload.</p></main>;
  if (!data || data.league.league.season !== season || !manifest || !currentLeague || route.page === 'home' && !home) return <main className="page-shell"><p role="status">Loading league…</p></main>;
  const {league, teamsData} = data;
  const teams = new Map(league.standings.map(team => [team.teamId, team]));
  const page = route.page;
  const recordYear = manifest.seasons.includes(Number(route.recordYear)) ? route.recordYear : 'All-Time';
  const changeRecordYear = year => { window.location.hash = year === 'All-Time' ? '#/record-book' : `#/record-book/${year}`; };
  const meta = page === 'home' ? home.state.phase === 'offseason' ? 'Season complete' : `Week ${home.state.currentWeek}` : league.league.complete ? 'Season complete' : 'Current season';
  const changeSeason = year => { window.location.hash = page === 'scoreboard' ? `#/scoreboard/${year}` : page === 'teams' ? `#/teams/${year}/${route.teamId || ''}` : `#/standings/${year}`; };
  return <BrandingSeason.Provider value={page === 'record-book' ? recordYear : page === 'h2h' || page === 'players' ? 'All-Time' : league.league.season}><a className="skip" href="#main">Skip to content</a><Header name={league.league.name} page={page} currentTeams={currentLeague.standings} currentSeason={currentSeason} h2hPair={page === 'h2h' ? [route.firstId, route.secondId] : []}/><main id="main" className="page-shell homepage">
    <header className="page-header"><div><p className="page-eyebrow">{league.league.name}</p><h1>{page === 'home' ? `${league.league.season} Season` : page === 'scoreboard' ? 'Scoreboard' : page === 'teams' ? 'Teams' : page === 'draft' ? 'Draft' : page === 'players' ? 'Players' : page === 'record-book' ? 'Record Book' : page === 'h2h' ? `${route.mode === 'theoretical' ? 'Theoretical' : 'Historical'} H2H` : 'Standings'}</h1></div>
      {page === 'draft' || page === 'players' || page === 'record-book' ? null : page === 'h2h' ? <p className="page-meta">{route.mode === 'theoretical' ? 'Regular-season comparison' : 'Actual matchups'}</p> : page === 'home' ? <p className="page-meta">{meta}</p> : <label className="select-control">Season<select aria-label="Season" value={season} onChange={event => changeSeason(Number(event.target.value))}>{(page === 'teams' ? validTeamSeasons(manifest, route.teamId) : manifest.seasons).map(year => <option key={year} value={year}>{year}</option>)}</select></label>}</header>
    {page === 'scoreboard' ? teamsData && <ScoreboardPage teamOfWeekPath={manifest.leaguePath.replace(/\d+\/league\.json$/, `${season}/team-of-week.json`)} loadData={getData} key={season} league={league} data={teamsData} currentWeek={season === currentSeason ? home?.state.currentWeek : null}/> : page === 'draft' ? <DraftPage path={`${manifest.leaguePath.split('/')[0]}/draft-analysis.json`} loadData={getData} year={route.draftYear} onYearChange={year => { window.location.hash = year === 'Summary' ? '#/draft' : `#/draft/${year}`; }} Team={Team}/> : page === 'players' ? <PlayersPage path={manifest.playersPath || `${manifest.leaguePath.split('/')[0]}/players-index.json`} loadData={getData} playerId={route.playerId} requestedSeason={route.playerSeason} onSeasonChange={year => { window.location.hash = playerHash(route.playerId, year); }} Team={Team} Section={Section}/> : page === 'record-book' ? <RecordBookPage path={manifest.recordBookPath} loadData={getData} year={recordYear} onYearChange={changeRecordYear} Team={Team} Section={Section}/> : page === 'h2h' ? <H2HPage mode={route.mode} selectedFirst={route.firstId} selectedSecond={route.secondId} onPairChange={(a,b) => { window.location.hash = h2hHash(route.mode,a,b); }} path={manifest.h2hPath} loadData={getData} Team={Team} Section={Section}/> : page === 'standings' ? <Standings league={league} linkTeams/> : page === 'teams' ? teamsData && <TeamPage activeTab={teamTab} setActiveTab={setTeamTab} draftPath={manifest.leaguePath.replace(/\d+\/league\.json$/, `${season}/draft.json`)} league={league} teamsData={teamsData} selectedId={route.teamId} onTeamChange={id => { window.location.hash = `#/teams/${season}/${id}`; }}/> : <><Matchups home={home} teams={teams} path={manifest.leaguePath.replace(/league\.json$/, "weekly.json")}/><Recap recap={home.recap} teams={teams} season={currentSeason} teamOfWeekPath={manifest.leaguePath.replace(/league\.json$/, 'team-of-week.json')}/><Standings league={league} title={home.state.phase === 'offseason' ? 'Final Regular-Season Standings' : 'Standings'} linkTeams/></>}
  </main></BrandingSeason.Provider>;
}
if (document.getElementById('root')) createRoot(document.getElementById('root')).render(<App/>);
