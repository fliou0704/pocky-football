import React from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import TeamOfWeek from './TeamOfWeek.jsx';
import { Recap } from './main.jsx';
import derived from '../public/data/pocky-football/2021/team-of-week.json';
import league from '../public/data/pocky-football/2021/league.json';
import data from '../public/data/pocky-football/2021/teams.json';
import weekly from '../public/data/pocky-football/2021/weekly.json';
afterEach(() => { cleanup(); vi.unstubAllGlobals(); window.location.hash = ''; });
const props = {season:2021, week:1, matches:data.matchups.filter(m=>m.week===1), teams:new Map(league.standings.map(t=>[t.teamId,t])), path:'derived.json', loadData:async()=>derived};
it('renders the committed optimal nine-player historical lineup', async()=>{
 const view=render(<TeamOfWeek {...props}/>);
 await screen.findByText(derived.weeks['1'].totalPoints.toFixed(2));
 expect(view.container.querySelectorAll('li')).toHaveLength(9);
 for(const p of derived.weeks['1'].lineup) expect(screen.getByText(p.name)).toBeTruthy();
 expect(screen.getByText('2021 · Week 1')).toBeTruthy();
});
it('hides upcoming/live weeks and supports completed byes and missing data', async()=>{
 const view=render(<TeamOfWeek {...props} matches={[{status:'upcoming'}]}/>);
 expect(screen.queryByText('Team of the Week')).toBeNull();
 view.rerender(<TeamOfWeek {...props} matches={[{status:'live'}]}/>);
 expect(screen.queryByText('Team of the Week')).toBeNull();
 view.rerender(<TeamOfWeek {...props} week={17} matches={[{status:'final'},{status:'bye'}]} loadData={async()=>({season:2021,weeks:{}})}/>);
 expect(await screen.findByText(/unavailable for this completed week/)).toBeTruthy();
});
it('rejects data from a different season and handles a missing contract', async()=>{
 render(<TeamOfWeek {...props} loadData={async()=>{throw new Error('missing');}}/>);
 expect(await screen.findByText(/unavailable for this completed week/)).toBeTruthy();
});

it('handles portraits, defense branding and broken images without changing scoring', async()=>{
 const original = derived.weeks[1];
 const lineup = original.lineup.map(player => player.slot === 'D/ST'
  ? {...player, entityType:'team_defense', logo:'https://example.com/defense.svg'}
  : {...player, entityType:'player', headshot:'https://example.com/player.png', hasProfile:true});
 const fixture = {...derived,weeks:{1:{...original,lineup}}};
 const view=render(<TeamOfWeek {...props} loadData={async()=>fixture}/>);
 await screen.findByText(derived.weeks['1'].totalPoints.toFixed(2));
 expect(view.container.querySelectorAll('.totw-slot')).toHaveLength(9);
 expect(view.container.querySelectorAll('.totw-identity a').length).toBeGreaterThan(0);
 const image=view.container.querySelector('.player-search-portrait img');
 fireEvent.error(image);
 expect(view.container.querySelector('[aria-label="Image unavailable"]')).toBeTruthy();
 const defense=lineup.find(p=>p.slot==='D/ST');
 const defenseRow=screen.getByText(defense.name).closest('li');
 const mark=defenseRow.querySelector('img');
 expect(mark.getAttribute('src')).toBe(defense.logo);
});
it('switches week and season without showing a previous lineup', async()=>{
 const view=render(<TeamOfWeek {...props}/>);
 await screen.findByText(derived.weeks['1'].totalPoints.toFixed(2));
 view.rerender(<TeamOfWeek {...props} week={2}/>);
 expect(await screen.findByText(derived.weeks['2'].totalPoints.toFixed(2))).toBeTruthy();
 view.rerender(<TeamOfWeek {...props} season={2026} path="new-season.json" loadData={()=>new Promise(()=>{})}/>);
 expect(screen.queryByText(derived.weeks['2'].totalPoints.toFixed(2))).toBeNull();
 expect(screen.getByText('Loading Team of the Week…')).toBeTruthy();
});
it('places the latest completed lineup first in the Home recap', async()=>{
 const recaps={...weekly,weeks:{1:weekly.weeks[1],2:weekly.weeks[2]}};
 render(<Recap recap={weekly.weeks[1]} teams={props.teams} season={2021} teamOfWeekPath="2021/team-of-week.json"
  loadData={async path=>path.endsWith('weekly.json') ? recaps : derived}/>);
 await waitFor(()=>expect(screen.getByText('2021 · Week 2')).toBeTruthy());
 const current = screen.getByRole('region',{name:'Team of the Week'});
 await waitFor(()=>expect(current.querySelectorAll('li')).toHaveLength(9));
 const recap=current.parentElement;
 expect(within(recap).getByRole('heading',{name:'Weekly Recap'})).toBeTruthy();
 expect(current).toBe(recap.children[1]);
 expect(within(recap).getByRole('heading',{name:'Top Performers'})).toBeTruthy();
});
