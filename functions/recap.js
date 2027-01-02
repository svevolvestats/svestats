// _shared.js
var CACHE_NAME = `sve-og-${true ? "myea4ggf" : "dev"}`;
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

// recap.js
async function loadIndex(origin, dir, format) {
  try {
    const idx = await fetchJson(`${origin}/data/${dir}/index.json`);
    return (idx || []).map((e) => ({ ...e, format }));
  } catch {
    return [];
  }
}
async function onRequest(context) {
  const { request, env } = context;
  const url = new URL(request.url);
  const origin = url.origin;
  const rawEvent = url.searchParams.get("event");
  const eventId = rawEvent && /^[0-9_]{1,40}$/.test(rawEvent) ? rawEvent : null;
  try {
    const merged = [
      ...await loadIndex(origin, "recap", "kojin"),
      ...await loadIndex(origin, "recap_trio", "trio")
    ].sort((a, b) => (b.date_start || "").localeCompare(a.date_start || ""));
    const entry = eventId ? merged.find((e) => String(e.event_id) === String(eventId)) : merged[0];
    if (!entry && !eventId) throw new Error("no events");
    const resolvedEventId = entry?.event_id ?? eventId;
    const pageUrl = `${origin}/recap?event=${resolvedEventId}`;
    if (entry?.format === "trio") {
      const dateStr2 = entry.date_end && entry.date_end !== entry.date_start ? `${entry.date_start}\u301C${entry.date_end}` : entry.date_start || "";
      const desc2 = entry.participants ? `${entry.participants}\u30C1\u30FC\u30E0\u53C2\u52A0\uFF08${dateStr2}\uFF09\u30C8\u30EA\u30AA\u5927\u4F1A\u7D50\u679C\u30FB\u30A2\u30FC\u30AD\u30BF\u30A4\u30D7\u5206\u6790` : `\uFF08${dateStr2}\uFF09\u30C8\u30EA\u30AA\u5927\u4F1A\u7D50\u679C\u30FB\u30A2\u30FC\u30AD\u30BF\u30A4\u30D7\u5206\u6790`;
      return await serveWithOG(context, {
        title: `${entry.event_title} | \u30A8\u30DC\u30EB\u30F4\u7D71\u8A08\u5C40`,
        description: desc2,
        imageUrl: `${origin}/og/recap/${resolvedEventId}.png`,
        pageUrl
      });
    }
    const meta = await fetchJson(`${origin}/data/recap/${resolvedEventId}/meta.json`);
    const p = meta.period ?? {};
    const dateStr = p.start && p.end && p.start !== p.end ? `${p.start}\u301C${p.end}` : p.start || "";
    const title = `${meta.event_title} | \u30A8\u30DC\u30EB\u30F4\u7D71\u8A08\u5C40`;
    const participantCount = meta.participants ?? meta.total_decks;
    const desc = participantCount != null ? `${participantCount}\u540D\u53C2\u52A0\uFF08${dateStr}\uFF09\u5927\u4F1A\u7D50\u679C\u30FB\u30A2\u30FC\u30AD\u30BF\u30A4\u30D7\u5206\u6790` : `\uFF08${dateStr}\uFF09\u5927\u4F1A\u7D50\u679C\u30FB\u30A2\u30FC\u30AD\u30BF\u30A4\u30D7\u5206\u6790`;
    const imageUrl = `${origin}/og/recap/${resolvedEventId}.png`;
    return await serveWithOG(context, { title, description: desc, imageUrl, pageUrl });
  } catch {
    return env.ASSETS.fetch(new Request(`${origin}/index.html`));
  }
}
export {
  onRequest
};
