#!/usr/bin/env node
/*
 * Philly HomeCheck — query timing toolkit (read-only).
 *
 * Runs the exact SQL of the heavy routes (Q5, Q6, Q7, Q9, Q10, Q11) against the RDS database, each wrapped in
 *   EXPLAIN (ANALYZE, BUFFERS, FORMAT TEXT)
 * N times, and saves the raw plans plus a CSV / Markdown summary to perf/results/<label>/.
 *
 *   node perf/time_queries.js --label before            # 3 runs of every case
 *   node perf/time_queries.js --label after --runs 5
 *   node perf/time_queries.js --label before --only Q7,Q9
 *   node perf/time_queries.js --dry-run                 # print the SQL + parameters, no database connection
 *
 * Safety:
 *   - The session is set to default_transaction_read_only = on, so any write would be rejected by Postgres.
 *   - Every SQL text is checked for DDL/DML keywords before it is sent.
 *   - Credentials come from philly-homecheck-site/server/config.js (config.json locally, or RDS_* env vars);
 *     the password is never printed or written to the results.
 *   - The app's in-memory cache (Q7/Q9) is bypassed because the SQL goes straight to Postgres.
 */
'use strict';
const fs = require('fs');
const path = require('path');
const { createRequire } = require('module');

// ---------- arguments ----------
const args = process.argv.slice(2);
const opt = (name, def) => {
  const i = args.indexOf(`--${name}`);
  if (i === -1) return def;
  const v = args[i + 1];
  if (v === undefined || v.startsWith('--')) return true;
  return v;
};
if (args.includes('--help') || args.includes('-h')) {
  console.log(`Usage: node perf/time_queries.js --label <before|after|...> [--runs 3] [--only Q7,Q9]
       [--timeout 300] [--plain] [--repo <path to Philly_Home_Check>] [--dry-run]
  --plain    also time each query without EXPLAIN (rows fetched to the client, like the app)
  --dry-run  print the SQL and parameters only; does not load pg or connect`);
  process.exit(0);
}
const DRY = args.includes('--dry-run');
const PLAIN = args.includes('--plain');
const LABEL = opt('label', DRY ? 'dry-run' : undefined);
const RUNS = Number(opt('runs', 3));
const TIMEOUT_S = Number(opt('timeout', 300));
const ONLY = opt('only', null);
const REPO = path.resolve(opt('repo', path.join(__dirname, '..')));
const SERVER_DIR = path.join(REPO, 'philly-homecheck-site', 'server');

if (!LABEL || LABEL === true || !/^[A-Za-z0-9_.-]+$/.test(LABEL)) {
  console.error('ERROR: --label is required (letters, digits, _ . - only), e.g. --label before');
  process.exit(2);
}
if (!Number.isInteger(RUNS) || RUNS < 1 || RUNS > 20) { console.error('ERROR: --runs must be 1-20'); process.exit(2); }
if (!(TIMEOUT_S > 0)) { console.error('ERROR: --timeout must be > 0 seconds'); process.exit(2); }

// ---------- SQL: extracted from the local routes.js so it is exactly what the app runs ----------
const snapshot = require('./queries_snapshot.js');
const extractSql = (src, handler) => {
  const i = src.indexOf(`const ${handler} = async function`);
  if (i === -1) return null;
  const j = src.indexOf('`', i);
  const k = src.indexOf('`', j + 1);
  if (j === -1 || k === -1) return null;
  const sql = src.slice(j + 1, k);
  return sql.includes('${') ? null : sql; // a template interpolation would mean the SQL is built dynamically
};
const norm = (s) => s.replace(/\s+/g, ' ').trim();
let routesSrc = null;
const routesPath = path.join(SERVER_DIR, 'routes.js');
try { routesSrc = fs.readFileSync(routesPath, 'utf8'); } catch (e) { /* fall back to snapshot */ }
const sqlFor = (handler) => {
  const live = routesSrc ? extractSql(routesSrc, handler) : null;
  if (live) {
    return { sql: live, source: norm(live) === norm(snapshot[handler]) ? 'routes.js (= snapshot)' : 'routes.js (CHANGED since snapshot)' };
  }
  return { sql: snapshot[handler], source: 'snapshot (routes.js not found or not parseable)' };
};

// ---------- test cases: realistic parameters, same values the client sends ----------
const CASES = [
  { id: 'Q5', name: 'Q5_resolution_time', handler: 'resolution_time', route: 'GET /resolution_time/:opa_account_num',
    feature: 'Property report > Violations tab > "How fast problems were resolved"',
    params: ['033185300'], why: '912 S 58TH ST (site example home), 9-digit opa_account_num as the client sends it' },
  { id: 'Q6', name: 'Q6_nearby_incidents_1km', handler: 'nearby_incidents', route: 'GET /nearby_incidents/:parcel_number',
    feature: 'Property report > "Crime nearby" tab (default 1 km)',
    params: ['033185300', 1000], why: 'example home, default radius 1000 m' },
  { id: 'Q6', name: 'Q6_nearby_incidents_2km', handler: 'nearby_incidents', route: 'GET /nearby_incidents/:parcel_number',
    feature: 'Property report > "Crime nearby" tab (2 km button)',
    params: ['033185300', 2000], why: 'largest radius offered in the UI' },
  { id: 'Q7', name: 'Q7_high_violation_properties', handler: 'high_violation_properties', route: 'GET /high_violation_properties',
    feature: 'Violations page > "Properties with many violations close to transit"',
    params: [], why: 'no parameters; the server runs the full query and caches it' },
  { id: 'Q9', name: 'Q9_high_violation_routes', handler: 'high_violation_routes', route: 'GET /high_violation_routes',
    feature: 'Transit page > "Routes that pass the most problem properties"',
    params: [], why: 'no parameters; the server runs the full query and caches it' },
  { id: 'Q10', name: 'Q10_open_violations', handler: 'open_violations', route: 'GET /open_violations',
    feature: 'Violations page > "Open violations at an address" / report "Open violations"',
    params: ['5400 LINDBERGH BLVD'], why: 'address with 68 open violations (non-empty result)' },
  { id: 'Q11', name: 'Q11_compare_properties', handler: 'compare_properties', route: 'GET /compare_properties',
    feature: 'Compare page (two homes side by side)',
    params: ['886760975', '033185300'], why: 'README example pair (large institutional parcel vs. row house)' },
];
const onlySet = ONLY && ONLY !== true ? new Set(String(ONLY).split(',').map(s => s.trim().toUpperCase())) : null;
const selected = CASES.filter(c => !onlySet || onlySet.has(c.id) || onlySet.has(c.name.toUpperCase()));
if (!selected.length) { console.error(`ERROR: --only ${ONLY} matched no case (use Q5,Q6,Q7,Q9,Q10,Q11)`); process.exit(2); }

const FORBIDDEN = /\b(insert|update|delete|drop|alter|create|truncate|grant|revoke|vacuum|reindex|cluster|copy|comment|refresh)\b/i;
for (const c of selected) {
  const { sql, source } = sqlFor(c.handler);
  if (FORBIDDEN.test(sql)) { console.error(`ERROR: ${c.name} SQL contains a write/DDL keyword; refusing to run.`); process.exit(3); }
  if (!/^\s*(with|select)\b/i.test(sql)) { console.error(`ERROR: ${c.name} SQL does not start with WITH/SELECT.`); process.exit(3); }
  c.sql = sql; c.sqlSource = source;
}

const explainSql = (sql) => `EXPLAIN (ANALYZE, BUFFERS, FORMAT TEXT)\n${sql}`;

if (DRY) {
  console.log(`# DRY RUN — no database connection. SQL source: ${routesSrc ? routesPath : 'snapshot'}`);
  console.log(`# Session settings that would be applied: default_transaction_read_only = on; statement_timeout = '${TIMEOUT_S}s'`);
  for (const c of selected) {
    console.log(`\n-- ===== ${c.name}  (${c.route})  [${c.sqlSource}]`);
    console.log(`-- feature: ${c.feature}`);
    console.log(`-- params:  ${JSON.stringify(c.params)}  (${c.why})`);
    console.log(explainSql(c.sql).replace(/\n+$/, '') + ';');
  }
  process.exit(0);
}

// ---------- database ----------
let pg, config;
try {
  const req = createRequire(path.join(SERVER_DIR, 'package.json'));
  pg = req('pg');
  config = req('./config.js');
} catch (e) {
  console.error(`ERROR: could not load pg / config.js from ${SERVER_DIR}.\n` +
    `Run "npm install" in philly-homecheck-site/server first, or pass --repo <path>.\n(${e.message})`);
  process.exit(2);
}
for (const k of ['rds_host', 'rds_user', 'rds_password', 'rds_db']) {
  if (!config[k]) { console.error(`ERROR: ${k} missing in server/config.json (or RDS_* env var).`); process.exit(2); }
}

const median = (a) => { const s = [...a].sort((x, y) => x - y); const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const r1 = (x) => (x == null || Number.isNaN(x) ? '' : Math.round(x * 10) / 10);
const fmtS = (ms) => (ms == null || ms === '' ? '—' : `${(ms / 1000).toFixed(2)} s`);
const csvCell = (v) => { const s = v == null ? '' : String(v); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };

const formatResult = (res) => {
  if (!res.fields || !res.fields.length) return `(${res.command} ${res.rowCount ?? ''})\n`;
  const cols = res.fields.map(f => f.name);
  const rows = res.rows.map(r => cols.map(c => (r[c] == null ? '' : String(r[c]))));
  const w = cols.map((c, i) => Math.min(120, Math.max(c.length, ...rows.map(r => r[i].length))));
  const line = (cells) => cells.map((v, i) => v.padEnd(w[i])).join(' | ');
  return [line(cols), w.map(n => '-'.repeat(n)).join('-+-'), ...rows.map(line)].join('\n') + `\n(${rows.length} rows)\n`;
};

(async () => {
  const outDir = path.join(__dirname, 'results', LABEL);
  fs.mkdirSync(outDir, { recursive: true });
  const client = new pg.Client({
    host: config.rds_host, port: Number(config.rds_port ?? 5432), user: config.rds_user,
    password: config.rds_password, database: config.rds_db,
    ssl: { rejectUnauthorized: false }, connectionTimeoutMillis: 15000,
    application_name: 'philly-homecheck-perf',
  });
  console.log(`Connecting to ${config.rds_db} on ${config.rds_host} (read-only session) ...`);
  await client.connect();
  try {
    await client.query('SET default_transaction_read_only = on');
    await client.query(`SET statement_timeout = '${Math.round(TIMEOUT_S)}s'`);
    const ro = (await client.query('SHOW default_transaction_read_only')).rows[0].default_transaction_read_only;
    if (ro !== 'on') throw new Error('could not enable read-only session; aborting');
    const version = (await client.query('SELECT version() AS v')).rows[0].v;
    let postgis = '';
    try { postgis = (await client.query('SELECT postgis_full_version() AS v')).rows[0].v; } catch (e) { postgis = 'n/a'; }

    // index inventory at the time of the run (evidence of which indexes existed)
    try {
      const inv = await client.query(fs.readFileSync(path.join(__dirname, 'list_indexes.sql'), 'utf8'));
      const parts = (Array.isArray(inv) ? inv : [inv]).map(formatResult);
      fs.writeFileSync(path.join(outDir, 'indexes.txt'), `# Index inventory, label=${LABEL}, ${new Date().toString()}\n\n${parts.join('\n')}`);
    } catch (e) {
      fs.writeFileSync(path.join(outDir, 'indexes.txt'), `could not list indexes: ${e.message}\n`);
    }

    const summary = [];
    for (const c of selected) {
      const runs = [];
      let planText = `# ${c.name}  (${c.route})\n# label: ${LABEL}\n# feature: ${c.feature}\n# params: ${JSON.stringify(c.params)}  (${c.why})\n# SQL source: ${c.sqlSource}\n# ${new Date().toString()}\n# ${version}\n\n-- SQL\n${explainSql(c.sql).trim()}\n`;
      for (let i = 1; i <= RUNS; i++) {
        process.stdout.write(`${c.name} run ${i}/${RUNS} ... `);
        const t0 = process.hrtime.bigint();
        let exec = null, planning = null, status = 'ok', plan = '';
        try {
          const res = await client.query(explainSql(c.sql), c.params);
          plan = res.rows.map(r => r['QUERY PLAN']).join('\n');
          const m = plan.match(/Execution Time: ([\d.]+) ms/); exec = m ? Number(m[1]) : null;
          const p = plan.match(/Planning Time: ([\d.]+) ms/); planning = p ? Number(p[1]) : null;
        } catch (e) {
          status = /statement timeout/i.test(e.message) ? `timeout>${TIMEOUT_S}s` : `error: ${e.message}`;
          plan = `!! ${status}`;
        }
        const wall = Number(process.hrtime.bigint() - t0) / 1e6;
        let plainMs = null, plainRows = null;
        if (PLAIN && status === 'ok') {
          const t1 = process.hrtime.bigint();
          try { const r = await client.query(c.sql, c.params); plainRows = r.rowCount; plainMs = Number(process.hrtime.bigint() - t1) / 1e6; }
          catch (e) { plainMs = null; }
        }
        runs.push({ exec, planning, wall, status, plainMs, plainRows });
        console.log(status === 'ok' ? `execution ${fmtS(exec)}, wall ${fmtS(wall)}${plainMs != null ? `, plain ${fmtS(plainMs)} (${plainRows} rows)` : ''}` : status);
        planText += `\n\n==================== run ${i}/${RUNS}: ${status}, wall ${r1(wall)} ms${plainMs != null ? `, plain query ${r1(plainMs)} ms / ${plainRows} rows` : ''} ====================\n${plan}\n`;
        if (status !== 'ok') break; // a timeout would only repeat
      }
      fs.writeFileSync(path.join(outDir, `${c.name}.txt`), planText);
      const ok = runs.filter(r => r.status === 'ok');
      const ex = ok.map(r => r.exec).filter(v => v != null);
      const wl = ok.map(r => r.wall);
      const pl = ok.map(r => r.plainMs).filter(v => v != null);
      const row = {
        label: LABEL, case: c.name, query: c.id, route: c.route, feature: c.feature, params: JSON.stringify(c.params),
        runs_ok: ok.length, status: ok.length === runs.length ? 'ok' : runs[runs.length - 1].status,
        exec_ms_first: r1(ex[0]), exec_ms_min: ex.length ? r1(Math.min(...ex)) : '', exec_ms_median: ex.length ? r1(median(ex)) : '',
        wall_ms_min: wl.length ? r1(Math.min(...wl)) : '', wall_ms_median: wl.length ? r1(median(wl)) : '',
        planning_ms_median: ok.length ? r1(median(ok.map(r => r.planning).filter(v => v != null))) : '',
        plain_ms_median: pl.length ? r1(median(pl)) : '',
        exec_ms_all: ex.map(r1).join(' / '),
        over_15s: ex.length ? (median(ex) > 15000 ? 'yes' : 'no') : (runs[runs.length - 1].status.startsWith('timeout') ? 'yes (timeout)' : ''),
      };
      summary.push(row);
    }

    const cols = Object.keys(summary[0]);
    fs.writeFileSync(path.join(outDir, 'summary.csv'), [cols.join(','), ...summary.map(r => cols.map(k => csvCell(r[k])).join(','))].join('\n') + '\n');
    const md = [
      `# Query timings — label \`${LABEL}\``, '',
      `Run ${new Date().toString()} · ${RUNS} run(s) per query · \`EXPLAIN (ANALYZE, BUFFERS)\` · statement_timeout ${TIMEOUT_S}s · read-only session · app cache bypassed`, '',
      `Server: ${version}  `, `PostGIS: ${postgis}`, '',
      '| Query | Route | Feature | Params | Execution time (median) | Min | 1st run | Wall (median) | > 15 s |',
      '|---|---|---|---|---|---|---|---|---|',
      ...summary.map(r => `| ${r.case} | \`${r.route}\` | ${r.feature} | \`${r.params}\` | ${r.status === 'ok' ? fmtS(r.exec_ms_median) : r.status} | ${fmtS(r.exec_ms_min)} | ${fmtS(r.exec_ms_first)} | ${fmtS(r.wall_ms_median)} | ${r.over_15s} |`),
      '', 'Execution time = "Execution Time" reported by EXPLAIN ANALYZE on the server; wall = round trip measured by this script. Raw plans: one `.txt` file per query in this folder; `indexes.txt` lists the indexes that existed during the run.', '',
    ].join('\n');
    fs.writeFileSync(path.join(outDir, 'summary.md'), md);
    fs.writeFileSync(path.join(outDir, 'meta.json'), JSON.stringify({ label: LABEL, runs: RUNS, timeout_s: TIMEOUT_S, date: new Date().toISOString(), server_version: version, postgis, database: config.rds_db, cases: selected.map(c => ({ name: c.name, params: c.params, why: c.why, sql_source: c.sqlSource })) }, null, 2));
    console.log(`\n${md}\nSaved to ${outDir}`);
  } finally {
    await client.end();
  }
})().catch((e) => { console.error(`ERROR: ${e.message}`); process.exit(1); });
