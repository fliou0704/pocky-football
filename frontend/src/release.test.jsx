import React from 'react';
import { readFileSync } from 'node:fs';
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import site from '#site';
import { App } from './main.jsx';

afterEach(() => { cleanup(); vi.unstubAllGlobals(); window.location.hash = ''; });
const read = path => JSON.parse(readFileSync('public/data/' + path, 'utf8'));
const [active, ...older] = read('site.json').seasons;

for (const [route, heading] of [
  ['#/', active + ' Season'],
  ['#/scoreboard/' + (older.at(-1) ?? active), 'Scoreboard'],
  ['#/teams/' + active, 'Teams'],
  ['#/draft', 'Draft'],
  ['#/standings/' + active, 'Standings'],
  ['#/players', 'Players'],
  ['#/record-book', 'Record Book'],
  ['#/h2h/historical', 'Historical H2H'],
  ['#/h2h/theoretical', 'Theoretical H2H'],
]) {
  it('renders the selected release at ' + route, async () => {
    vi.stubGlobal('fetch', vi.fn(async url => {
      const path = String(url).split('data/')[1]?.split('?')[0];
      if (!path || path.endsWith('refresh.json')) return {ok:false};
      return {ok:true, json:async () => read(path)};
    }));
    window.location.hash = route;
    render(<App/>);
    await screen.findByRole('heading', {name:heading, exact:true, level:1});
    if (heading === 'Scoreboard') {
      const data = read(site.slug + '/' + (older.at(-1) ?? active) + '/teams.json');
      if (data.weeklyMatchups) {
        const last = Math.max(...data.weeklyMatchups.map(match => match.week));
        fireEvent.change(screen.getByLabelText('Week'), {target:{value:String(last)}});
        expect(screen.getByText(/combined score for weeks/)).toBeTruthy();
      }
    }
    expect(document.title).toBe(site.name);
    expect(screen.queryByRole('alert')).toBeNull();
  });
}
