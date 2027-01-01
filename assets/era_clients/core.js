(() => {
  const ERA = window.ERA;
  if (Number(ERA.year) < 2018 && /^\/app\/?$/.test(location.pathname)) history.replaceState(null, "", "/channels/@me");
  const API = `${location.origin}/api/v9`;
  const NativeWebSocket = window.WebSocket;
  const channels = new Map();
  const VIEW_CHANNEL = 1024n;

  const apps = window.InstanceDesktop ? [] : (ERA.apps ?? []);
  const STORE_LINKS = {
    ios: /^https?:\/\/(?:itunes|apps)\.apple\.com\/.*id985746746/,
    android: /^https?:\/\/play\.google\.com\/store\/apps\/details\?id=com\.discord(?:&|$)/,
  };
  const storePlatform = (url) => Object.keys(STORE_LINKS).find((platform) => STORE_LINKS[platform].test(String(url ?? "")));
  const appLink = (platform) => `${location.origin}/api/download?platform=${platform}`;
  const appLinks = {
    win: 'a[href*="/download?platform=win"]',
    osx: 'a[href*="/download?platform=osx"]',
    linux: 'a[href*="/download?platform=linux"]',
    ios: 'a:is([href*="apple.com/"][href*="id985746746"],[href*="/download?platform=ios"])',
    android: 'a:is([href*="play.google.com/store/apps/details?id=com.discord"],[href*="/download?platform=android"])',
  };
  const hiddenApps = Object.keys(appLinks)
    .filter((platform) => !apps.includes(platform))
    .map((platform) => `li:has(${appLinks[platform]})`);
  if (!apps.includes("ios") && !apps.includes("android")) hiddenApps.push(`div:has(>ul>li ${appLinks.ios})`);
  hiddenApps.push(".download-apps li.disabled", `div:has(>ul>li ${appLinks.win})>ul~*`, ':has(>a[href$="/download#ptb-card"])');
  ERA.hidesApps = !apps.length;
  if (ERA.hidesApps) hiddenApps.push(".btn-download-apps", '[data-list-item-id="guildsnav___app-download-button"]', '[aria-label="Download Apps"]');
  const desktopGroup = `div:has(>ul>li ${appLinks.win})`;
  const wide = `${desktopGroup}{width:100%}${desktopGroup}>ul{justify-content:center}`;
  const layout = { 2017: ".download-apps{position:static!important}", 2022: wide, 2023: wide, 2024: wide }[ERA.year] ?? "";
  document.head.append(Object.assign(document.createElement("style"), { textContent: `${hiddenApps.join(",")}{display:none!important}${layout}` }));
  document.addEventListener(
    "click",
    (event) => {
      const link = event.target?.closest?.("a[href]");
      const platform = link && storePlatform(link.href);
      if (platform) link.href = appLink(platform);
    },
    true,
  );

  const openWindow = window.open.bind(window);
  window.open = (url, ...rest) => {
    const store = storePlatform(url);
    if (store) return openWindow(appLink(store), ...rest);
    const provider = /^[^?]*\/api\/connections\/([\w-]+)\/authorize\?token=/.exec(String(url ?? ""))?.[1];
    if (!provider) return openWindow(url, ...rest);
    const popup = openWindow("about:blank", ...rest);
    fetch(`${API}/connections/${provider}/authorize`, { headers: { authorization: ERA.token } })
      .then((response) => response.json())
      .then((reply) => {
        if (!reply.url) throw new Error(reply.message);
        popup.location = reply.url;
      })
      .catch((error) => {
        popup?.close();
        window.alert(error.message || "This account can't be connected right now.");
      });
    return popup;
  };

  const SHARED_KEYS = new Set(["token"]);
  const nativeStorage = window.localStorage;
  const storagePrefix = `era-${ERA.year}:`;
  const storageKey = (key) => (SHARED_KEYS.has(String(key)) ? String(key) : `${storagePrefix}${key}`);
  const storageKeys = () =>
    Object.keys(nativeStorage)
      .filter((key) => SHARED_KEYS.has(key) || key.startsWith(storagePrefix))
      .map((key) => (SHARED_KEYS.has(key) ? key : key.slice(storagePrefix.length)));
  const storageMethods = {
    getItem: (key) => nativeStorage.getItem(storageKey(key)),
    setItem: (key, value) => nativeStorage.setItem(storageKey(key), value),
    removeItem: (key) => nativeStorage.removeItem(storageKey(key)),
    clear: () => storageKeys().forEach((key) => nativeStorage.removeItem(storageKey(key))),
    key: (index) => storageKeys()[index] ?? null,
  };
  const storage = new Proxy(storageMethods, {
    get: (methods, key) => (key === "length" ? storageKeys().length : typeof key === "symbol" ? undefined : (methods[key] ?? methods.getItem(key) ?? undefined)),
    set: (methods, key, value) => (methods.setItem(key, value), true),
    deleteProperty: (methods, key) => (methods.removeItem(key), true),
    has: (methods, key) => key in methods || methods.getItem(key) !== null,
    ownKeys: storageKeys,
    getOwnPropertyDescriptor: (methods, key) =>
      methods.getItem(key) === null ? undefined : { configurable: true, enumerable: true, writable: true, value: methods.getItem(key) },
  });
  Object.defineProperty(window, "localStorage", { configurable: true, get: () => storage });
  for (const notice of ["hideNag", "hideDownloadMobileApps"]) storage.setItem(notice, "true");

  ERA.channels = channels;
  ERA.channelPosition = (channel) => ((channels.get(channel.parent_id)?.position ?? -1) + 1) * 1000 + (channel.position ?? 0);
  ERA.defaultChannel = (guildId) => {
    const hidden = (x) => (x.permission_overwrites ?? []).some((rule) => rule.id === guildId && BigInt(rule.deny ?? 0) & VIEW_CHANNEL);
    const text = [...channels.values()].filter((x) => x.guild_id === guildId && (x.type === 0 || x.type === 5)).sort((x, y) => ERA.channelPosition(x) - ERA.channelPosition(y));
    return (text.find((x) => !hidden(x)) ?? text[0])?.id;
  };
  ERA.entries = (value) => (Array.isArray(value) ? value : (value?.entries ?? []));

  const switchTo = (year) => {
    document.cookie = `client_era=${year === ERA.current ? "" : year}; path=/; max-age=${year === ERA.current ? 0 : 31536000}; samesite=lax`;
    location.assign("/channels/@me");
  };

  ERA.switchTo = switchTo;

  ERA.picker = (React, Radio) => {
    const h = React.createElement;
    return h(
      "div",
      { className: "control-groups", key: "client-year" },
      h(
        "div",
        { className: "control-group" },
        h("label", null, "Client year"),
        h(
          "ul",
          { className: "radio-group" },
          ERA.years.map((year) =>
            h(
              "li",
              { key: year },
              h(
                Radio,
                {
                  name: "client-year",
                  value: year,
                  checked: year === ERA.year,
                  onChange: (event) => event.currentTarget.checked && year !== ERA.year && switchTo(year),
                },
                year === ERA.current ? `${year} (current)` : year,
              ),
            ),
          ),
        ),
      ),
    );
  };

  ERA.formPicker = (jsx, FormItem, RadioGroup, className = "margin-top-40") =>
    jsx(
      FormItem,
      { title: "Client year", className },
      "client-year",
      jsx(RadioGroup, {
        options: ERA.years.map((year) => ({ name: year === ERA.current ? `${year} (current)` : year, value: year })),
        onChange: ({ value }) => value !== ERA.year && switchTo(value),
        value: ERA.year,
      }),
    );

  const LAST_MADE_UP_TAG = 5;
  ERA.hasTag = (discriminator) => discriminator > LAST_MADE_UP_TAG;
  ERA.tag = (discriminator) => (ERA.hasTag(discriminator) ? `#${discriminator}` : ERA.year < 2024 && discriminator ? "#0001" : "");

  ERA.user = (value) =>
    value && {
      id: value.id,
      ...(value.username === undefined ? {} : { username: value.username }),
      ...(value.avatar === undefined ? {} : { avatar: value.avatar }),
      ...(value.discriminator === undefined ? {} : { discriminator: value.discriminator === "0" ? String((BigInt(value.id) >> 22n) % 6n).padStart(4, "0") : value.discriminator }),
    };

  ERA.Gateway = class {
    constructor(url) {
      if (ERA.isVoiceSocket(url)) return new ERA.VoiceSocket();
      const target = new URL(url);
      target.searchParams.set("v", "9");
      target.searchParams.set("encoding", "json");
      this.socket = new NativeWebSocket(target);
      this.socket.onopen = () => this.onopen?.({ type: "open" });
      this.socket.onerror = () => {};
      this.socket.onclose = (event) => {
        clearInterval(this.heartbeat);
        this.onclose?.(event);
      };
      this.socket.onmessage = (event) => {
        const packet = JSON.parse(event.data);
        ERA.learnCosmetics(packet.d);
        this.receive(packet);
        if (packet.t === "READY") setTimeout(() => ERA.games.ready(this), 0);
      };
    }
    get readyState() {
      return this.socket.readyState;
    }
    close(...args) {
      this.socket.close(...args);
    }
    transmit(op, d) {
      if (op === 2 && window.InstanceDesktop) d = { ...d, properties: { ...d.properties, browser: "Discord Client" } };
      if (this.socket.readyState === NativeWebSocket.OPEN) this.socket.send(JSON.stringify({ op, d }));
    }
    updatePresence(presence, game) {
      this.repeatPresence = () => this.transmit(3, { ...presence, activities: ERA.games.playing(game) });
      this.repeatPresence();
    }
    deliver(op, d, t, s) {
      this.onmessage?.({ data: JSON.stringify({ op, d, t, s }) });
    }
    dispatch(events, s) {
      for (const [name, data] of events) {
        try {
          this.deliver(0, data, name, s);
        } catch (error) {
          console.error(`[era ${ERA.year}] the client failed on ${name}`, error);
        }
      }
    }
    identify(token, status) {
      ERA.token = token;
      ERA.signedIn?.(token);
      this.transmit(2, {
        token,
        capabilities: 0,
        properties: { os: navigator.platform, browser: `Discord Web ${ERA.year}`, device: "" },
        compress: false,
        large_threshold: 100,
        presence: { status, since: 0, activities: [], afk: false },
      });
    }
  };

  ERA.installGateway = (Gateway) => {
    Object.assign(Gateway, { CONNECTING: 0, OPEN: 1, CLOSING: 2, CLOSED: 3 });
    window.WebSocket = Gateway;
  };

  ERA.syncedSettings = ({ json_settings, partial }) => {
    const { type, proto } = json_settings ?? {};
    if (type !== "user_settings" || !proto) return null;
    const theme = proto.appearance?.theme;
    const status = proto.status?.status;
    const changed = { ...(theme || !partial ? { theme: theme === "THEME_LIGHT" ? "light" : "dark" } : {}), ...(status ? { status } : {}) };
    return Object.keys(changed).length ? changed : null;
  };

  ERA.formErrors = (body) => {
    if (!body || typeof body !== "object" || !body.errors) return body;
    return Object.fromEntries([
      ["message", body.message],
      ...Object.entries(body.errors).map(([field, value]) => [field === "login" ? "email" : field, (value._errors ?? []).map((x) => x.message)]),
    ]);
  };
  ERA.openCurrentClient = (path) => location.assign(`${path}${path.includes("?") ? "&" : "?"}client=current`);
  ERA.json = (convert) => (body) => convert(JSON.parse(body));
  ERA.list = (convert) => (value) => (Array.isArray(value) ? value.map((x) => convert(x)) : value);
  ERA.keepUploads = (value, images, optional = []) =>
    Object.fromEntries(
      Object.entries(value).filter(([key, x]) => !(images.includes(key) && typeof x === "string" && !x.startsWith("data:")) && !(optional.includes(key) && (x === null || x === ""))),
    );

  ERA.installApi = (routes, { native = false, convert: always } = {}) => {
    const { open, send } = XMLHttpRequest.prototype;
    const nativeText = Object.getOwnPropertyDescriptor(XMLHttpRequest.prototype, "responseText").get;
    const ownApi = `${location.protocol}//${location.host}/api/`;

    const answer = function (reply, rest) {
      Object.defineProperty(this, "responseText", { configurable: true, get: () => (this.readyState === 4 ? JSON.stringify(reply) : "") });
      return open.call(this, "GET", `${location.origin}/era/none`, ...rest);
    };

    XMLHttpRequest.prototype.open = function (method, url, ...rest) {
      const target = new URL(url, location.href);
      const status = target.pathname.match(/\/api\/v2(\/(?:scheduled-maintenances|incidents)\/.+)$/)?.[1];
      if (status) return open.call(this, method, `${API}${status}`, ...rest);
      if (target.origin !== location.origin) return open.call(this, method, `${location.origin}/era/none`, ...rest);
      if (target.pathname.startsWith("/bad-domains/")) return answer.call(this, [], rest);
      if (!target.href.startsWith(ownApi) || (!native && target.pathname.startsWith("/api/v9/"))) return open.call(this, method, url, ...rest);
      const path = target.pathname.replace(/^\/api(?:\/v\d+)?(?=\/)/, "");
      let match = null;
      const route = { ...(always && { receive: always }), ...routes.find(([pattern]) => (match = path.match(pattern)))?.[1] };
      if (route.skip) return open.call(this, "GET", `${location.origin}/era/none`, ...rest);
      if ("reply" in route) return answer.call(this, route.reply, rest);
      if (native && !Object.keys(route).length) return open.call(this, method, `${API}${path}${target.search}`, ...rest);
      const verb = route.method?.(method.toUpperCase()) ?? method;
      this.eraRoute = { route, match, method: verb };
      let cache;
      Object.defineProperty(this, "responseText", {
        configurable: true,
        get() {
          const raw = nativeText.call(this);
          if (this.readyState !== 4 || !raw) return raw;
          if (cache?.raw === raw) return cache.text;
          let text = raw;
          try {
            const body = JSON.parse(raw);
            ERA.learnCosmetics(body);
            const convert = this.status < 400 ? (route.receive ?? ((value) => value)) : (route.failed ?? (native ? (value) => value : ERA.formErrors));
            text = JSON.stringify(convert(body, match) ?? null);
          } catch (error) {
            console.error(`[era ${ERA.year}] couldn't translate ${path}`, error);
          }
          cache = { raw, text };
          return text;
        },
      });
      return open.call(this, verb, `${API}${route.path?.(match, verb) ?? path}${route.query?.(target.searchParams, match, verb) ?? target.search}`, ...rest);
    };

    XMLHttpRequest.prototype.send = function (body) {
      const call = this.eraRoute;
      if (body instanceof FormData) {
        body.delete("hasSpoiler");
        call?.route.form?.(body, call.match);
      }
      if (!call?.route.send || typeof body !== "string") return send.call(this, call?.method === "GET" ? undefined : body);
      const next = call.route.send(body, call.match, call.method);
      return send.call(this, next === undefined ? undefined : JSON.stringify(next));
    };
  };

  for (const name of ["pushState", "replaceState"]) {
    const original = history[name];
    history[name] = function (data, title, url) {
      const path = url && new URL(url, location.href).pathname;
      if (path && /^\/invite(?:\/|$)/.test(path)) return location.assign(path);
      return original.apply(this, arguments);
    };
  }
})();
