import { readSite, sitePlugin } from './site-config.js';
import { defineConfig } from 'vite';
const site = readSite();

const deployedBase = process.env.GITHUB_REPOSITORY ? new URL(site.siteUrl).pathname : '/';
const base = process.env.VITE_BASE_PATH || deployedBase;

const key = process.env.SUPABASE_PUBLISHABLE_KEY;
const publicKey = key?.startsWith('sb_publishable_') ? key : '';

export default defineConfig({plugins:[sitePlugin(site)], base, define:{
  'import.meta.env.VITE_FOOTBALL_LIVE_PUBLIC_KEY':JSON.stringify(publicKey),
} });
