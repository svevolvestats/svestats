// _shared.js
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

// crunch.js
function defaultPack(expansions) {
  const todayJst = new Date(Date.now() + 9 * 36e5).toISOString().slice(0, 10);
  const onSale = (e) => e.release_date ? e.release_date <= todayJst : e.released === true;
  const sorted = [...expansions].sort((a, b) => (a.release_date || "9999").localeCompare(b.release_date || "9999"));
  return sorted.find((e) => !onSale(e) && (e.revealed_count || 0) > 0) || sorted.at(-1);
}
async function onRequest(context) {
  const url = new URL(context.request.url);
  const origin = url.origin;
  const expParam = url.searchParams.get("exp");
  try {
    const crunch = await fetchJson(`${origin}/data/crunch.json`);
    const expansions = crunch?.expansions || [];
    const exp = expansions.find((e) => e.expansion === expParam) || defaultPack(expansions);
    const expLabel = exp ? `${exp.expansion} ${exp.name}` : "";
    const title = exp ? `\u65B0\u5F3E\u30AB\u30FC\u30C9\u756A\u53F7\u63A8\u5B9A ${exp.expansion} | \u30A8\u30DC\u30EB\u30F4\u7D71\u8A08\u5C40` : "\u65B0\u5F3E\u30AB\u30FC\u30C9\u756A\u53F7\u63A8\u5B9A | \u30A8\u30DC\u30EB\u30F4\u7D71\u8A08\u5C40";
    const description = exp ? `Shadowverse EVOLVE ${expLabel} \u306E\u672A\u767A\u58F2\u30AB\u30FC\u30C9\u756A\u53F7\u3092\u3001\u516C\u958B\u6E08\u307F\u30AB\u30FC\u30C9\u3068\u767A\u8868\u30EC\u30A2\u30EA\u30C6\u30A3\u679A\u6570\u304B\u3089\u63A8\u5B9A` : "Shadowverse EVOLVE \u672A\u767A\u58F2\u30D1\u30C3\u30AF\u306E\u30AB\u30FC\u30C9\u756A\u53F7\u3092\u30AF\u30E9\u30B9\u30FB\u30EC\u30A2\u30EA\u30C6\u30A3\u5225\u306B\u63A8\u5B9A";
    const pageUrl = expParam ? `${origin}/crunch?exp=${encodeURIComponent(expParam)}` : `${origin}/crunch`;
    const imageUrl = exp ? `${origin}/og/crunch/${exp.expansion}.png?v=${exp.revealed_count || 0}-${exp.tokens?.revealed_count || 0}` : null;
    return await serveWithOG(context, { title, description, pageUrl, imageUrl });
  } catch {
    return await serveWithOG(context, {
      title: "\u65B0\u5F3E\u30AB\u30FC\u30C9\u756A\u53F7\u63A8\u5B9A | \u30A8\u30DC\u30EB\u30F4\u7D71\u8A08\u5C40",
      description: "Shadowverse EVOLVE \u672A\u767A\u58F2\u30D1\u30C3\u30AF\u306E\u30AB\u30FC\u30C9\u756A\u53F7\u3092\u30AF\u30E9\u30B9\u30FB\u30EC\u30A2\u30EA\u30C6\u30A3\u5225\u306B\u63A8\u5B9A",
      pageUrl: `${origin}/crunch`
    });
  }
}
export {
  onRequest
};
