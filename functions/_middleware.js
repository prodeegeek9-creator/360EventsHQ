// Cloudflare Pages middleware: pretty URLs for public pages.
//   <slug>.downtownevents.com/        -> site.html (site.js reads the subdomain from the hostname)
//   downtownevents.com/p/<slug>       -> 302 profile.html?u=<slug>   (planner public profile, F21)
//   downtownevents.com/e/<slug>       -> 302 site.html?s=<slug>      (event site without wildcard DNS)
// (/p and /e redirect rather than rewrite because pages load assets with relative paths.)
// Requires a wildcard DNS record (*.downtownevents.com) pointing at the Pages project. See docs/SETUP.md.
const ROOT = "downtownevents.com";
const RESERVED = new Set(["www", "app", "api", "admin", "n8n", "mail"]);

export async function onRequest({ request, next, env }) {
  const url = new URL(request.url);
  const root = env.ROOT_DOMAIN || ROOT;
  const host = url.hostname;
  const isAsset = /\.[a-z0-9]+$/i.test(url.pathname) && !url.pathname.endsWith(".html");

  if (host.endsWith("." + root) && !isAsset) {
    const sub = host.slice(0, -(root.length + 1));
    if (!RESERVED.has(sub) && (url.pathname === "/" || url.pathname === "/index.html")) {
      return env.ASSETS.fetch(new Request(new URL("/site" + url.search, url), request));   // Pages serves site.html at /site
    }
  }
  const m = url.pathname.match(/^\/(p|e)\/([a-z0-9-]+)\/?$/i);
  if (m) {
    const target = m[1] === "p" ? `/profile.html?u=${m[2]}` : `/site.html?s=${m[2]}`;
    return Response.redirect(new URL(target, url).toString(), 302);
  }
  return next();
}
