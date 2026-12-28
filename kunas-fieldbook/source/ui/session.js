// Normally the browser uses the existing Fieldbook cookie. If the cookie
// round trip failed, keep the verified login credential in this page only.
// Never send it to a tile provider, a shared link, a redirect or storage.
const fieldbookSession = (() => {
  let current = null;
  const pictures = new WeakMap();
  const missing = () =>
    Object.assign(Error("Sign in again to access your trails."), {
      sessionMissing: true,
      status: 401,
    });

  async function send(path, options = {}, session = current) {
    if (!session) return fetch(path, options);
    const url = new URL(path, location.origin);
    if (url.origin !== location.origin || !url.pathname.startsWith("/api/v1/"))
      throw missing();
    const headers = new Headers(options.headers);
    headers.set("X-Fieldbook-Session", session.token);
    const response = await fetch(url.href, {
      ...options,
      headers,
      cache: "no-store",
      mode: "same-origin",
      // WebKit otherwise sends Origin: null on same-origin writes with no-referrer.
      referrerPolicy: "same-origin",
      credentials: "same-origin",
      redirect: "error",
    });
    if (
      response.ok &&
      response.headers.get("X-Fieldbook-Account") !== session.owner
    )
      throw missing();
    if (
      session === current &&
      response.ok &&
      options.method === "POST" &&
      [
        "/api/v1/user/" + session.owner,
        "/api/v1/user/" + session.owner + "/email",
      ].includes(url.pathname)
    ) {
      const replacement = response.headers.get("X-Fieldbook-Session");
      if (replacement) current = { token: replacement, owner: session.owner };
    }
    return response;
  }

  async function verify(token, owner) {
    if (typeof token !== "string" || !token || !owner) throw missing();
    const candidate = { token, owner };
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 30000);
    try {
      const response = await send(
        "/api/v1/garage",
        { signal: controller.signal },
        candidate,
      );
      if (response.status >= 500) throw Error("Server unavailable");
      if (!response.ok) throw missing();
      const garage = await response.json();
      if (!garage?.actor || garage.accountId !== owner) throw missing();
      current = candidate;
      return garage;
    } finally {
      clearTimeout(timer);
    }
  }

  // <img> cannot send a session header. Resolve private photos to temporary
  // blobs, and ignore late responses after a trail change or dialog close.
  async function image(element, source) {
    const previous = pictures.get(element);
    if (source && previous?.source === source) return;
    previous?.cancel();
    pictures.delete(element);
    element.removeAttribute("src");
    if (!source) return;
    if (!current) {
      element.src = source;
      return;
    }
    const controller = new AbortController();
    const entry = { source, cancel: () => controller.abort() };
    pictures.set(element, entry);
    try {
      const response = await send(source, { signal: controller.signal });
      if (!response.ok) throw Error("Photo unavailable");
      const blob = await response.blob();
      if (entry !== pictures.get(element) || !current) return;
      const url = URL.createObjectURL(blob);
      const release = () => {
        URL.revokeObjectURL(url);
        element.removeEventListener("load", release);
        element.removeEventListener("error", release);
      };
      entry.cancel = release;
      element.addEventListener("load", release);
      element.addEventListener("error", release);
      element.loading = "eager";
      element.src = url;
    } catch {
      if (pictures.get(element) === entry) {
        pictures.delete(element);
        element.dispatchEvent(new Event("error"));
      }
    }
  }

  return {
    get active() {
      return !!current;
    },
    clear() {
      current = null;
    },
    verify,
    fetch: (path, options) => send(path, options),
    image,
    matches: (element, source) =>
      current
        ? pictures.get(element)?.source === source
        : element.getAttribute("src") === source,
  };
})();
