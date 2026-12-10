/**
 * Runs SQL against the project through the Supabase Management API.
 * Needs SUPABASE_ACCESS_TOKEN (a personal access token with Database read and write) in .env.local.
 *
 * Run: npm run sql -- supabase/migrations/0004_estimates.sql
 *      npm run sql -- --query "select 1"
 */
import { readFileSync } from 'node:fs';

const token = process.env.SUPABASE_ACCESS_TOKEN;
const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
const ref = url ? new URL(url).hostname.split('.')[0] : undefined;
if (!token || !ref) {
  console.error('Missing SUPABASE_ACCESS_TOKEN (.env.local) or EXPO_PUBLIC_SUPABASE_URL (.env)');
  process.exit(2);
}

const args = process.argv.slice(2);
const query = args[0] === '--query' ? args[1] : args[0] ? readFileSync(args[0], 'utf8') : '';
if (!query) {
  console.error('Usage: npm run sql -- <file.sql> | --query "<sql>"');
  process.exit(2);
}

async function main() {
  const res = await fetch(`https://api.supabase.com/v1/projects/${ref}/database/query`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ query }),
  });
  const text = await res.text();
  if (!res.ok) {
    console.error(`HTTP ${res.status}: ${text}`);
    process.exit(1);
  }
  console.log(text);
}

void main();
