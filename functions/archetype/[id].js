// _shared.js
var R2_BASE = "https://pub-bdbcbaf7e9804fe7a47da87d11c7064c.r2.dev";
var CACHE_NAME = `sve-og-${true ? "myeaqqpt" : "dev"}`;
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
function ogImgUrl(path) {
  return path ? `${R2_BASE}/images/${path}` : null;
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
function pathCanonical(origin, path) {
  return `${origin}${path.length > 1 ? path.replace(/\/+$/, "") : path}`;
}
var CANONICAL_PARAMS = [
  ["/", ["period", "era"]],
  ["/recap", ["event"]],
  ["/archetype/*", ["period", "recap", "trio", "era"]],
  ["/lineage", ["class"]],
  ["/guide", ["tab"]],
  ["/cr", ["tab"]],
  ["/venue", ["tab", "kind"]],
  ["/prices", ["card"]]
];
function defaultCanonical(requestUrl) {
  const url = new URL(requestUrl);
  let path = url.pathname;
  if (path.length > 1 && path.endsWith("/")) path = path.replace(/\/+$/, "");
  const rule = CANONICAL_PARAMS.find(([p]) => p.endsWith("/*") ? path.startsWith(p.slice(0, -1)) : path === p);
  const qs = (rule ? rule[1] : []).filter((key) => url.searchParams.get(key)).map((key) => `${key}=${encodeURIComponent(url.searchParams.get(key))}`).join("&");
  return `${url.origin}${path}${qs ? `?${qs}` : ""}`;
}
async function serveWithOG(context, ogProps) {
  const origin = new URL(context.request.url).origin;
  if (!ogProps.noindex && ogProps.canonical === void 0) {
    ogProps = { ...ogProps, canonical: defaultCanonical(context.request.url) };
  }
  const indexRes = await context.env.ASSETS.fetch(new Request(`${origin}/index.html`));
  let html = await indexRes.text();
  if (!ogProps.defaultOG) html = injectOG(html, ogProps);
  else if (ogProps.canonical) {
    html = html.replace("</head>", `  <link rel="canonical" href="${escapeHtml(ogProps.canonical)}" />
</head>`);
  }
  const extraHeaders = {};
  if (ogProps.noindex) {
    const robots = ogProps.noindex === "follow" ? "noindex" : "noindex, nofollow";
    html = html.replace("</head>", `  <meta name="robots" content="${robots}" />
</head>`);
    extraHeaders["X-Robots-Tag"] = robots;
  }
  return new Response(html, {
    headers: {
      ...extraHeaders,
      "Content-Type": "text/html;charset=UTF-8",
      // Keep this short. The HTML names hashed asset files, so a stale copy asks
      // for chunks a deploy already replaced -> 404 -> the error screen, and the
      // screen's recovery button hits the very same cached HTML. 300s meant the
      // site could look broken for five minutes after every deploy; main.jsx only
      // budgets ~4s of automatic retries. The _headers rule for /index.html does
      // not help here — real entry points are /prices, /cards, … not /index.html.
      "Cache-Control": "public, max-age=30"
    }
  });
}

// archetype/[id].js
var NotFound = class extends Error {
};
var PERIOD_RE = /^\d{4}-\d{2}-\d{2}~\d{4}-\d{2}-\d{2}$/;
var EVENT_RE = /^[0-9_]+$/;
async function onRequest(context) {
  const { params, request } = context;
  const archId = decodeURIComponent(params.id);
  const url = new URL(request.url);
  const origin = url.origin;
  let period = url.searchParams.get("period");
  const recap = url.searchParams.get("recap");
  const trio = url.searchParams.get("trio");
  try {
    if (period && !PERIOD_RE.test(period) || recap && !EVENT_RE.test(recap) || trio && !EVENT_RE.test(trio)) throw new NotFound();
    const baseOf = (p2) => p2 ? `${origin}/data/archetypes/${p2}` : `${origin}/data`;
    const dataBase = trio ? `${origin}/data/recap_trio/${trio}` : recap ? `${origin}/data/recap/${recap}` : baseOf(period);
    const cardImgP = fetchJson(`${origin}/data/og/card_img.json`).catch(() => ({}));
    let meta;
    try {
      meta = await fetchJson(`${dataBase}/meta.json`);
    } catch (e) {
      if (e instanceof SyntaxError || /→ 404$/.test(e?.message || "")) throw new NotFound();
      throw e;
    }
    let arch = meta.archetypes?.find((a) => a.id === archId);
    if (!arch && !period && !recap && !trio) {
      const map = await fetchJson(`${origin}/data/og/arch_period.json`);
      if (map[archId]) {
        period = map[archId];
        meta = await fetchJson(`${baseOf(period)}/meta.json`);
        arch = meta.archetypes?.find((a) => a.id === archId);
      }
    }
    if (!arch) throw new NotFound();
    const cardImg = await cardImgP;
    const imageUrl = ogImgUrl((arch.top_cards || []).map((n) => cardImg[n]).find(Boolean));
    const archName = arch.name || archId;
    const p = meta.period ?? {};
    let contextLabel = p.start && p.end ? `${p.start}\u301C${p.end}` : "";
    if (recap || trio) {
      const index = await fetchJson(`${origin}/data/${trio ? "recap_trio" : "recap"}/index.json`).catch(() => null);
      const ev = Array.isArray(index) ? index.find((e) => e.event_id === (trio || recap)) : null;
      contextLabel = ev?.short_name || ev?.event_title || meta.event_title || p.start || "";
    }
    const periodStr = contextLabel ? `\uFF08${contextLabel}\uFF09` : "";
    const title = `${archName}${periodStr} | \u30A8\u30DC\u30EB\u30F4\u7D71\u8A08\u5C40`;
    const winPct = ((arch.win_share ?? 0) * 100).toFixed(2);
    const top8Pct = ((arch.top8_share ?? 0) * 100).toFixed(2);
    const totalLabel = recap && meta.total_decks ? `TOP${meta.total_decks}` : "TOP8";
    const teamPct = meta.total_teams ? ((arch.count ?? 0) / meta.total_teams * 100).toFixed(2) : "0.00";
    const desc = trio ? `\u30C1\u30FC\u30E0: ${arch.count ?? 0}/${meta.total_teams ?? 0}(${teamPct}%) | \u512A\u52DD\u30C1\u30FC\u30E0\u5185: ${arch.winner ?? 0}` : `\u512A\u52DD: ${arch.winner ?? 0}\u56DE(${winPct}%) | ${totalLabel}: ${arch.count ?? 0}\u56DE(${top8Pct}%)`;
    const bare = pathCanonical(origin, `/archetype/${archId}`);
    const canonical = trio ? `${bare}?trio=${encodeURIComponent(trio)}` : recap ? `${bare}?recap=${encodeURIComponent(recap)}` : bare;
    return await serveWithOG(context, { title, description: desc, imageUrl, pageUrl: canonical, canonical });
  } catch (e) {
    if (e instanceof NotFound) return serveNoindex(context);
    return serveIndex(context);
  }
}
export {
  onRequest
};
