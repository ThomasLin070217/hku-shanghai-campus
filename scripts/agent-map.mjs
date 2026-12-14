#!/usr/bin/env node
/**
 * Repo index / map — the out-of-context memory that replaces "read the file again".
 *
 *   node scripts/agent-map.mjs                 # refresh .agent/index.json, print map
 *   node scripts/agent-map.mjs --file src/opening/robot.ts   # symbols + hash of one file
 *   node scripts/agent-map.mjs --pack src/opening            # structure only, one line per file
 *   node scripts/agent-map.mjs --check          # which indexed files changed since last refresh
 *   node scripts/agent-map.mjs --docs           # doc index (most docs are dated snapshots)
 *   node scripts/agent-map.mjs --budget 1000    # aider-style: PageRank-rank files, fit to ~1000 tokens
 *   node scripts/agent-map.mjs --changed        # rank only the files the working tree touches (+importers)
 *
 * .agent/index.json stores {lines, sha1, purpose, symbols[line,name,kind]} per file.
 * sha1 is what makes the memory trustworthy: if the hash still matches, your last
 * read of that range is still valid and re-reading it is pure waste.
 */
import { readdir, readFile, writeFile, mkdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { join, relative, extname, dirname } from 'node:path';
import { execSync } from 'node:child_process';

const INDEX = '.agent/index.json';
const SKIP = new Set(['node_modules', 'dist', 'dist-review', 'dist-playtest', '.git', 'evidence', 'assets', 'work', '.impeccable', '.agent', 'coverage']);
const CODE_EXT = new Set(['.ts', '.mjs', '.js', '.css']);
const BIG = 350;

const args = process.argv.slice(2);
const flag = (f) => args.includes(f);
const val = (f) => { const i = args.indexOf(f); return i >= 0 ? args[i + 1] : undefined; };

const SYM = [
  [/^export (?:default )?(?:async )?(function|class|const|let|interface|type|enum) ([A-Za-z_$][\w$]*)/, 2],
  [/^(?:export )?(?:async )?function ([A-Za-z_$][\w$]*)/, 1],
  [/^(?:export )?class ([A-Za-z_$][\w$]*)/, 1],
  [/^(?:export )?const ([A-Za-z_$][\w$]*) *= *(?:async *)?(?:\(|function)/, 1],
];
const CSS_SECTION = /\/\*\s*[-=* ]*([^*\n]{3,50}?)\s*[-=* ]*\*\//;

async function walk(dir, out) {
  for (const e of await readdir(dir, { withFileTypes: true })) {
    if (SKIP.has(e.name)) continue;
    const p = join(dir, e.name);
    if (e.isDirectory()) {
      if (dir === '.' && !['src', 'scripts', 'docs'].includes(e.name)) continue;
      await walk(p, out);
    } else if (e.isFile() && CODE_EXT.has(extname(e.name))) out.push(p);
  }
  return out;
}

function purposeOf(lines) {
  for (const l of lines.slice(0, 24)) {
    const t = l.trim();
    if (t.startsWith('*') && t.length > 6 && !t.startsWith('*/')) return t.replace(/^\*\s*/, '').slice(0, 90);
    if (t.startsWith('//') && t.length > 6) return t.replace(/^\/\/\s*/, '').slice(0, 90);
  }
  return '';
}

const files = (await walk('.', [])).sort();
const index = { version: 1, generatedAt: new Date().toISOString().slice(0, 10), files: {} };

for (const f of files) {
  const text = await readFile(f, 'utf8');
  const lines = text.split('\n');
  if (lines.length < 8) continue;
  const syms = [];
  if (f.endsWith('.css')) {
    lines.forEach((l, i) => { const m = l.startsWith('/*') && l.match(CSS_SECTION); if (m && syms.length < 40) syms.push([i + 1, m[1], 'section']); });
  } else {
    lines.forEach((l, i) => {
      for (const [re, gi] of SYM) { const m = l.match(re); if (m) { syms.push([i + 1, m[gi], 'sym']); return; } }
    });
  }
  index.files[relative('.', f)] = {
    lines: lines.length,
    sha: createHash('sha1').update(text).digest('hex').slice(0, 12),
    purpose: purposeOf(lines),
    symbols: syms,
  };
}

// ---- --file: everything about one file, no file body ----
const one = val('--file');
if (one) {
  const e = index.files[one] || index.files[one.replace(/^\.\//, '')];
  if (!e) { console.error(`not indexed (${one}); try: node scripts/agent-map.mjs --pack ${dirname(one)}`); process.exit(2); }
  console.log(`${one}  ${e.lines} lines  sha=${e.sha}`);
  if (e.purpose) console.log(`purpose: ${e.purpose}`);
  for (const [ln, name, kind] of e.symbols) console.log(`  ${String(ln).padStart(5)}  ${kind === 'section' ? '# ' : ''}${name}`);
  process.exit(0);
}

// ---- --pack: structure of a subtree, ~1 line/file ----
const pack = val('--pack');
if (pack) {
  const pre = pack.replace(/\/$/, '');
  const rows = Object.entries(index.files).filter(([p]) => p.startsWith(pre)).sort((a, b) => b[1].lines - a[1].lines);
  for (const [p, e] of rows) {
    const syms = e.symbols.slice(0, 8).map(([ln, n]) => `${ln}:${n}`).join(' ');
    console.log(`${String(e.lines).padStart(5)}  ${p.replace(pre + '/', '')}  ${syms}`);
  }
  console.log(`\n${rows.length} files, ${rows.reduce((s, [, e]) => s + e.lines, 0)} lines. Read ranges with: sed -n 'A,Bp' <file>`);
  process.exit(0);
}

// ---- --check: freshness gate ----
if (flag('--check')) {
  let prev = null;
  try { prev = JSON.parse(await readFile(INDEX, 'utf8')); } catch {}
  if (!prev) { console.log(`no ${INDEX} yet — run: npm run map`); process.exit(1); }
  const stale = [];
  for (const [p, e] of Object.entries(prev.files)) {
    const now = index.files[p];
    if (!now) stale.push(`  deleted  ${p}`);
    else if (now.sha !== e.sha) stale.push(`  changed  ${p}  (${e.lines} -> ${now.lines} lines)`);
  }
  for (const p of Object.keys(index.files)) if (!prev.files[p]) stale.push(`  new      ${p}`);
  if (!stale.length) { console.log(`index fresh (${Object.keys(index.files).length} files) — cached reads are still valid`); process.exit(0); }
  console.log(`index stale: ${stale.length} file(s) changed since ${prev.generatedAt}\n${stale.join('\n')}\n\nrun: npm run map   (then re-read only the changed ranges)`);
  process.exit(1);
}

// ---- default: refresh index + print the dir-grouped map ----
await mkdir(dirname(INDEX), { recursive: true });
await writeFile(INDEX, JSON.stringify(index, null, 0));
await writeFile('.agent/README.md',
  '# .agent\n\nGenerated by `npm run map`. Commit it: it is the cross-session memory that stops agents re-reading unchanged files.\n\n' +
  '- `index.json` — per file: line count, sha1, purpose, symbol line numbers.\n' +
  '- `JOURNAL.md` — append-only log of what changed and why (human/agent written).\n\n' +
  'Agents: `--check` first. If a file\'s sha is unchanged, do not re-read it.\n');

if (flag('--docs')) {
  const md = (await walk('docs', [])).filter((f) => f.endsWith('.md'));
  console.log(`docs/: ${md.length} files — most are dated snapshots. Current truth: docs/AI-START.md\n`);
  for (const f of md.sort()) {
    const t = await readFile(f, 'utf8');
    const title = (t.match(/^#\s+(.+)$/m) || [, '(no title)'])[1];
    console.log(`${String(t.split('\n').length).padStart(4)}  ${f.replace(/^docs\//, '')}  —  ${title.slice(0, 70)}`);
  }
  process.exit(0);
}

const rows = Object.entries(index.files).sort((a, b) => b[1].lines - a[1].lines);
const total = rows.reduce((s, [, e]) => s + e.lines, 0);
console.log(`indexed ${rows.length} files / ${total} lines -> ${INDEX} (sha-stamped). WARN = >${BIG} lines.\n`);
const byDir = new Map();
for (const [p, e] of rows) {
  const d = p.includes('/') ? p.split('/').slice(0, -1).join('/') : '.';
  if (!byDir.has(d)) byDir.set(d, []);
  byDir.get(d).push([p, e]);
}
const dirs = [...byDir.entries()].sort((a, b) => b[1].reduce((s, [, e]) => s + e.lines, 0) - a[1].reduce((s, [, e]) => s + e.lines, 0));
let printed = 0;
for (const [d, list] of dirs) {
  if (printed >= 70) break;
  console.log(`${d}/  (${list.length})`);
  for (const [p, e] of list.slice(0, 7)) {
    if (printed++ >= 70) break;
    const syms = e.symbols.slice(0, 5).map(([ln, n]) => `${ln}:${n}`).join(' ');
    console.log(`  ${e.lines > BIG ? '!' : ' '} ${String(e.lines).padStart(5)}  ${p.split('/').pop()}  ${syms}`);
  }
}
console.log(`\n--file <path> for one file · --pack <dir> · --check before re-reading · --docs for doc index`);
