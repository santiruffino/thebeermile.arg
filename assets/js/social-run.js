/**
 * Social Run · inscripción y pago
 *
 * 1. El formulario se guarda en Netlify Forms (form "social-run") por AJAX.
 * 2. Al guardarse, muestra la tarjeta de pago con botones para copiar monto, alias, CVU y código.
 * 3. Recuerda la inscripción en este navegador (localStorage), así si la persona vuelve a la página
 *    sigue viendo los datos para transferir.
 *
 * Los datos de la cuenta están en social-run.html (atributos data-copy), no acá.
 */

const STORAGE_KEY = "beermile-social-run-2026";

const form = document.querySelector(".sr-form");
const pago = document.querySelector("#pago");

function track(name, params = {}) {
  if (typeof window.gtag === "function") window.gtag("event", name, params);
}

/* ---------- Código de inscripción (para cruzar con la transferencia) ---------- */
function nuevoCodigo() {
  const letras = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"; // sin 0/O ni 1/I/L
  const bytes = new Uint8Array(4);
  window.crypto.getRandomValues(bytes);
  return "SR-" + Array.from(bytes, (b) => letras[b % letras.length]).join("");
}

/* ---------- localStorage (puede fallar en modo privado) ---------- */
function guardar(data) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  } catch {
    /* sin almacenamiento: no pasa nada */
  }
}
function leer() {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY) || "null");
  } catch {
    return null;
  }
}
function borrar() {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    /* nada */
  }
}

/* ---------- Copiar al portapapeles ---------- */
async function copiar(texto) {
  if (navigator.clipboard && window.isSecureContext) {
    try {
      await navigator.clipboard.writeText(texto);
      return true;
    } catch {
      /* sigue con el método viejo */
    }
  }
  const area = document.createElement("textarea");
  area.value = texto;
  area.setAttribute("readonly", "");
  area.style.position = "fixed";
  area.style.opacity = "0";
  document.body.appendChild(area);
  area.select();
  area.setSelectionRange(0, texto.length);
  let ok = false;
  try {
    ok = document.execCommand("copy");
  } catch {
    ok = false;
  }
  area.remove();
  return ok;
}

/* ---------- Tarjeta de pago ---------- */
function mostrarPago({ nombre, codigo }) {
  pago.querySelector('[data-pago="nombre"]').textContent = nombre || "crack";
  pago.querySelector('[data-pago="codigo"]').textContent = codigo;
  pago.querySelector('[data-copy-name="codigo"]').dataset.copy = codigo;
  form.hidden = true;
  pago.hidden = false;
}

if (form && pago) {
  const errorMsg = form.querySelector(".form-error");
  const submitBtn = form.querySelector('[type="submit"]');
  const status = pago.querySelector("[data-copy-status]");

  // Botones de copiar: se desactivan si falta el dato (por ejemplo, alias sin cargar)
  pago.querySelectorAll(".btn-copy").forEach((btn) => {
    const label = btn.textContent.trim();
    if (btn.dataset.copyName !== "codigo" && !btn.dataset.copy)
      btn.disabled = true;

    btn.addEventListener("click", async () => {
      const valor = btn.dataset.copy;
      if (!valor) return;
      const ok = await copiar(valor);
      btn.textContent = ok ? "¡Copiado!" : "Copialo a mano";
      btn.classList.toggle("is-copied", ok);
      status.textContent = ok ? `${btn.dataset.copyName} copiado` : "";
      track("copy_payment_data", { field: btn.dataset.copyName, ok });
      setTimeout(() => {
        btn.textContent = label;
        btn.classList.remove("is-copied");
      }, 2000);
    });
  });

  pago
    .querySelector('[data-track="comprobante"]')
    .addEventListener("click", () => {
      track("send_receipt", { form_name: "social-run" });
    });

  form.addEventListener(
    "focusin",
    () => track("form_start", { form_name: "social-run" }),
    { once: true },
  );

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    errorMsg.hidden = true;
    if (!form.checkValidity()) {
      form.reportValidity();
      return;
    }

    const codigo = nuevoCodigo();
    form.elements.codigo.value = codigo;
    submitBtn.disabled = true;

    try {
      const res = await fetch("/", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams(new FormData(form)).toString(),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);

      const data = { nombre: form.elements.nombre.value.trim(), codigo };
      guardar(data);
      track("sign_up", { form_name: "social-run" });
      mostrarPago(data);
      pago.focus();
      pago.scrollIntoView({ behavior: "smooth", block: "start" });
    } catch (err) {
      errorMsg.hidden = false;
      track("form_error", {
        form_name: "social-run",
        error: String(err.message || err).slice(0, 100),
      });
    } finally {
      submitBtn.disabled = false;
    }
  });

  pago.querySelector('[data-action="reset"]').addEventListener("click", () => {
    borrar();
    form.reset();
    pago.hidden = true;
    form.hidden = false;
    form.querySelector("#nombre").focus();
  });

  // Si ya se inscribió desde este navegador, vuelve directo a los datos de pago
  const previa = leer();
  if (previa && previa.codigo) mostrarPago(previa);
}
