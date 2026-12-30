// _shared.js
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

// deckbuilder.js
var R2_PUB = "https://pub-bdbcbaf7e9804fe7a47da87d11c7064c.r2.dev";
async function decodeDeckParam(encoded) {
  try {
    const b64 = encoded.replace(/-/g, "+").replace(/_/g, "/");
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    const ds = new DecompressionStream("deflate-raw");
    const writer = ds.writable.getWriter();
    writer.write(bytes);
    writer.close();
    const buf = await new Response(ds.readable).arrayBuffer();
    const data = JSON.parse(new TextDecoder().decode(buf));
    if (data.v !== 2) return null;
    return { name: data.name || "", cls: data.cls || "", co: data.co === 1 };
  } catch {
    return null;
  }
}
async function fetchSharedDeck(id) {
  try {
    const r = await fetch(`${R2_PUB}/shared/${id}.json`);
    if (!r.ok) return null;
    const data = await r.json();
    if (data.v !== 2) return null;
    return { name: data.name || "", cls: data.cls || "", co: data.co === 1 };
  } catch {
    return null;
  }
}
function buildDeckOG(data, pageUrl) {
  const { name, cls, co } = data;
  const formatLabel = co ? "\u30AF\u30ED\u30B9\u30AA\u30FC\u30D0\u30FC" : "\u30B9\u30BF\u30F3\u30C0\u30FC\u30C9";
  const clsLabel = cls ? `[${cls}]` : "";
  const deckLabel = name || "\u30DE\u30A4\u30C7\u30C3\u30AD";
  return {
    title: `${deckLabel}${clsLabel} | \u30C7\u30C3\u30AD\u30D3\u30EB\u30C0\u30FC | \u30A8\u30DC\u30EB\u30F4\u7D71\u8A08\u5C40`,
    description: cls ? `${cls} ${formatLabel}\u30C7\u30C3\u30AD | Shadowverse EVOLVE \u30C7\u30C3\u30AD\u30D3\u30EB\u30C0\u30FC` : `Shadowverse EVOLVE ${formatLabel}\u30C7\u30C3\u30AD | \u30C7\u30C3\u30AD\u30D3\u30EB\u30C0\u30FC`,
    pageUrl
  };
}
var DEFAULT_OG = {
  title: "\u30C7\u30C3\u30AD\u30D3\u30EB\u30C0\u30FC | \u30A8\u30DC\u30EB\u30F4\u7D71\u8A08\u5C40",
  description: "Shadowverse EVOLVE \u30C7\u30C3\u30AD\u30D3\u30EB\u30C0\u30FC"
};
async function onRequest(context) {
  const url = new URL(context.request.url);
  const rawS = url.searchParams.get("s");
  const rawD = url.searchParams.get("d");
  const s = rawS && /^[0-9A-Za-z]{1,32}$/.test(rawS) ? rawS : null;
  const d = rawD && /^[A-Za-z0-9_\-+/=]+$/.test(rawD) ? rawD : null;
  const noindex = url.search.length > 1 ? "follow" : false;
  if (!s && !d) {
    return serveWithOG(context, {
      ...DEFAULT_OG,
      pageUrl: `${url.origin}/deckbuilder`,
      noindex,
      canonical: noindex ? void 0 : `${url.origin}/deckbuilder`
    });
  }
  const data = s ? await fetchSharedDeck(s) : await decodeDeckParam(d);
  if (!data) {
    return serveWithOG(context, { ...DEFAULT_OG, pageUrl: url.href, noindex });
  }
  const ogProps = buildDeckOG(data, url.href);
  const paramKey = s ? `s=${s}` : `d=${d}`;
  ogProps.imageUrl = `${url.origin}/api/og/deck?${paramKey}`;
  ogProps.noindex = noindex;
  return serveWithOG(context, ogProps);
}
export {
  onRequest
};
