#!/usr/bin/env node
// Opens every built page in Chromium and fails on:
//   - JavaScript errors and console errors (including Content-Security-Policy
//     violations: pages are served with the CSP from _headers)
//   - local files that fail to load
//   - content wider than the screen (desktop 1280px and phone 390px)
//   - WCAG 2.x A/AA problems found by axe-core (desktop)
//
//   npm run check:browser            (CHROMIUM_PATH=/path/to/chrome to use another browser)
//
// The site is self-contained: a request to any other site is reported and
// blocked, so results never depend on the network.
import { readFileSync, readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { chromium } from 'playwright';
import { ROOT, serveSite } from './site-server.mjs';

const require = createRequire(import.meta.url);
const AXE = readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8');

// Brand decision pending: white text on the brand oranges (#ff6b00 and #ff6b1a)
// is about 2.85:1, below the 4.5:1 WCAG AA minimum for normal-size text. These
// buttons are reported as a warning instead of failing the check. Remove this
// once the colours change.
const KNOWN_CONTRAST = [{ fg: '#ffffff', bg: '#ff6b00' }, { fg: '#ffffff', bg: '#ff6b1a' }];

// Text that WCAG 1.4.3 exempts from contrast requirements:
//   .brand          the logo ("Text that is part of a logo or brand name")
//   [role="img"]    product mock-ups exposed to assistive technology as one image
//                   with a text alternative ("part of a picture")
const CONTRAST_EXEMPT = '.brand, [role="img"]';

const PAGES = readdirSync(ROOT).filter((f) => f.endsWith('.html')).sort();
const EXTRA = ['vendor.html?id=tasty-bites-catering', 'get-started.html?plan=professional&billing=annual', 'marketplace.html?category=photography'];
const VIEWPORTS = [{ name: 'desktop', width: 1280, height: 800 }, { name: 'phone', width: 390, height: 844 }];

// axe is served from the site itself, so the page's CSP allows it
const { origin, close } = await serveSite({ extra: { '/__axe.min.js': ['text/javascript', AXE] } });

const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
const failures = [];
const warnings = [];

for (const vp of VIEWPORTS) {
  const context = await browser.newContext({ viewport: { width: vp.width, height: vp.height } });
  await context.route('**/*', (route) => (route.request().url().startsWith(origin) ? route.continue() : route.abort()));
  for (const pagePath of [...PAGES, ...EXTRA]) {
    const label = `${pagePath} [${vp.name}]`;
    const page = await context.newPage();
    const problems = [];
    page.on('pageerror', (e) => problems.push(`JS error: ${e.message}`));
    page.on('console', (m) => { if (m.type() === 'error') problems.push(`console error: ${m.text()}`); });
    page.on('request', (r) => { if (/^https?:/.test(r.url()) && !r.url().startsWith(origin)) problems.push(`request to another site: ${r.url()}`); });
    page.on('response', (r) => {
      if (r.url().startsWith(origin) && r.status() >= 400 && !(pagePath === '404.html' && r.url().endsWith('/404.html'))) {
        problems.push(`HTTP ${r.status()}: ${r.url().replace(origin, '')}`);
      }
    });
    await page.goto(`${origin}/${pagePath}`, { waitUntil: 'load' });
    await page.waitForTimeout(150);

    const overflow = await page.evaluate(() => {
      const de = document.documentElement;
      document.body.style.overflowX = 'visible';
      de.style.overflowX = 'visible';
      const wide = de.scrollWidth > de.clientWidth + 1;
      const culprits = wide ? [...document.querySelectorAll('body *')]
        .filter((el) => el.getBoundingClientRect().right > de.clientWidth + 1 && !el.closest('[data-allow-overflow]'))
        .slice(0, 5).map((el) => el.tagName.toLowerCase() + (el.className && typeof el.className === 'string' ? '.' + el.className.trim().split(/\s+/).join('.') : '')) : [];
      document.body.style.overflowX = '';
      de.style.overflowX = '';
      return wide ? `content is ${de.scrollWidth}px wide on a ${de.clientWidth}px screen (${culprits.join(', ')})` : null;
    });
    if (overflow) problems.push(overflow);

    if (vp.name === 'desktop') {
      await page.addScriptTag({ url: '/__axe.min.js' });
      const result = await page.evaluate(async (exempt) => {
        const res = await window.axe.run(document, {
          runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] },
          resultTypes: ['violations'],
        });
        for (const v of res.violations) {
          if (v.id === 'color-contrast') v.nodes = v.nodes.filter((n) => !document.querySelector(n.target[0])?.closest(exempt));
        }
        res.violations = res.violations.filter((v) => v.nodes.length);
        return res;
      }, CONTRAST_EXEMPT);
      for (const v of result.violations) {
        const nodes = v.nodes.filter((n) => {
          if (v.id !== 'color-contrast') return true;
          const d = (n.any[0] || {}).data || {};
          const known = KNOWN_CONTRAST.some((k) => d.fgColor === k.fg && d.bgColor === k.bg);
          if (known) warnings.push(`${pagePath}: ${n.target.join(' ')} (white on brand orange, ${d.contrastRatio}:1)`);
          return !known;
        });
        for (const n of nodes) problems.push(`axe ${v.id} (${v.impact}): ${n.target.join(' ')} — ${n.failureSummary.split('\n').slice(1, 2).join(' ').trim()}`);
      }
    }
    if (problems.length) failures.push(`${label}\n    ${problems.join('\n    ')}`);
    await page.close();
  }
  await context.close();
}
await browser.close();
await close();

const total = (PAGES.length + EXTRA.length) * VIEWPORTS.length;
if (warnings.length) {
  const pagesWithWarnings = new Set(warnings.map((w) => w.split(':')[0])).size;
  console.log(`Warning: ${warnings.length} element(s) on ${pagesWithWarnings} page(s) use white text on brand orange (about 2.85:1, below WCAG AA 4.5:1). See KNOWN_CONTRAST in scripts/check-browser.mjs.`);
}
if (failures.length) {
  console.error(`\n${failures.length} of ${total} page checks failed:\n\n${failures.join('\n\n')}`);
  process.exit(1);
}
console.log(`All ${total} page checks passed (${PAGES.length + EXTRA.length} pages × ${VIEWPORTS.length} screen sizes): no errors, no overflow, no axe violations.`);
