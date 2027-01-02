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

// cr.js
var NUM_RE = /^\d+(?:\.\d+)*$/;
var CS_NUM_RE = /^(?:\d+(?:\.\d+)?(?:\(\d+\))?|T\d+|TA(?:\.\d+)?|TB)$/;
var DEFAULT_TITLE = "\u7DCF\u5408\u30EB\u30FC\u30EB (CR) | \u30A8\u30DC\u30EB\u30F4\u7D71\u8A08\u5C40";
var DEFAULT_DESC = "Shadowverse EVOLVE \u7DCF\u5408\u30EB\u30FC\u30EB\uFF08CR\uFF09\u3092\u691C\u7D22\u30FB\u6761\u6587\u30EA\u30F3\u30AF\u3067\u304D\u308B\u975E\u516C\u5F0F\u7248";
var CS_TITLE = "CS\u5927\u4F1A\u898F\u7D04 | \u30A8\u30DC\u30EB\u30F4\u7D71\u8A08\u5C40";
var CS_DESC = "Shadowverse EVOLVE Championship\uFF08CS\uFF09\u306E\u5927\u4F1A\u898F\u7D04\u30FB\u30C8\u30E9\u30D6\u30EB\u5BFE\u5FDC\u898F\u7D04\u3092\u691C\u7D22\u30FB\u6761\u6587\u30EA\u30F3\u30AF\u3067\u304D\u308B\u975E\u516C\u5F0F\u7248\uFF08\u500B\u4EBA\u6226/\u30C8\u30EA\u30AA\u30D0\u30C8\u30EB\u3001\u6539\u8A02\u5C65\u6B74\u3064\u304D\uFF09";
function truncate(s, n = 150) {
  s = String(s).replace(/\s+/g, " ").trim();
  return s.length > n ? s.slice(0, n - 1) + "\u2026" : s;
}
async function onRequest(context) {
  const url = new URL(context.request.url);
  const r = url.searchParams.get("r");
  const tab = url.searchParams.get("tab");
  if (tab === "qa") {
    return serveWithOG(context, {
      title: "\u516C\u5F0FQ&A\u4E00\u89A7 | \u30A8\u30DC\u30EB\u30F4\u7D71\u8A08\u5C40",
      description: "Shadowverse EVOLVE \u516C\u5F0F\u30AB\u30FC\u30C9Q&A\uFF08\u88C1\u5B9A\uFF09\u3092No.\u9806\u30FB\u30AD\u30FC\u30EF\u30FC\u30C9\u30FB\u30AF\u30E9\u30B9\u30FB\u53CE\u9332\u5F3E\u3067\u691C\u7D22\u3067\u304D\u308B\u975E\u516C\u5F0F\u4E00\u89A7",
      pageUrl: `${url.origin}/cr?tab=qa`
    });
  }
  if (tab === "cs") {
    const fmt = url.searchParams.get("fmt") === "trio" ? "trio" : "solo";
    const base = `${url.origin}/cr?tab=cs${fmt === "trio" ? "&fmt=trio" : ""}`;
    if (r && CS_NUM_RE.test(r)) {
      try {
        const cs = await fetchJson(`${url.origin}/data/cs/${fmt}.json`);
        const rule = cs.rules.find((x) => x.num === r);
        if (rule) {
          const head = rule.label ? `${rule.label} ${rule.text}` : rule.label === "" ? rule.text : `${rule.num} ${rule.text}`;
          return serveWithOG(context, {
            title: `CS\u5927\u4F1A\u898F\u7D04 ${rule.num} | \u30A8\u30DC\u30EB\u30F4\u7D71\u8A08\u5C40`,
            description: truncate(head),
            pageUrl: `${base}&r=${encodeURIComponent(r)}`
          });
        }
      } catch {
      }
    }
    return serveWithOG(context, { title: CS_TITLE, description: CS_DESC, pageUrl: base });
  }
  if (r && NUM_RE.test(r)) {
    try {
      const cr = await fetchJson(`${url.origin}/data/cr.json`);
      const rule = cr.rules.find((x) => x.num === r);
      if (rule) {
        return serveWithOG(context, {
          title: `\u7DCF\u5408\u30EB\u30FC\u30EB ${rule.num} | \u30A8\u30DC\u30EB\u30F4\u7D71\u8A08\u5C40`,
          description: truncate(`${rule.num} ${rule.text}`),
          pageUrl: `${url.origin}/cr?r=${encodeURIComponent(r)}`
        });
      }
    } catch {
    }
  }
  return serveWithOG(context, {
    title: DEFAULT_TITLE,
    description: DEFAULT_DESC,
    pageUrl: `${url.origin}/cr`
  });
}
export {
  onRequest
};
