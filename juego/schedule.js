// Lógica compartida entre el juego (navegador) y el servidor (validación del puntaje).
// El servidor regenera la misma secuencia de vasos a partir de la semilla y revisa
// que cada vaso atrapado haya existido, que estuviera a la altura del corredor en ese
// momento y que el corredor pudiera llegar a tiempo de uno al otro.

export const GAME = {
  W: 360,
  H: 640,
  DURATION: 45, // segundos
  START_Y: -40,
  CATCH_TOP: 520,
  CATCH_BOTTOM: 600,
  CATCH_HALF: 44, // distancia horizontal máxima entre el corredor y el vaso
  MAX_SPEED: 900, // px por segundo del corredor
  MIN_X: 30,
  MAX_X: 330,
};

export const POINTS = { vaso: 10, sticker: 30, aton: 50, excusa: -20 };

export const EXCUSAS = [
  "MAÑANA\nEMPIEZO",
  "HACE\nCALOR",
  "ME DUELE\nTODO",
  "TENGO\nASADO",
  "VA A\nLLOVER",
  "NO LLEGO",
  "ESTOY\nFUERA",
  "EL LUNES\nARRANCO",
];

function mulberry32(a) {
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function buildSchedule(seed) {
  const r = mulberry32(seed >>> 0);
  const items = [];
  let t = 0.8;
  let id = 0;
  while (t < GAME.DURATION - 0.6) {
    const p = t / GAME.DURATION; // 0 → 1 a lo largo de la partida
    const roll = r();
    const pExcusa = 0.12 + 0.2 * p;
    const type =
      roll < pExcusa
        ? "excusa"
        : roll < pExcusa + 0.08
          ? "sticker"
          : roll < pExcusa + 0.13
            ? "aton"
            : "vaso";
    const x = GAME.MIN_X + r() * (GAME.MAX_X - GAME.MIN_X);
    const speed =
      (190 + 250 * p) *
      (0.85 + r() * 0.3) *
      (type === "sticker" ? 1.3 : type === "aton" ? 1.2 : 1);
    const label = Math.floor(r() * EXCUSAS.length);
    items.push({ id: id++, t, x, speed, type, label });
    t += (0.8 - 0.45 * p) * (0.7 + r() * 0.6);
  }
  return items;
}

export function itemY(it, now) {
  return GAME.START_Y + it.speed * (now - it.t);
}

export function catchWindow(it) {
  return [
    it.t + (GAME.CATCH_TOP - GAME.START_Y) / it.speed,
    it.t + (GAME.CATCH_BOTTOM - GAME.START_Y) / it.speed,
  ];
}

// Puntaje de una atrapada según la racha que venía antes.
export function applyCatch(state, type) {
  if (type === "excusa") {
    state.score += POINTS.excusa;
    state.streak = 0;
    state.mult = 1;
    return POINTS.excusa;
  }
  const mult = Math.min(3, 1 + Math.floor(state.streak / 5));
  const pts = POINTS[type] * mult;
  state.score += pts;
  state.streak += 1;
  state.mult = Math.min(3, 1 + Math.floor(state.streak / 5));
  return pts;
}

export function finalScore(state) {
  return Math.max(0, state.score);
}

// catches: [[id, t], ...]. Devuelve { ok, score } o { ok:false, reason }.
export function validateRun(seed, catches) {
  if (!Array.isArray(catches) || catches.length > 400)
    return { ok: false, reason: "formato" };
  const items = buildSchedule(seed);
  const seen = new Set();
  const state = { score: 0, streak: 0, mult: 1 };
  let prev = null;
  let lastT = -1;
  for (const c of catches) {
    if (!Array.isArray(c) || c.length !== 2)
      return { ok: false, reason: "formato" };
    const [id, t] = c;
    if (!Number.isInteger(id) || typeof t !== "number" || !Number.isFinite(t))
      return { ok: false, reason: "formato" };
    if (seen.has(id)) return { ok: false, reason: "repetido" };
    seen.add(id);
    const it = items[id];
    if (!it) return { ok: false, reason: "inexistente" };
    if (t < lastT || t > GAME.DURATION + 0.1)
      return { ok: false, reason: "tiempo" };
    const [a, b] = catchWindow(it);
    if (t < a - 0.08 || t > b + 0.08) return { ok: false, reason: "ventana" };
    if (prev) {
      const dx = Math.abs(it.x - prev.x) - 2 * GAME.CATCH_HALF;
      if (dx > GAME.MAX_SPEED * (t - lastT) + 12)
        return { ok: false, reason: "velocidad" };
    }
    applyCatch(state, it.type);
    prev = it;
    lastT = t;
  }
  return { ok: true, score: finalScore(state) };
}
