(() => {
  const ERA = window.ERA;
  const API = `${location.origin}/api/v9`;
  const KNOWN_FIELDS = ["username", "global_name", "email", "password", "date_of_birth", "consent", "message", "code", "request"];
  const KEPT = ["username", "global_name", "email", "password", "date_of_birth", "invite", "fingerprint"];

  const SOLVE_LIMIT = 90_000;
  const TOKEN_AGE = 120_000;

  const loadScript = (src) =>
    new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = src;
      script.onload = resolve;
      script.onerror = () => {
        script.remove();
        reject(new Error("The sign-up check couldn't load"));
      };
      document.head.append(script);
    });

  const solveCap = async (endpoint) => {
    if (!window.Cap) {
      window.CAP_CUSTOM_WASM_URL = "/api/v9/auth/cap/cap_wasm_bg.wasm";
      window.CAP_CUSTOM_HASHWX_URL = "/api/v9/auth/cap/hashwx.wasm";
      window.CAP_PAKO_URL = "/api/v9/auth/cap/pako.js";
      window.CAP_DISABLE_WIDGET_REF = true;
      await loadScript("/api/v9/auth/cap/widget.js");
    }
    const { widget } = new window.Cap({ apiEndpoint: endpoint });
    return new Promise((resolve, reject) => {
      widget.addEventListener("solve", (event) => resolve(event.detail.token), { once: true });
      widget.addEventListener("error", () => reject(new Error("The sign-up check failed")), { once: true });
      const refused = () => reject(new Error("The sign-up check was refused"));
      Promise.resolve(widget.solve()).then((result) => (result?.token ? resolve(result.token) : refused()), refused);
      setTimeout(refused, SOLVE_LIMIT);
    });
  };

  const TURNSTILE_SRC = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
  const POPUP_STYLE = `
.era-human { position: fixed; inset: 0; z-index: 100000; display: flex; align-items: center; justify-content: center; background: rgba(0, 0, 0, 0.8); font-family: Whitney, "Helvetica Neue", Helvetica, Arial, sans-serif; }
.era-human > div { position: relative; box-sizing: border-box; width: 400px; max-width: calc(100vw - 24px); padding: 32px 24px 28px; border-radius: 6px; background: #36393f; color: #dcddde; text-align: center; box-shadow: 0 8px 32px rgba(0, 0, 0, 0.5); }
.era-human h2 { margin: 0 0 8px; color: #fff; font-size: 24px; font-weight: 700; line-height: 30px; }
.era-human p { margin: 0 0 20px; font-size: 15px; line-height: 20px; }
.era-human section { display: flex; justify-content: center; min-height: 65px; }
.era-human button { position: absolute; top: 10px; right: 10px; width: 32px; height: 32px; padding: 0; border: 0; background: none; color: #b9bbbe; font-size: 24px; line-height: 32px; cursor: pointer; }
.era-human button:hover { color: #fff; }`;

  const askIfHuman = async (sitekey) => {
    if (!window.turnstile) await loadScript(TURNSTILE_SRC);
    const previous = document.activeElement;
    const popup = document.createElement("div");
    popup.className = "era-human";
    popup.innerHTML = `<style>${POPUP_STYLE}</style><div role="dialog" aria-modal="true" aria-labelledby="era-human-title"><button type="button" aria-label="Close">&times;</button><h2 id="era-human-title">Are you human?</h2><p role="status">Please confirm you're not a robot.</p><section></section></div>`;
    const status = popup.querySelector("p");
    document.body.append(popup);
    popup.querySelector("button").focus();
    let widget;
    let onKey;
    try {
      return await new Promise((resolve) => {
        onKey = (event) => {
          if (event.key !== "Escape") return;
          event.stopPropagation();
          resolve(null);
        };
        document.addEventListener("keydown", onKey, true);
        popup.querySelector("button").addEventListener("click", () => resolve(null));
        widget = window.turnstile.render(popup.querySelector("section"), {
          sitekey,
          theme: "dark",
          callback: resolve,
          "error-callback": (code) => {
            status.textContent = `The check didn't load. Refresh the page and try again. (${code})`;
          },
        });
      });
    } finally {
      document.removeEventListener("keydown", onKey, true);
      if (widget) window.turnstile.remove(widget);
      popup.remove();
      previous?.focus?.();
    }
  };

  const signupToken = async () => {
    const captcha = await fetch(`${API}/auth/captcha`).then((response) => response.json());
    if (!captcha.register) return undefined;
    if (captcha.service === "turnstile" && captcha.sitekey) return { sitekey: captcha.sitekey };
    if (captcha.service !== "cap" || !captcha.endpoint) throw new Error("This sign-up check needs the current page");
    return solveCap(captcha.endpoints?.register ?? captcha.endpoint);
  };

  let prepared = null;
  const prepare = () => {
    if (!prepared || Date.now() - prepared.at > TOKEN_AGE) {
      prepared = { at: Date.now(), token: signupToken() };
      prepared.token.catch(() => {});
    }
    return prepared.token;
  };
  document.addEventListener("input", () => /^\/register\/?$/.test(location.pathname) && !prepared && prepare(), true);

  ERA.signupBody = (body, token) => ({
    ...Object.fromEntries(KEPT.filter((key) => body[key]).map((key) => [key, body[key]])),
    consent: body.consent ?? true,
    ...(token && { captcha_key: token }),
  });
  ERA.needsCurrentSignup = (reply) => Object.keys(reply?.errors ?? reply ?? {}).some((field) => !KNOWN_FIELDS.includes(field));

  const { open, send } = XMLHttpRequest.prototype;
  XMLHttpRequest.prototype.open = function (method, url) {
    this.eraSignup = String(method).toUpperCase() === "POST" && /^\/api(?:\/v\d+)?\/auth\/register$/.test(new URL(url, location.href).pathname);
    return open.apply(this, arguments);
  };
  XMLHttpRequest.prototype.send = function (body) {
    if (!this.eraSignup || typeof body !== "string") return send.call(this, body);
    this.addEventListener("load", () => {
      if (this.status !== 400) return;
      try {
        if (ERA.needsCurrentSignup(JSON.parse(this.responseText))) ERA.openCurrentClient("/register");
      } catch {}
    });
    const check = prepare();
    prepared = null;
    check
      .then(async (proof) => {
        const token = proof?.sitekey ? await askIfHuman(proof.sitekey) : proof;
        if (this.readyState !== 1) return;
        const signup = ERA.signupBody(JSON.parse(body), token);
        if (token === null) signup.consent = false;
        send.call(this, JSON.stringify(signup));
      })
      .catch(() => ERA.openCurrentClient("/register"));
  };
})();
