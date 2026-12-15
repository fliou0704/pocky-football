import { readSite, sitePlugin } from './site-config.js';
import { defineConfig } from 'vitest/config';
const site = readSite();
// Bound jsdom concurrency so real-data expandable tables do not compete for every core.
export default defineConfig({plugins:[sitePlugin(site)],test:{environment:'jsdom',include:['src/*.test.jsx'],maxWorkers:2}});
