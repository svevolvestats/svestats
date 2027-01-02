// <define:__SPA_ROUTES__>
var define_SPA_ROUTES_default = ["/", "/cards", "/card/:id", "/archetype/:id", "/contact", "/about", "/guide", "/privacy-policy", "/mypage", "/judge", "/changelog", "/card-map", "/lineage", "/recap", "/player/ranking", "/player", "/player/:friendcode", "/venue", "/events", "/venue/:id", "/venue-global", "/venue-global/:id", "/deckbuilder", "/cr", "/card-limit", "/cs-prizes", "/shop-prizes", "/card-limit-predict", "/crunch", "/prices", "/card-eval", "/deck-survey", "/organizer", "/event/:code", "/svgdiff", "/recent-decks", "/tier-list", "/column", "/column/:slug", "/column-editor", "/my-columns", "/board-maker", "/simulator"];

// _shared.js
var CACHE_NAME = `sve-og-${true ? "myeeyd3f" : "dev"}`;
var CACHE_SECONDS = 600;
async function fetchJson(url) {
  const cache = await caches.open(CACHE_NAME);
  const cached = await cache.match(url);
  if (cached) return cached.json();
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url} \u2192 ${res.status}`);
  const text = await res.text();
  await cache.put(url, new Response(text, {
    headers: { "Content-Type": "application/json", "Cache-Control": `max-age=${CACHE_SECONDS}` }
  }));
  return JSON.parse(text);
}
function serveIndex(context) {
  const origin = new URL(context.request.url).origin;
  return context.env.ASSETS.fetch(new Request(`${origin}/index.html`));
}
function escapeHtml(str) {
  return String(str).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}
function injectOG(html, { title, description, imageUrl, pageUrl, canonical }) {
  let out = html;
  out = out.replace(/<title>[^<]*<\/title>/, `<title>${escapeHtml(title)}</title>`);
  out = out.replace(
    /(<meta property="og:title" content=")[^"]*(")/,
    `$1${escapeHtml(title)}$2`
  );
  const descEscaped = escapeHtml(description);
  const prevOut = out;
  out = out.replace(
    /(<meta property="og:description" content=")[\s\S]*?(")/,
    `$1${descEscaped}$2`
  );
  if (out === prevOut) console.warn("[injectOG] og:description replacement failed \u2014 tag missing or malformed in index.html");
  if (description) {
    out = out.replace(/(<meta name="description" content=")[\s\S]*?(")/, `$1${descEscaped}$2`);
  }
  if (canonical) {
    out = out.replace(/<link rel="canonical"[^>]*>/g, "");
    out = out.replace("</head>", `  <link rel="canonical" href="${escapeHtml(canonical)}" />
</head>`);
  }
  out = out.replace(/<meta property="og:url"[^>]*>/g, "");
  if (imageUrl) {
    out = out.replace(/<meta property="og:image"[^>]*>/g, "");
    out = out.replace(/<meta name="twitter:image"[^>]*>/g, "");
  }
  const extra = [
    `<meta property="og:url" content="${escapeHtml(pageUrl)}" />`,
    // imageUrl is built from URL params on some routes (?period=, ?event=, ?s=),
    // so it must be escaped like every other attribute value here.
    imageUrl ? `<meta property="og:image" content="${escapeHtml(imageUrl)}" />` : "",
    imageUrl ? `<meta name="twitter:image" content="${escapeHtml(imageUrl)}" />` : ""
  ].filter(Boolean).join("\n  ");
  out = out.replace("</head>", `  ${extra}
</head>`);
  return out;
}
async function serveNoindex(context, status = 404) {
  const origin = new URL(context.request.url).origin;
  const indexRes = await context.env.ASSETS.fetch(new Request(`${origin}/index.html`));
  const html = (await indexRes.text()).replace(/<link rel="canonical"[^>]*>/g, "").replace("</head>", '  <meta name="robots" content="noindex" />\n</head>');
  return new Response(html, {
    status,
    headers: {
      "Content-Type": "text/html;charset=UTF-8",
      "Cache-Control": "public, max-age=30",
      "X-Robots-Tag": "noindex"
    }
  });
}

// index.js
async function onRequest(context) {
  const { request, env } = context;
  const url = new URL(request.url);
  const origin = url.origin;
  const rawPeriod = url.searchParams.get("period");
  const periodParam = rawPeriod && /^\d{4}-\d{2}-\d{2}~\d{4}-\d{2}-\d{2}$/.test(rawPeriod) ? rawPeriod : null;
  try {
    const dataBase = periodParam ? `${origin}/data/archetypes/${periodParam}` : `${origin}/data`;
    const meta = await fetchJson(`${dataBase}/meta.json`);
    const p = meta.period ?? {};
    const periodStr = p.start && p.end ? `(${p.start}\u301C${p.end})` : "";
    const title = `\u500B\u4EBA\u6226CS\u74B0\u5883${periodStr} | \u30A8\u30DC\u30EB\u30F4\u7D71\u8A08\u5C40`;
    const imageUrl = periodParam ? `${origin}/og/meta/${periodParam}.png` : `${origin}/og/meta.png`;
    const pageUrl = periodParam ? `${origin}/?period=${encodeURIComponent(periodParam)}` : origin;
    const indexRes = await env.ASSETS.fetch(new Request(`${origin}/index.html`));
    const html = await indexRes.text();
    const canonical = periodParam ? pageUrl : `${origin}/`;
    return new Response(injectOG(html, { title, description: "", imageUrl, pageUrl, canonical }), {
      headers: {
        "Content-Type": "text/html;charset=UTF-8",
        // same reasoning as _shared.js serveWithOG: stale HTML points at asset
        // hashes a deploy already replaced
        "Cache-Control": "public, max-age=30"
      }
    });
  } catch {
    return env.ASSETS.fetch(new Request(`${origin}/index.html`));
  }
}

// [[catchall]].js
var EXTRA_ROUTES = ["/index.html", "/migrate"];
var SPA_ROUTES = typeof define_SPA_ROUTES_default !== "undefined" ? define_SPA_ROUTES_default : [];
var ROUTES = SPA_ROUTES.concat(EXTRA_ROUTES).map(compile);
function compile(pattern) {
  const parts = pattern.split("/").filter(Boolean);
  return (segs) => segs.length === parts.length && parts.every((p, i) => p.startsWith(":") ? segs[i] !== "" : p === segs[i]);
}
function isSpaRoute(pathname) {
  const segs = pathname.replace(/\/+$/, "").split("/").filter(Boolean);
  return ROUTES.some((m) => m(segs));
}
async function onRequest2(context) {
  const { request, env } = context;
  const { pathname } = new URL(request.url);
  if (pathname === "/") return onRequest(context);
  if (isSpaRoute(pathname)) return serveIndex(context);
  const res = await env.ASSETS.fetch(request);
  if (res.status !== 200) return res;
  const ct = res.headers.get("Content-Type") || "";
  if (!ct.includes("text/html")) return res;
  const body = await res.text();
  if (!body.includes('<div id="root">')) return new Response(body, res);
  if (!SPA_ROUTES.length) return serveIndex(context);
  return serveNoindex(context);
}
export {
  isSpaRoute,
  onRequest2 as onRequest
};
