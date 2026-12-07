import { createHmac, timingSafeEqual } from "node:crypto";

const secret = () => {
  const s = process.env.GAME_SECRET;
  if (!s || s.length < 32) throw new Error("GAME_SECRET no configurado");
  return s;
};

export function sign(gameId, seed, issuedAt) {
  return createHmac("sha256", secret())
    .update(`${gameId}.${seed}.${issuedAt}`)
    .digest("hex");
}

export function verify(gameId, seed, issuedAt, sig) {
  if (typeof sig !== "string" || sig.length !== 64) return false;
  const good = Buffer.from(sign(gameId, seed, issuedAt), "hex");
  const got = Buffer.from(sig, "hex");
  return got.length === good.length && timingSafeEqual(good, got);
}

// Los deploy previews usan otro store para no ensuciar el ranking real.
export const storeName = (context) =>
  context?.deploy?.context === "production"
    ? "juego-ranking"
    : "juego-ranking-preview";
export const MAX_SCORE = 999999;

export function json(data, status = 200, extra = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
      ...extra,
    },
  });
}

// Clave: r/<999999-puntaje con ceros>/<handle>/<gameId> → orden alfabético = mejor primero.
export function scoreKey(score, handle, gameId) {
  return `r/${String(MAX_SCORE - score).padStart(6, "0")}/${handle}/${gameId}`;
}

export function parseKey(key) {
  const [, inv, handle] = key.split("/");
  return { score: MAX_SCORE - parseInt(inv, 10), handle };
}

export async function topPlayers(store, limit = 10) {
  const { blobs } = await store.list({ prefix: "r/" });
  const keys = blobs.map((b) => b.key).sort();
  const seen = new Set();
  const top = [];
  let players = 0;
  for (const k of keys) {
    const { score, handle } = parseKey(k);
    if (seen.has(handle)) continue;
    seen.add(handle);
    players++;
    if (top.length < limit) top.push({ pos: top.length + 1, handle, score });
  }
  return { top, players, seen: [...seen] };
}
