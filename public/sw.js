// Intercept only the app's launch URL. Never replay a form or store a page,
// token, query string, or account identifier on this device.
self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.mode !== "navigate" || request.method !== "GET") return;
  const url = new URL(request.url);
  if (
    url.origin !== self.location.origin ||
    url.search ||
    !/^\/(en|fr)\/app$/.test(url.pathname)
  )
    return;
  const fr = url.pathname === "/fr/app";
  event.respondWith(
    fetch(request, { cache: "no-store" }).catch(
      () =>
        new Response(
          `<!doctype html><html lang="${fr ? "fr" : "en"}"><meta charset="utf-8">
        <meta name="viewport" content="width=device-width,initial-scale=1">
        <title>SilentDiff</title>
        <style>body{color-scheme:light dark;background:Canvas;color:CanvasText;font:1rem/1.6 system-ui;margin:15vh auto;padding:1.5rem;max-width:28rem}a{display:inline-block;padding:.75rem 1.5rem;color:white;background:#1d5bff;border-radius:2rem}</style>
        <main><h1>SilentDiff</h1>
        <p>${fr ? "Votre espace est inaccessible. Vérifiez votre connexion puis réessayez." : "We couldn’t reach your workspace. Check your connection and try again."}</p>
        <a href="${fr ? "/fr/app" : "/en/app"}">${fr ? "Réessayer" : "Try again"}</a></main></html>`,
          {
            status: 503,
            headers: {
              "Content-Type": "text/html;charset=UTF-8",
              "Cache-Control": "no-store",
            },
          },
        ),
    ),
  );
});
