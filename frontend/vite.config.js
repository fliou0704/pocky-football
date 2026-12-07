import { defineConfig } from 'vite';

const repository = process.env.GITHUB_REPOSITORY?.split('/')[1];
const base = process.env.VITE_BASE_PATH || (repository ? `/${repository}/` : '/');

const key = process.env.SUPABASE_PUBLISHABLE_KEY;
const publicKey = key?.startsWith('sb_publishable_') ? key : '';

export default defineConfig({ base, define:{
  'import.meta.env.VITE_FOOTBALL_LIVE_PUBLIC_KEY':JSON.stringify(publicKey),
} });
