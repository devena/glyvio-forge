#!/usr/bin/env node
// Generated from src/scripts/offline_sql_check.mjs by tools/generate.py.
// Checks the raw SQL of a Glyvio plugin's app code for Postgres-only constructs that break when the
// screen runs offline (the mobile app runs the same SQL on its own sqlite).
//
// Usage:
//   node offline_sql_check.mjs [appSrcDir=plugin/app/src] [--all] [--json]
//
// By default only the files of the offline screens are checked: the files that declare the route
// classes listed in an OfflineProfile `routes: [...]` or in `routerService.addOfflineAvailableRoutes`
// (the screen class lives in the same file as its route). `--all` checks every .ts file. Helpers in
// other files (utils/) are not followed: check them with --all.
// Exit code 1 when a problem is found (for CI). A line (or the line above it) with the comment
// `offline-sql-ok` is accepted on purpose (e.g. the Postgres fallback of a portable helper).
//
// The rules come from glyvio_core.OFFLINE_SQL_RULES (plugin core, services/offline_sql.ts): the block between the
// offline-sql-rules marks is rewritten by `pnpm sync:offline-sql-rules` in the core (`--check` fails when stale).
// What the app rewrites by itself (ILIKE, ::casts, string_agg, convert_to, now(), the
// `transaction` table) and what its sqlite has (FILTER, window functions, -> and ->>) is not flagged.
import fs from 'node:fs';
import path from 'node:path';

// <offline-sql-rules> generated from glyvio_core.OFFLINE_SQL_RULES (plugin core: pnpm sync:offline-sql-rules)
const RULES = [
  ["at-time-zone", /\bAT\s+TIME\s+ZONE\b/i, "AT TIME ZONE does not exist in sqlite", "glyvio_core.offlineSql.dayOf(column, zone), or compare with the day/instant computed in TS"],
  ["date-functions", /\b(to_char|to_date|to_timestamp|date_trunc|date_part|extract|age|make_date|make_interval)\s*\(/i, "Postgres date function", "format dates in TS; filter periods with parameters (column >= ? and column < ?)"],
  ["interval", /\binterval\b/i, "interval does not exist in sqlite", "compute the limit in TS and pass it as a parameter"],
  ["date-cast", /::\s*(date|timestamp|timestamptz|time)\b/i, "the cast is removed offline: the comparison takes the whole instant instead of the day", "glyvio_core.offlineSql.dateOnlyDay(column) or dayOf(column, zone); or a range (>= ? and < ?)"],
  ["distinct-on", /\bDISTINCT\s+ON\b/i, "DISTINCT ON does not exist in sqlite", "glyvio_core.offlineSql.firstValue(...) (correlated subquery with ORDER BY ... LIMIT 1)"],
  ["lateral", /\bLATERAL\b/i, "LATERAL does not exist in sqlite", "a subquery in the SELECT (glyvio_core.offlineSql.firstValue) or a plain JOIN"],
  ["json-operators", /@>|<@|#>>?|\?\||\?&/, "jsonb operator (the app's sqlite has -> and ->>, not these)", "glyvio_core.offlineSql.jsonHas(column) for \"array contains\"; or read the column and handle it in TS"],
  ["json-functions", /\b(to_jsonb?|jsonb_[a-z_]+|json_(build_[a-z_]+|agg|object_agg|array_elements[a-z_]*|object_keys|typeof|strip_nulls|populate_[a-z_]+|to_record[a-z_]*|extract_path[a-z_]*|each_text)|row_to_json|array_to_json)\s*\(/i, "Postgres json function", "build the JSON in TS from plain columns"],
  ["arrays", /\b(array_agg|unnest|array_length|array_position|generate_series)\s*\(|\bANY\s*\(|\bARRAY\s*\[/i, "Postgres array", "IN (...) with the list built in TS; group_concat instead of array_agg"],
  ["regex", /\s!?~\*?\s|\bSIMILAR\s+TO\b|\bregexp_[a-z]+\s*\(/i, "regular expression", "LIKE"],
  ["string-functions", /\b(split_part|strpos|position|initcap|lpad|rpad|left|right|reverse|greatest|least|to_number)\s*\(/i, "Postgres string/number function missing in sqlite", "substr, instr, max/min with several arguments, or do it in TS"],
];
// </offline-sql-rules>

const SQL_HINT = /\b(select|from|where|join|order\s+by|group\s+by|case\s+when|coalesce|having)\b/i;
const SQL_CALL = /(Raw|find|query|sql|Sql|SQL|where|Where)\w*\s*[:=(,]\s*$|(sql|Sql|SQL|query|where)\w*\s*[=:]\s*$/;

const args = process.argv.slice(2);
const all = args.includes('--all');
const asJson = args.includes('--json');
const root = path.resolve(args.find((a) => !a.startsWith('--')) ?? 'plugin/app/src');

function walk(dir, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.name === 'node_modules' || e.name.startsWith('.')) continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, out);
    else if (e.name.endsWith('.ts') && !e.name.endsWith('.d.ts')) out.push(p);
  }
  return out;
}

if (!fs.existsSync(root)) {
  console.error(`Folder not found: ${root}`);
  process.exit(2);
}
const files = walk(root);
const sources = new Map(files.map((f) => [f, fs.readFileSync(f, 'utf8')]));

// Offline screens: route classes in profile `routes: [...]` / addOfflineAvailableRoutes([...]).
function offlineFiles() {
  const names = new Set();
  for (const src of sources.values()) {
    if (!/OfflineProfile|addOfflineAvailableRoutes/.test(src)) continue;
    for (const m of src.matchAll(/(?:routes\s*:|addOfflineAvailableRoutes\s*\()\s*\[([\s\S]*?)\]/g)) {
      for (const n of m[1].matchAll(/\b([A-Z][A-Za-z0-9_]*Route)\b/g)) names.add(n[1]);
    }
  }
  const out = new Set();
  for (const [f, src] of sources) {
    for (const n of names) {
      if (new RegExp(`export\\s+class\\s+${n}\\b`).test(src)) out.add(f);
    }
  }
  return { files: out, routes: names };
}

const scope = all ? { files: new Set(files), routes: new Set() } : offlineFiles();
if (!all && scope.files.size === 0) {
  console.log('No offline screen found (no OfflineProfile routes / addOfflineAvailableRoutes). Use --all to check every file.');
  process.exit(0);
}

/**
 * The string literals of a TS source: `{ index, text }` with `index` at the opening quote and `text` the content,
 * template expressions replaced by ` x ` (their own nested literals are returned too). Comments are skipped.
 */
function literals(src) {
  const out = [];
  let i = 0;
  function readTemplate(start) {
    // src[start] == '`'
    let text = '';
    let j = start + 1;
    while (j < src.length) {
      const c = src[j];
      if (c === '\\') {
        text += src.slice(j, j + 2);
        j += 2;
      } else if (c === '`') {
        out.push({ index: start, text });
        return j + 1;
      } else if (c === '$' && src[j + 1] === '{') {
        j = readCode(j + 2, '}');
        text += ' x ';
      } else {
        text += c;
        j++;
      }
    }
    return j;
  }
  function readQuoted(start) {
    const q = src[start];
    let j = start + 1;
    let text = '';
    while (j < src.length && src[j] !== q && src[j] !== '\n') {
      if (src[j] === '\\') {
        text += src.slice(j, j + 2);
        j += 2;
      } else text += src[j++];
    }
    out.push({ index: start, text });
    return j + 1;
  }
  // Reads code until the closing `end` (or the end of the source); returns the index after it.
  function readCode(j, end) {
    let depth = 0;
    while (j < src.length) {
      const c = src[j];
      const n = src[j + 1];
      if (c === '/' && n === '/') {
        while (j < src.length && src[j] !== '\n') j++;
      } else if (c === '/' && n === '*') {
        const k = src.indexOf('*/', j + 2);
        j = k < 0 ? src.length : k + 2;
      } else if (c === '`') j = readTemplate(j);
      else if (c === "'" || c === '"') j = readQuoted(j);
      else if (c === '{') {
        depth++;
        j++;
      } else if (c === '}') {
        if (depth === 0 && end === '}') return j + 1;
        depth--;
        j++;
      } else j++;
    }
    return j;
  }
  readCode(i, null);
  return out;
}

const findings = [];
for (const f of scope.files) {
  const src = sources.get(f);
  const lines = src.split('\n');
  for (const lit of literals(src)) {
    const body = lit.text;
    if (body.length < 6) continue;
    const before = src.slice(Math.max(0, lit.index - 40), lit.index);
    if (!SQL_HINT.test(body) && !SQL_CALL.test(before)) continue;
    const text = body.replace(/'(?:[^']|'')*'/g, (s) => `'${' '.repeat(Math.max(0, s.length - 2))}'`);
    for (const [id, pattern, message, hint] of RULES) {
      const r = pattern.exec(text);
      if (!r) continue;
      const line = src.slice(0, lit.index).split('\n').length;
      if (/offline-sql-ok/.test(`${lines[line - 2] ?? ''}${lines[line - 1] ?? ''}`)) continue;
      const excerpt = body.slice(Math.max(0, r.index - 30), r.index + r[0].length + 30).replace(/\s+/g, ' ').trim();
      findings.push({ file: path.relative(process.cwd(), f), line, rule: id, message, hint, excerpt });
    }
  }
}

if (asJson) {
  console.log(JSON.stringify(findings, null, 2));
} else {
  if (!all) console.log(`Offline screens: ${[...scope.routes].sort().join(', ')}\n`);
  for (const x of findings) {
    console.log(`${x.file}:${x.line}  [${x.rule}] ${x.message}\n    "${x.excerpt}"\n    use: ${x.hint}`);
  }
  console.log(`\n${findings.length} problem(s) in ${scope.files.size} file(s).`);
}
process.exit(findings.length > 0 ? 1 : 0);
