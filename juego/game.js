import {
  GAME,
  EXCUSAS,
  buildSchedule,
  itemY,
  applyCatch,
  finalScore,
} from "/juego/schedule.js";

// Texto del premio que se muestra en la portada. Vacío = no se muestra.
const PREMIO =
  "El 1° del ranking al sáb 19/12 a las 19 h gana un premio en el Social Run";
const SHARE_URL = location.origin + "/juego/";

const C = {
  negro: "#16130F",
  crema: "#FBF6EC",
  celeste: "#2B9BCB",
  celesteClaro: "#4BB8E0",
  suave: "#D6ECF7",
  birra: "#F2B705",
  blanco: "#FFFFFF",
};

const $ = (id) => document.getElementById(id);
const cv = $("cv");
const ctx = cv.getContext("2d");
const mascot = new Image();
mascot.src = "/juego/assets/mascota.svg";
const atonLogo = new Image();
atonLogo.src = "/juego/assets/aton.png";

let dpr = 1;
function resize() {
  const r = cv.getBoundingClientRect();
  dpr = Math.min(3, (r.width / GAME.W) * (window.devicePixelRatio || 1));
  cv.width = Math.round(GAME.W * dpr);
  cv.height = Math.round(GAME.H * dpr);
}
window.addEventListener("resize", () => {
  resize();
  if (!game) drawIdle();
});

// ---------- estado ----------
let game = null;
let token = null;
let lastResult = null;

function show(id) {
  for (const s of ["s-home", "s-over", "s-rank"]) $(s).hidden = s !== id;
}

// ---------- controles ----------
function pointerX(e) {
  const r = cv.getBoundingClientRect();
  return ((e.clientX - r.left) / r.width) * GAME.W;
}
cv.addEventListener("pointerdown", (e) => {
  if (game) {
    game.target = pointerX(e);
    cv.setPointerCapture(e.pointerId);
  }
});
cv.addEventListener("pointermove", (e) => {
  if (game) game.target = pointerX(e);
});
const keys = new Set();
window.addEventListener("keydown", (e) => {
  if (["ArrowLeft", "ArrowRight", "a", "d"].includes(e.key)) {
    keys.add(e.key);
    if (game) game.target = null;
  }
});
window.addEventListener("keyup", (e) => keys.delete(e.key));

// ---------- partida ----------
async function getToken() {
  try {
    const ctrl = new AbortController();
    const to = setTimeout(() => ctrl.abort(), 5000);
    const res = await fetch("/api/juego/start", {
      method: "POST",
      signal: ctrl.signal,
    });
    clearTimeout(to);
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

async function startGame() {
  $("b-play").disabled =
    $("b-again").disabled =
    $("b-rank-play").disabled =
      true;
  token = await getToken();
  const seed = token ? token.seed : (Math.random() * 2 ** 31) | 0;
  $("b-play").disabled =
    $("b-again").disabled =
    $("b-rank-play").disabled =
      false;
  show(null);
  resize();
  game = {
    seed,
    items: buildSchedule(seed),
    next: 0,
    active: [],
    now: 0,
    x: GAME.W / 2,
    target: null,
    catches: [],
    fx: [],
    state: { score: 0, streak: 0, mult: 1 },
    counts: { vaso: 0, sticker: 0, aton: 0, excusa: 0 },
    lane: 0,
    running: false,
    shake: 0,
  };
  $("hud").hidden = false;
  updateHud();
  await countdown();
  game.running = true;
  last = performance.now();
  requestAnimationFrame(loop);
}

function countdown() {
  return new Promise((resolve) => {
    const el = $("count");
    el.hidden = false;
    let n = 3;
    const tick = () => {
      if (n === 0) {
        el.textContent = "¡YA!";
        setTimeout(() => {
          el.hidden = true;
          resolve();
        }, 350);
        return;
      }
      el.textContent = n--;
      draw();
      setTimeout(tick, 650);
    };
    tick();
  });
}

let last = 0;
function loop(ts) {
  if (!game || !game.running) return;
  const dt = Math.min(0.05, Math.max(0, (ts - last) / 1000));
  last = ts;
  step(dt);
  draw();
  if (game.now >= GAME.DURATION) return endGame();
  requestAnimationFrame(loop);
}

function step(dt) {
  const g = game;
  g.now = Math.min(GAME.DURATION, g.now + dt);
  g.lane = (g.lane + dt * (260 + 200 * (g.now / GAME.DURATION))) % 80;

  // movimiento del corredor (velocidad máxima limitada, igual que en la validación)
  const vmax = GAME.MAX_SPEED * 0.95;
  let dir = 0;
  if (keys.has("ArrowLeft") || keys.has("a")) dir -= 1;
  if (keys.has("ArrowRight") || keys.has("d")) dir += 1;
  if (dir) g.x += dir * vmax * 0.7 * dt;
  else if (g.target != null) {
    const d = g.target - g.x;
    g.x += Math.sign(d) * Math.min(Math.abs(d), vmax * dt);
  }
  g.x = Math.max(GAME.MIN_X - 10, Math.min(GAME.MAX_X + 10, g.x));

  while (g.next < g.items.length && g.items[g.next].t <= g.now)
    g.active.push(g.items[g.next++]);

  g.active = g.active.filter((it) => {
    const y = itemY(it, g.now);
    if (
      y >= GAME.CATCH_TOP &&
      y <= GAME.CATCH_BOTTOM &&
      Math.abs(g.x - it.x) <= GAME.CATCH_HALF
    ) {
      const pts = applyCatch(g.state, it.type);
      g.catches.push([it.id, Math.round(g.now * 1000) / 1000]);
      g.counts[it.type]++;
      g.fx.push({
        x: it.x,
        y: y - 20,
        text: (pts > 0 ? "+" : "−") + Math.abs(pts),
        bad: pts < 0,
        life: 0.8,
      });
      if (pts < 0) {
        g.shake = 0.25;
        navigator.vibrate?.(60);
      }
      updateHud();
      return false;
    }
    return y < GAME.H + 60;
  });

  g.fx = g.fx.filter((f) => ((f.life -= dt), (f.y -= 50 * dt), f.life > 0));
  g.shake = Math.max(0, g.shake - dt);
  $("hud-time").textContent = Math.ceil(GAME.DURATION - g.now);
}

function updateHud() {
  $("hud-score").textContent = finalScore(game.state);
  $("hud-mult").textContent = "x" + game.state.mult;
}

function endGame() {
  const g = game;
  g.running = false;
  $("hud").hidden = true;
  const score = finalScore(g.state);
  lastResult = { score, catches: g.catches, token };
  const best = Math.max(score, +localStorage.getItem("cv_best") || 0);
  localStorage.setItem("cv_best", best);
  $("o-score").textContent = score;
  $("o-detail").textContent =
    `${g.counts.vaso} birras · ${g.counts.sticker} stickers · ${g.counts.aton} Aton · ${g.counts.excusa} excusas · récord ${best}`;
  $("o-rank").hidden = true;
  $("f-save").hidden = false;
  $("b-save").disabled = false;
  $("i-handle").value = localStorage.getItem("cv_handle") || "";
  setMsg(
    token ? "" : "Sin conexión: esta partida no se puede guardar.",
    !token,
  );
  $("b-save").disabled = !token;
  game = null;
  show("s-over");
  // Si ya guardó antes con su @, se guarda sola.
  const known = localStorage.getItem("cv_handle");
  if (token && known) saveScore(known);
}

function setMsg(text, err = false) {
  const m = $("o-msg");
  m.textContent = text;
  m.className = "msg" + (err ? " err" : "");
}

// ---------- ranking ----------
function renderList(el, top, me) {
  el.innerHTML = "";
  if (!top.length) {
    const li = document.createElement("li");
    li.className = "empty";
    li.textContent = "Todavía nadie. ¡Estrenalo vos!";
    el.append(li);
    return;
  }
  for (const r of top) {
    const li = document.createElement("li");
    if (r.handle === me) li.className = "me";
    const p = document.createElement("span");
    p.className = "p";
    p.textContent = r.pos;
    const h = document.createElement("span");
    h.className = "h";
    h.textContent = "@" + r.handle;
    const s = document.createElement("span");
    s.className = "s";
    s.textContent = r.score;
    li.append(p, h, s);
    el.append(li);
  }
}

$("f-save").addEventListener("submit", (e) => {
  e.preventDefault();
  const handle = $("i-handle").value.trim().replace(/^@+/, "").toLowerCase();
  if (!/^[a-z0-9._]{2,30}$/.test(handle))
    return setMsg(
      "Usá tu usuario de Instagram: letras, números, punto o guion bajo.",
      true,
    );
  saveScore(handle);
});

// Guarda la partida. Cada partida se guarda una vez; el ranking toma el mejor
// puntaje de cada @, así que se puede jugar todas las veces que quieran.
async function saveScore(handle) {
  if (!lastResult?.token) return;
  $("b-save").disabled = true;
  setMsg("Guardando…");
  try {
    const res = await fetch("/api/juego/submit", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        ...lastResult.token,
        handle,
        catches: lastResult.catches,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setMsg(data.error || "No se pudo guardar.", true);
      $("b-save").disabled = res.status === 409;
      return;
    }
    localStorage.setItem("cv_handle", handle);
    lastResult.token = null;
    $("f-save").hidden = true;
    setMsg("");
    const box = $("o-rank");
    box.innerHTML = "";
    const p = document.createElement("p");
    p.className = "sub";
    const pos =
      data.rank > 0 && data.rank <= 10
        ? `estás <b>${data.rank}°</b> en el ranking`
        : data.rank > 0
          ? `vas <b>${data.rank}°</b> de ${data.players}`
          : "";
    if (data.score >= data.best)
      p.innerHTML =
        `¡Nuevo récord para @${handle}!` + (pos ? ` Ahora ${pos}.` : "");
    else
      p.innerHTML =
        `Guardado. Tu mejor sigue siendo <b>${data.best}</b>` +
        (pos ? ` y ${pos}.` : ".") +
        " ¡Dale que podés mejorarlo!";
    const ol = document.createElement("ol");
    ol.className = "list";
    renderList(ol, data.top, handle);
    const change = document.createElement("button");
    change.type = "button";
    change.className = "link";
    change.textContent = `¿No sos @${handle}? Cambiar usuario`;
    change.onclick = () => {
      localStorage.removeItem("cv_handle");
      change.textContent = "Listo: en la próxima partida te pedimos tu @.";
      change.disabled = true;
    };
    box.append(p, ol, change);
    box.hidden = false;
  } catch {
    setMsg("Se cortó la conexión. Probá de nuevo.", true);
    $("b-save").disabled = false;
  }
}

async function openRanking() {
  show("s-rank");
  $("r-meta").textContent = "Cargando…";
  $("r-list").innerHTML = "";
  try {
    const res = await fetch("/api/juego/top");
    const data = await res.json();
    renderList($("r-list"), data.top, localStorage.getItem("cv_handle"));
    $("r-meta").textContent = data.players
      ? `${data.players} ${data.players === 1 ? "jugador" : "jugadores"} hasta ahora`
      : "";
  } catch {
    $("r-meta").textContent = "No pudimos cargar el ranking. Probá de nuevo.";
  }
}

async function share() {
  const score = lastResult?.score ?? 0;
  const text = `Hice ${score} puntos en Cazavasos de The Beer Mile ARG 🍺🏃 ¿Me ganás?`;
  try {
    if (navigator.share)
      await navigator.share({ title: "Cazavasos", text, url: SHARE_URL });
    else {
      await navigator.clipboard.writeText(`${text} ${SHARE_URL}`);
      setMsg("Link copiado. ¡Pasáselo a tu running team!");
    }
  } catch {}
}

$("b-play").onclick = startGame;
$("b-again").onclick = startGame;
$("b-rank-play").onclick = startGame;
$("b-rank").onclick = openRanking;
$("b-rank-back").onclick = () => {
  show("s-home");
  drawIdle();
};
$("b-share").onclick = share;
$("prize").textContent = PREMIO;

// ---------- dibujo ----------
function draw() {
  const g = game;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  if (g && g.shake > 0)
    ctx.translate((Math.random() - 0.5) * 8, (Math.random() - 0.5) * 6);
  drawTrack(g ? g.lane : 0);
  if (!g) return;
  for (const it of g.active) {
    const y = itemY(it, g.now);
    if (it.type === "vaso") drawVaso(it.x, y);
    else if (it.type === "sticker") drawSticker(it.x, y, g.now);
    else if (it.type === "aton") drawAton(it.x, y, g.now);
    else drawExcusa(it.x, y, EXCUSAS[it.label]);
  }
  drawMascot(g.x);
  for (const f of g.fx) {
    ctx.globalAlpha = Math.min(1, f.life * 2);
    ctx.font = "26px Anton, sans-serif";
    ctx.textAlign = "center";
    ctx.lineWidth = 5;
    ctx.strokeStyle = C.crema;
    ctx.strokeText(f.text, f.x, f.y);
    ctx.fillStyle = f.bad ? C.negro : C.celeste;
    ctx.fillText(f.text, f.x, f.y);
    ctx.globalAlpha = 1;
  }
}

function drawTrack(offset) {
  ctx.fillStyle = C.crema;
  ctx.fillRect(-10, -10, GAME.W + 20, GAME.H + 20);
  ctx.strokeStyle = C.suave;
  ctx.lineWidth = 4;
  for (const x of [72, 144, 216, 288]) {
    for (let y = -80 + offset; y < GAME.H; y += 80) {
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x, y + 44);
      ctx.stroke();
    }
  }
  ctx.fillStyle = C.suave;
  ctx.fillRect(0, GAME.H - 22, GAME.W, 22);
}

function drawVaso(x, y) {
  const w = 34,
    b = 24,
    h = 44,
    top = y - h / 2;
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(x - w / 2, top);
  ctx.lineTo(x + w / 2, top);
  ctx.lineTo(x + b / 2, top + h);
  ctx.lineTo(x - b / 2, top + h);
  ctx.closePath();
  ctx.fillStyle = C.blanco;
  ctx.fill();
  ctx.save();
  ctx.clip();
  ctx.fillStyle = C.birra;
  ctx.fillRect(x - w, top + 10, w * 2, h);
  ctx.restore();
  ctx.lineWidth = 3;
  ctx.strokeStyle = C.negro;
  ctx.lineJoin = "round";
  ctx.stroke();
  ctx.fillStyle = C.blanco;
  for (const [dx, r] of [
    [-10, 6],
    [-1, 8],
    [9, 6],
  ]) {
    ctx.beginPath();
    ctx.arc(x + dx, top + 1, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.arc(x - 1, top + 1, 6.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawAton(x, y, t) {
  const w = 48,
    h = 58;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(Math.sin(t * 4 + x) * 0.15);
  ctx.fillStyle = C.blanco;
  ctx.strokeStyle = C.negro;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.roundRect(-w / 2, -h / 2, w, h, 9);
  ctx.fill();
  ctx.stroke();
  if (atonLogo.complete && atonLogo.naturalWidth)
    ctx.drawImage(atonLogo, -20, -25, 40, 50);
  ctx.restore();
}

function drawSticker(x, y, t) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(Math.sin(t * 5 + x) * 0.3);
  ctx.beginPath();
  ctx.arc(0, 0, 22, 0, Math.PI * 2);
  ctx.fillStyle = C.celeste;
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = C.negro;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(0, 0, 16, 0, Math.PI * 2);
  ctx.strokeStyle = C.crema;
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.fillStyle = C.negro;
  ctx.font = "17px Anton, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("0,0", 0, 1);
  ctx.restore();
}

function drawExcusa(x, y, text) {
  const lines = text.split("\n");
  const w = 92,
    h = lines.length > 1 ? 44 : 30;
  ctx.save();
  ctx.fillStyle = C.negro;
  ctx.beginPath();
  ctx.roundRect(x - w / 2, y - h / 2, w, h, 10);
  ctx.moveTo(x - 8, y + h / 2);
  ctx.lineTo(x - 2, y + h / 2 + 9);
  ctx.lineTo(x + 6, y + h / 2);
  ctx.fill();
  ctx.fillStyle = C.crema;
  ctx.font = "700 12px Archivo, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  lines.forEach((l, i) =>
    ctx.fillText(l, x, y + (i - (lines.length - 1) / 2) * 15),
  );
  ctx.restore();
}

function drawMascot(x) {
  const s = 0.26;
  const bob = game && game.running ? Math.sin(game.now * 18) * 2 : 0;
  // centro del vaso en el SVG ≈ (292, 300); lo ubicamos en la zona de atrapada
  if (mascot.complete && mascot.naturalWidth) {
    ctx.drawImage(mascot, x - 292 * s, 556 - 300 * s + bob, 560 * s, 560 * s);
  } else {
    ctx.fillStyle = C.birra;
    ctx.fillRect(x - 15, 535, 30, 40);
  }
}

function drawIdle() {
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  drawTrack(0);
}

resize();
drawIdle();
