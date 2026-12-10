import { getStore } from "@netlify/blobs";
import {
  verify,
  json,
  storeName,
  scoreKey,
  topPlayers,
} from "../lib/juego.mjs";
import { validateRun, GAME } from "../../juego/schedule.js";

const HANDLE = /^[a-z0-9._]{2,30}$/;
// Cierre del ranking para el premio: sáb 19/12/2026, 19:00 (hora de Córdoba).
const CIERRE = Date.parse("2026-12-19T19:00:00-03:00");

export default async (req, context) => {
  if (req.method !== "POST") return json({ error: "método" }, 405);
  if (Date.now() >= CIERRE)
    return json({ error: "El ranking ya cerró. ¡Gracias por jugar!" }, 403);
  let body;
  try {
    const text = await req.text();
    if (text.length > 20000) return json({ error: "Partida inválida." }, 400);
    body = JSON.parse(text);
  } catch {
    return json({ error: "Partida inválida." }, 400);
  }
  const { gameId, seed, issuedAt, sig, catches } = body || {};
  const handle = String(body?.handle || "")
    .trim()
    .replace(/^@+/, "")
    .toLowerCase();

  if (!HANDLE.test(handle))
    return json({ error: "Poné un usuario de Instagram válido." }, 400);
  if (
    typeof gameId !== "string" ||
    !/^[0-9a-f-]{36}$/.test(gameId) ||
    !Number.isInteger(seed) ||
    !Number.isInteger(issuedAt)
  )
    return json({ error: "Partida inválida." }, 400);
  if (!(await verify(gameId, seed, issuedAt, sig)))
    return json({ error: "Partida inválida." }, 400);

  const elapsed = Date.now() - issuedAt;
  if (elapsed < (GAME.DURATION - 2) * 1000)
    return json({ error: "Partida inválida." }, 400);
  if (elapsed > 20 * 60 * 1000)
    return json(
      { error: "La partida venció. Jugá otra y guardala al toque." },
      400,
    );

  const run = validateRun(seed, catches);
  if (!run.ok) return json({ error: "No pudimos validar esta partida." }, 400);

  const store = getStore({ name: storeName(context), consistency: "strong" });
  const used = await store.set(`used/${gameId}`, handle, { onlyIfNew: true });
  if (!used.modified) return json({ error: "Esta partida ya se guardó." }, 409);

  await store.setJSON(scoreKey(run.score, handle, gameId), {
    handle,
    score: run.score,
    at: Date.now(),
  });

  const { top, players, seen, bests } = await topPlayers(store, 10);
  const rank = seen.indexOf(handle) + 1;
  return json({
    score: run.score,
    best: bests[handle] ?? run.score,
    rank,
    players,
    top,
  });
};

export const config = { path: "/api/juego/submit" };
