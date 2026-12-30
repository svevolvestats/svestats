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

// cs-prizes.js
var TITLE = "\u6642\u671F\u5225CS\u8CDE\u54C1 | \u30A8\u30DC\u30EB\u30F4\u7D71\u8A08\u5C40";
var DESC = "Shadowverse EVOLVE \u516C\u8A8DCS\uFF08\u30C1\u30E3\u30F3\u30D4\u30AA\u30F3\u30B7\u30C3\u30D7\uFF09\u306E\u53C2\u52A0\u8CDE\u30FB\u4E0A\u4F4D\u8CDE\u30FB\u512A\u52DD\u8CDE\u306EPR\u30AB\u30FC\u30C9\u304C\u3001\u3044\u3064\u304B\u3089\u3044\u3064\u307E\u3067\u914D\u5E03\u3055\u308C\u3066\u3044\u305F\u304B\u3092\u5E74\u8868\u3067\u78BA\u8A8D\u3067\u304D\u307E\u3059\u3002\u500B\u4EBA\u6226\u30FB\u30C8\u30EA\u30AA\u30D0\u30C8\u30EB\u5BFE\u5FDC\u3002";
async function onRequest(context) {
  const url = new URL(context.request.url);
  const trio = url.searchParams.get("fmt") === "trio";
  try {
    return await serveWithOG(context, {
      title: TITLE,
      description: DESC,
      pageUrl: `${url.origin}/cs-prizes${trio ? "?fmt=trio" : ""}`
    });
  } catch {
    return context.env.ASSETS.fetch(new Request(`${url.origin}/index.html`));
  }
}
export {
  onRequest
};
