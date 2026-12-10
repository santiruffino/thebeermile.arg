import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { getStore } from "@netlify/blobs";

// Clave para firmar las partidas. Si no hay GAME_SECRET en Netlify, se genera
// una sola vez y se guarda en Blobs (store privado, no se sirve al público).
let cached = null;
async function secret() {
  if (cached) return cached;
  const env = process.env.GAME_SECRET;
  if (env && env.length >= 32) return (cached = env);
  const store = getStore({ name: "juego-config", consistency: "strong" });
  let s = await store.get("secret");
  if (!s) {
    await store.set("secret", randomBytes(32).toString("hex"), {
      onlyIfNew: true,
    });
    s = await store.get("secret");
  }
  if (!s) throw new Error("No se pudo obtener la clave del juego");
  return (cached = s);
}

export async function sign(gameId, seed, issuedAt) {
  return createHmac("sha256", await secret())
    .update(`${gameId}.${seed}.${issuedAt}`)
    .digest("hex");
}

export async function verify(gameId, seed, issuedAt, sig) {
  if (typeof sig !== "string" || sig.length !== 64) return false;
  const good = Buffer.from(await sign(gameId, seed, issuedAt), "hex");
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
  const bests = {};
  const top = [];
  let players = 0;
  for (const k of keys) {
    const { score, handle } = parseKey(k);
    if (seen.has(handle)) continue;
    seen.add(handle);
    bests[handle] = score;
    players++;
    if (top.length < limit) top.push({ pos: top.length + 1, handle, score });
  }
  return { top, players, seen: [...seen], bests };
}
