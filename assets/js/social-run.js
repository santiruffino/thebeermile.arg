/* Social Run: mide el clic en "Inscribirme ahora" (GA4, si está cargado). */
document.querySelectorAll('[data-track="inscribirme"]').forEach((link) => {
  link.addEventListener("click", () => {
    if (typeof window.gtag === "function")
      window.gtag("event", "begin_checkout", { form_name: "social-run" });
  });
});
