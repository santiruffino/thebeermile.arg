/* ---------------------------------------------------------------
 * Social Run · Analytics (GA4)
 *
 * Los eventos de navegación (cta_click, click_instagram, view_section) los manda
 * main.js, igual que en la home. Acá van los propios de la landing, que arman el
 * embudo: view_item (vio la página) → begin_checkout (tocó "Inscribirme ahora").
 * El pago se hace en Chytapay, otro dominio: ahí GA4 no ve nada, así que
 * begin_checkout es el último paso que podemos medir desde la web.
 * Nunca se envían datos personales.
 * ------------------------------------------------------------- */
(() => {
  const ITEM = {
    item_id: "social-run-2026-12-19",
    item_name: "Social Run",
    item_category: "evento",
    price: 10000,
    quantity: 1,
  };

  const send = (name, params = {}) => {
    if (typeof window.gtag === "function") window.gtag("event", name, params);
  };

  // Vio la página (una vez por carga)
  send("view_item", { currency: "ARS", value: ITEM.price, items: [ITEM] });

  // Tocó "Inscribirme ahora" (hay uno en el hero y otro al final: `location` dice cuál)
  document.querySelectorAll('[data-track="inscribirme"]').forEach((link) => {
    link.addEventListener("click", () => {
      const area = link.closest("section[id]");
      send("begin_checkout", {
        currency: "ARS",
        value: ITEM.price,
        items: [ITEM],
        location: area ? area.id : "otro",
        destination: "chytapay",
        transport_type: "beacon", // el evento sale aunque la página se cierre al navegar
      });
    });
  });
})();
