import { randomUUID, randomInt } from "node:crypto";
import { sign, json } from "../lib/juego.mjs";

export default async (req) => {
  if (req.method !== "POST") return json({ error: "método" }, 405);
  const gameId = randomUUID();
  const seed = randomInt(1, 2 ** 31 - 1);
  const issuedAt = Date.now();
  return json({
    gameId,
    seed,
    issuedAt,
    sig: await sign(gameId, seed, issuedAt),
  });
};

export const config = { path: "/api/juego/start" };
