#!/usr/bin/env node
// Checks every local link in the built pages: files must exist and #anchors
// must point at an id on the target page. Also checks url(...) references in
// the CSS. External links are listed by host but not fetched.
//
//   node scripts/check-links.mjs
import { readFileSync, readdirSync, existsSync, statSync } from 'node:fs';
import { join, dirname, resolve, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const pages = readdirSync(ROOT).filter((f) => f.endsWith('.html'));
const errors = [];
const externalHosts = new Map();
const idCache = new Map();

function idsOf(file) {
  if (!idCache.has(file)) {
    const html = readFileSync(file, 'utf8');
    const ids = new Set([...html.matchAll(/\s(?:id|name)="([^"]+)"/g)].map((m) => m[1]));
    idCache.set(file, ids);
  }
  return idCache.get(file);
}

function decode(s) {
  return s.replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'");
}

function check(from, rawUrl, what) {
  const url = decode(rawUrl.trim());
  if (!url) return errors.push(`${from}: empty ${what}`);
  if (/^javascript:/i.test(url)) return errors.push(`${from}: javascript: URL in ${what}`);
  if (/^(mailto:|tel:|data:)/i.test(url)) return;
  if (/^(https?:)?\/\//i.test(url)) {
    const host = new URL(url, 'https://x').host;
    externalHosts.set(host, (externalHosts.get(host) || 0) + 1);
    return;
  }
  const [pathAndQuery, fragment] = url.split('#');
  const path = pathAndQuery.split('?')[0];
  const base = dirname(join(ROOT, from));
  let target = path === '' ? join(ROOT, from) : path.startsWith('/') ? join(ROOT, path) : resolve(base, path);
  if (existsSync(target) && statSync(target).isDirectory()) target = join(target, 'index.html');
  if (!existsSync(target)) return errors.push(`${from}: ${what} "${url}" → missing ${relative(ROOT, target)}`);
  if (fragment && target.endsWith('.html') && !idsOf(target).has(fragment)) {
    errors.push(`${from}: ${what} "${url}" → no id="${fragment}" in ${relative(ROOT, target)}`);
  }
}

// srcset candidates are "url [descriptor]" separated by commas; a URL itself may
// contain commas (data: URIs), so split the way browsers do.
function srcsetUrls(value) {
  const urls = [];
  let i = 0;
  while (i < value.length) {
    while (i < value.length && /[\s,]/.test(value[i])) i++;
    let j = i;
    while (j < value.length && !/\s/.test(value[j])) j++;
    let url = value.slice(i, j);
    if (url.endsWith(',')) { url = url.replace(/,+$/, ''); i = j; } else {
      i = j;
      while (i < value.length && value[i] !== ',') i++;
    }
    if (url) urls.push(url);
  }
  return urls;
}

let count = 0;
for (const page of pages) {
  const html = readFileSync(join(ROOT, page), 'utf8').replace(/<!--[\s\S]*?-->/g, '');
  for (const m of html.matchAll(/\s(href|src|action|poster)="([^"]*)"/g)) { check(page, m[2], m[1]); count++; }
  for (const m of html.matchAll(/\ssrcset="([^"]*)"/g)) {
    for (const url of srcsetUrls(m[1])) { check(page, url, 'srcset'); count++; }
  }
}

const cssDir = join(ROOT, 'assets', 'css');
for (const css of readdirSync(cssDir).filter((f) => f.endsWith('.css'))) {
  const text = readFileSync(join(cssDir, css), 'utf8');
  for (const m of text.matchAll(/url\(\s*['"]?([^'")]+)['"]?\s*\)/g)) {
    check(join('assets', 'css', css), m[1], 'url()');
    count++;
  }
}

const hosts = [...externalHosts].map(([h, n]) => `${h} (${n})`).join(', ') || 'none';
console.log(`Checked ${count} references in ${pages.length} pages and the CSS. External hosts: ${hosts}`);
if (errors.length) {
  console.error(`\n${errors.length} broken reference(s):\n` + errors.map((e) => '  ' + e).join('\n'));
  process.exit(1);
}
console.log('No broken local links or anchors.');
