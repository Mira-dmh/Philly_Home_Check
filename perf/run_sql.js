#!/usr/bin/env node
/*
 * Runs one of the perf/*.sql files for teammates without psql. Nothing runs unless you call it.
 *
 *   node perf/run_sql.js perf/list_indexes.sql              # read-only, no confirmation needed
 *   node perf/run_sql.js perf/optimize.sql --confirm        # creates indexes (needs team approval)
 *   node perf/run_sql.js perf/rollback.sql --confirm        # drops the perf_* indexes
 *   node perf/run_sql.js perf/optimize.sql --dry-run        # print the statements only
 *
 * Only the SQL files listed in ALLOWED (perf/) are accepted. Statements are printed before they run; the first error
 * stops the script. Credentials come from philly-homecheck-site/server/config.js; never printed.
 */
'use strict';
const fs = require('fs');
const path = require('path');
const { createRequire } = require('module');

const args = process.argv.slice(2);
const file = args.find(a => !a.startsWith('--'));
const CONFIRM = args.includes('--confirm');
const DRY = args.includes('--dry-run');
const ri = args.indexOf('--repo');
const REPO = path.resolve(ri !== -1 ? args[ri + 1] : path.join(__dirname, '..'));
const ALLOWED = { 'list_indexes.sql': 'read', 'optimize.sql': 'ddl', 'rollback.sql': 'ddl', 'drop_existing_for_baseline.sql': 'ddl',
  'materialized_views.sql': 'ddl', 'refresh_materialized_views.sql': 'ddl' };

if (!file) { console.error('Usage: node perf/run_sql.js perf/<file>.sql [--confirm] [--dry-run]'); process.exit(2); }
const abs = path.resolve(file);
const base = path.basename(abs);
if (!ALLOWED[base] || path.dirname(abs) !== __dirname) {
  console.error(`ERROR: only ${Object.keys(ALLOWED).join(', ')} in ${__dirname} can be run.`); process.exit(2);
}
const mode = ALLOWED[base];

// strip "--" comments, split on ";" at the end of a statement
const statements = fs.readFileSync(abs, 'utf8')
  .split('\n').map(l => l.replace(/--.*$/, '')).join('\n')
  .split(/;\s*(?:\n|$)/).map(s => s.trim()).filter(Boolean);

if (!statements.length) { console.log(`${base}: no active statements (everything is commented out). Nothing to do.`); process.exit(0); }
console.log(`${base}: ${statements.length} statement(s), mode=${mode === 'read' ? 'read-only' : 'DDL'}`);
statements.forEach((s, i) => console.log(`\n[${i + 1}] ${s};`));
if (DRY) { console.log('\n--dry-run: nothing executed.'); process.exit(0); }
if (mode === 'ddl' && !CONFIRM) {
  console.error('\nThis file changes the database. Re-run with --confirm after the team has approved it.'); process.exit(2);
}
if (mode === 'read' && statements.some(s => !/^\s*(select|with|show)\b/i.test(s))) {
  console.error('ERROR: list_indexes.sql must contain only SELECT statements.'); process.exit(3);
}

const SERVER_DIR = path.join(REPO, 'philly-homecheck-site', 'server');
let pg, config;
try {
  const req = createRequire(path.join(SERVER_DIR, 'package.json'));
  pg = req('pg'); config = req('./config.js');
} catch (e) { console.error(`ERROR: cannot load pg/config.js from ${SERVER_DIR} (npm install there first). ${e.message}`); process.exit(2); }

(async () => {
  const client = new pg.Client({ host: config.rds_host, port: Number(config.rds_port ?? 5432), user: config.rds_user,
    password: config.rds_password, database: config.rds_db, ssl: { rejectUnauthorized: false }, application_name: 'philly-homecheck-perf' });
  await client.connect();
  try {
    if (mode === 'read') await client.query('SET default_transaction_read_only = on');
    for (let i = 0; i < statements.length; i++) {
      const t0 = Date.now();
      const res = await client.query(statements[i]);
      console.log(`\n[${i + 1}] done in ${((Date.now() - t0) / 1000).toFixed(2)} s`);
      if (res.rows && res.rows.length) console.table(res.rows);
    }
  } finally { await client.end(); }
})().catch(e => { console.error(`ERROR: ${e.message}`); process.exit(1); });
