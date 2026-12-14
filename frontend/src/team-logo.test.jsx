import React from 'react';
import {afterEach,expect,it} from 'vitest';
import {cleanup,fireEvent,render,screen} from '@testing-library/react';
import {Team, TeamLogoCatalog} from './Match.jsx';

const historical = {asset:'data/pocky-football/team-logos/old.svg',provenance:'exact-espn-season'};
const current = {asset:'data/pocky-football/team-logos/current.svg',provenance:'archived-exact-season'};
const alternate = {asset:historical.asset,provenance:'same-franchise-fallback'};
const catalog = {seasons:{2024:{6:historical},2025:{16:alternate},2026:{6:current}}};
const withCatalog = team => <TeamLogoCatalog.Provider value={catalog}>{team}</TeamLogoCatalog.Provider>;
afterEach(cleanup);
it('renders the correct archived current and historical logos even when normalized metadata lacks them',()=>{
 const view=render(withCatalog(<Team team={{teamId:6,name:'Tee Time',logo:null}} season={2024}/>));
 expect(view.container.querySelector('img').getAttribute('src')).toContain(historical.asset);
 view.rerender(withCatalog(<Team team={{teamId:6,name:'LOVE MEEEE',logo:null}} season={2026}/>));
 expect(view.container.querySelector('img').getAttribute('src')).toContain(current.asset);
 expect(view.container.querySelector('img').dataset.logoProvenance).toBe('archived-exact-season');
});
it('uses an explicit verified alternate for deleted historical uploads',()=>{
 const view=render(withCatalog(<Team team={{teamId:16,name:'CMC',logo:null}} season={2025}/>));
 expect(view.container.querySelector('img').getAttribute('src')).toContain(alternate.asset);
 expect(view.container.querySelector('img').dataset.logoProvenance).toBe('same-franchise-fallback');
});
it('has a fixed-size green badge after an image error without a broken image icon',()=>{
 const view=render(<Team team={{teamId:999,name:'Green Bay Example',abbreviation:'GB',logo:'https://example.com/broken.svg'}} season={2026}/>);
 const image=view.container.querySelector('img');expect(image.width).toBe(36);expect(image.height).toBe(36);
 fireEvent.error(image);
 expect(view.container.querySelector('img')).toBeNull();
 expect(screen.getByText('GB').dataset.logoProvenance).toBe('generated-badge');
 expect(screen.getByText('Green Bay Example')).toBeTruthy();
});

it('deduplicates normalized archive references and reaches the badge after one failure',()=>{
 const view=render(withCatalog(<Team team={{teamId:6,name:'LOVE MEEEE',logo:current.asset}} season={2026}/>));
 fireEvent.error(view.container.querySelector('img'));
 expect(view.container.querySelector('img')).toBeNull();
 expect(view.container.querySelector('[data-logo-provenance="generated-badge"]')).toBeTruthy();
});
