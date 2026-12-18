// Site keys (Netlify edge function; ships as netlify/edge-functions/site-keys.js in the site repo).
// Sends old addresses that carried the data feed's ID to our own key, with no lookup table:
//   /analysis/player-cards/?id=<feed id>   -> ?id=p<10 hex>
//   /analysis/team-cards/?team=<feed id>   -> ?team=c<10 hex>
//   /players/<name>-<feed id>/ (only when that page no longer exists) -> /players/<name>-<6 letters>/
// The key is HMAC-SHA256(SITE_KEY_SECRET, "player:<id>"), the same rule as site_keys.py. The secret is a
// Netlify environment variable and is never in this repository. Without it, pages are served unchanged.
const enc = new TextEncoder();
let hmacKey = null;

async function siteKey(secret, kind, id) {
  hmacKey = hmacKey || crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", await hmacKey, enc.encode(`${kind}:${id}`));
  return kind[0] + Array.from(new Uint8Array(sig), (b) => b.toString(16).padStart(2, "0")).join("").slice(0, 10);
}

export default async (request, context) => {
  const secret = (Netlify.env.get("SITE_KEY_SECRET") || "").trim();
  if (secret.length < 32) return;
  const url = new URL(request.url);
  const m = url.pathname.match(/^\/players\/([a-z0-9-]+)-(\d{1,9})\/?$/);
  if (m) {
    const res = await context.next();
    if (res.status !== 404) return res;
    const k = await siteKey(secret, "player", Number(m[2]));
    const suffix = k.slice(1, 7).replace(/\d/g, (d) => "ghijklmnop"[d]);
    return Response.redirect(new URL(`/players/${m[1]}-${suffix}/`, url), 301);
  }
  let moved = false;
  for (const [param, kind] of [["id", "player"], ["team", "club"]]) {
    const v = url.searchParams.get(param);
    if (v && /^\d{1,9}$/.test(v)) {
      url.searchParams.set(param, await siteKey(secret, kind, Number(v)));
      moved = true;
    }
  }
  if (moved) return Response.redirect(url.toString(), 301);
};

export const config = {
  path: ["/analysis/player-cards", "/analysis/player-cards/*", "/analysis/team-cards", "/analysis/team-cards/*", "/players/*"],
};
