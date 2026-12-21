// <define:__SPA_ROUTES__>
var define_SPA_ROUTES_default = ["/", "/cards", "/card/:id", "/archetype/:id", "/contact", "/about", "/guide", "/privacy-policy", "/mypage", "/judge", "/changelog", "/card-map", "/lineage", "/recap", "/player/ranking", "/player", "/player/:friendcode", "/venue", "/events", "/venue/:id", "/venue-global", "/venue-global/:id", "/deckbuilder", "/cr", "/card-limit", "/cs-prizes", "/shop-prizes", "/card-limit-predict", "/crunch", "/prices", "/card-eval", "/deck-survey", "/organizer", "/event/:code", "/svgdiff", "/recent-decks", "/tier-list", "/column", "/column/:slug", "/column-editor", "/my-columns", "/board-maker", "/simulator"];

// _shared.js
function serveIndex(context) {
  const origin = new URL(context.request.url).origin;
  return context.env.ASSETS.fetch(new Request(`${origin}/index.html`));
}
async function serveNoindex(context) {
  const origin = new URL(context.request.url).origin;
  const indexRes = await context.env.ASSETS.fetch(new Request(`${origin}/index.html`));
  const html = (await indexRes.text()).replace(/<link rel="canonical"[^>]*>/g, "").replace("</head>", '  <meta name="robots" content="noindex" />\n</head>');
  return new Response(html, {
    status: 404,
    headers: {
      "Content-Type": "text/html;charset=UTF-8",
      "Cache-Control": "public, max-age=30",
      "X-Robots-Tag": "noindex"
    }
  });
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
async function onRequest(context) {
  const { request, env } = context;
  const { pathname } = new URL(request.url);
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
  onRequest
};
