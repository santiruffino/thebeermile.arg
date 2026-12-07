import { getStore } from "@netlify/blobs";
import { json, storeName, topPlayers } from "../lib/juego.mjs";

export default async (req, context) => {
  const store = getStore({ name: storeName(context), consistency: "strong" });
  const { top, players } = await topPlayers(store, 10);
  return json({ top, players });
};

export const config = { path: "/api/juego/top" };
