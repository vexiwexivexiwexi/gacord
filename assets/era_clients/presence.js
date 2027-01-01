(() => {
  const ERA = window.ERA;
  const API = `${location.origin}/api/v9`;
  const ADDRESS = "ws://127.0.0.1:1337";
  const STORAGE_KEY = "FosscordRichPresence";
  const RETRY_MS = 20000;
  const STARTUP_MS = 2000;
  const NativeWebSocket = window.WebSocket;
  const storage = window.localStorage;
  const showsNameOnly = Number(ERA.year) < 2018;

  const shown = new Map();
  const turns = new Map();
  const lookups = new Map();
  let socket = null;
  let retry;
  let status = "off";

  const desktop = window.InstanceDesktop;
  const isEnabled = () => (storage.getItem(STORAGE_KEY) ?? (desktop ? "on" : "off")) === "on";
  const activities = () => [...shown.values()].map((x) => x.activity);

  const ask = (path, body) =>
    fetch(API + path, {
      headers: { authorization: ERA.token, ...(body ? { "content-type": "application/json" } : {}) },
      ...(body ? { method: "POST", body: JSON.stringify(body) } : {}),
    }).then((response) => (response.ok ? response.json() : null));
  const lookup = (path) => {
    if (!lookups.has(path)) {
      const found = ask(path).catch(() => null);
      lookups.set(path, found);
      found.then((value) => value ?? lookups.delete(path));
    }
    return lookups.get(path);
  };

  const image = async (id, key) => {
    if (!key || /^\d+$|^[a-z]+:(?!\/\/)/.test(key)) return key;
    if (/^https?:\/\//.test(key)) {
      const found = await ask(`/applications/${id}/external-assets`, { urls: [key] }).catch(() => null);
      return found?.[0]?.external_asset_path && `mp:${found[0].external_asset_path}`;
    }
    return (await lookup(`/oauth2/applications/${id}/assets`))?.find((x) => x.name === key.toLowerCase())?.id;
  };
  const complete = async (activity) => {
    const id = activity.application_id;
    if (!id) return activity.name ? activity : null;
    const [name, large_image, small_image] = await Promise.all([
      activity.name || lookup(`/oauth2/applications/${id}/rpc`).then((x) => x?.name),
      image(id, activity.assets?.large_image),
      image(id, activity.assets?.small_image),
    ]);
    return name ? { ...activity, name, ...(activity.assets ? { assets: { ...activity.assets, large_image, small_image } } : {}) } : null;
  };

  const show = (socketId) => {
    const entry = shown.get(socketId);
    if (!ERA.dispatcher || !ERA.gateway) return;
    if (!showsNameOnly) {
      ERA.dispatcher.dispatch({ type: "LOCAL_ACTIVITY_UPDATE", socketId, pid: entry?.pid, activity: entry?.activity ?? null });
      return;
    }
    const games = [...shown].map(([id, { pid, activity }]) => ({
      id: activity.application_id ?? id,
      pid: pid ?? 0,
      name: activity.name,
      gameName: activity.name,
      exeName: activity.name,
      exePath: activity.name,
      cmdLine: "",
      elevated: false,
      lastFocused: Math.floor(Date.now() / 1000),
    }));
    ERA.dispatcher.dispatch({ type: "RUNNING_GAMES_CHANGE", games });
    ERA.gateway.repeatPresence?.();
  };
  const remove = (socketId) => shown.delete(socketId) && show(socketId);

  const receive = async (raw) => {
    const message = JSON.parse(raw);
    const socketId = String(message.socketId ?? "0");
    const turn = (turns.get(socketId) ?? 0) + 1;
    turns.set(socketId, turn);
    if (!message.activity) return remove(socketId);
    if (shown.get(socketId)?.raw === raw) return;
    const activity = await complete(message.activity);
    if (!activity || turns.get(socketId) !== turn || status !== "connected") return;
    shown.set(socketId, { raw, pid: message.pid, activity });
    show(socketId);
  };

  const setStatus = (value) => {
    status = value;
    ERA.games.onstatus?.(value);
  };
  const clear = () => {
    turns.clear();
    [...shown.keys()].forEach(remove);
  };
  const connect = () => {
    clearTimeout(retry);
    if (!isEnabled() || socket || !ERA.gateway) return;
    setStatus("searching");
    const current = desktop ? desktop.games() : new NativeWebSocket(ADDRESS);
    socket = current;
    current.onopen = () => setStatus("connected");
    current.onmessage = ({ data }) => receive(String(data)).catch(() => {});
    current.onclose = () => {
      if (socket !== current) return;
      socket = null;
      clear();
      setStatus(isEnabled() ? "searching" : "off");
      if (isEnabled()) retry = setTimeout(connect, RETRY_MS);
    };
  };

  ERA.games = {
    isEnabled,
    builtIn: !!desktop,
    status: () => status,
    setEnabled(enabled) {
      storage.setItem(STORAGE_KEY, enabled ? "on" : "off");
      if (enabled) return connect();
      clearTimeout(retry);
      const current = socket;
      socket = null;
      current?.close();
      clear();
      setStatus("off");
    },
    ready(gateway) {
      ERA.gateway = gateway;
      setTimeout(() => {
        if (ERA.gateway !== gateway) return;
        [...shown.keys()].forEach(show);
        connect();
      }, STARTUP_MS);
    },
    playing: (game) => (!game ? [] : shown.size ? activities() : [{ name: game.name ?? String(game), type: 0 }]),
  };
})();
