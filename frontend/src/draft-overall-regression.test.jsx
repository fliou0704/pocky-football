import React from 'react';
import { afterEach, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import DraftPage from './DraftPage.jsx';
import committed from '../public/data/pocky-football/draft-analysis.json';

afterEach(cleanup);
const Team = ({team}) => <span>{team.name}</span>;

// Reproduce the exact incompatible shape: valid pre-#18 snapshots contain season
// `teams` and canonical picks but no newly added `overallPerformance` array.
for (const missing of [true, false]) {
  for (const year of committed.years.map(String)) {
    it(`renders ${year} actual manager statistics and picks with ${missing ? 'pre-#18' : 'current'} JSON`, async () => {
      const snapshot = structuredClone(committed);
      const season = snapshot.seasons[year];
      if (missing) delete season.overallPerformance;
      render(<DraftPage path="draft.json" year={year} Team={Team} loadData={async()=>snapshot}/>);
      const table = await screen.findByRole('table',{name:'Overall Performance'});
      expect(screen.queryByText('No eligible historical selections.')).toBeNull();
      const expand = within(table.closest('section')).queryByRole('button',{name:'Show all managers'});
      if (expand) fireEvent.click(expand);
      const rows = within(table).getAllByRole('row').slice(1);
      expect(rows.length).toBe(season.teams.length);
      expect(rows.length).toBeGreaterThan(0);
      const expectedTeams = [...season.teams].sort((a,b) =>
        (a.averageRoundRank ?? Infinity) - (b.averageRoundRank ?? Infinity) || String(a.managerId).localeCompare(String(b.managerId)));
      expect(rows.map(row => within(row).getAllByRole('cell')[1].textContent)).toEqual(
        expectedTeams.map(team => team.averageRoundRank?.toFixed(1) ?? '—'));
      const index = expectedTeams.findIndex(team => team.evidence?.length);
      if (index === -1) return;
      const {manager, evidence} = expectedTeams[index];
      const button = within(rows[index]).getByRole('button', {name: /historical draft picks/});
      const expected = evidence.map(ref => (ref.pickRef ?? [ref.season, ref.overallPick])[1]);
      fireEvent.click(button);
      const picks = within(table).getByRole('table',{name:`${manager} picks`});
      const details = within(picks).getAllByRole('row').slice(1);
      expect(details.length).toBe(expected.length);
      expect(details.map(row=>Number(within(row).getAllByRole('cell')[2].textContent)))
        .toEqual(expected);
      expect(details.every(row=>within(row).getAllByRole('cell')[0].textContent === year)).toBe(true);
      fireEvent.click(button);
      expect(within(table).queryByRole('table')).toBeNull();
    });
  }
}
