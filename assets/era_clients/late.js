window.ERA.configureLateClient = (api) => {
  const ERA = window.ERA;
  const { host, protocol, origin, hostname } = location;
  const socket = protocol === "https:" ? "wss" : "ws";

  Object.assign(window.GLOBAL_ENV, {
    API_ENDPOINT: `//${host}/api`,
    API_PROTOCOL: protocol,
    API_VERSION: api,
    GATEWAY_ENDPOINT: `${socket}://${host}`,
    WEBAPP_ENDPOINT: `//${host}`,
    CDN_HOST: ERA.cdnHost,
    ASSET_ENDPOINT: `//${host}`,
    PUBLIC_PATH: `/era/${ERA.year}/`,
    IMAGE_PROXY_ENDPOINTS: `//${host}`,
    DEVELOPERS_ENDPOINT: `//${host}`,
    MEDIA_PROXY_ENDPOINT: `//${ERA.cdnHost}`,
    WIDGET_ENDPOINT: `//${host}/widget`,
    INVITE_HOST: `${host}/invite`,
    GUILD_TEMPLATE_HOST: `${host}/template`,
    GIFT_CODE_HOST: `${host}/gifts`,
    PRIMARY_DOMAIN: host,
    MARKETING_ENDPOINT: `//${host}`,
    NETWORKING_ENDPOINT: `//${host}/era/none`,
    RTC_LATENCY_ENDPOINT: `//${host}/era/none`,
    REMOTE_AUTH_ENDPOINT: `${socket}://${host}/remote-auth`,
    ACTIVITY_APPLICATION_HOST: host,
    MIGRATION_SOURCE_ORIGIN: origin,
    MIGRATION_DESTINATION_ORIGIN: origin,
    WEBAUTHN_ORIGIN: hostname,
    HTML_TIMESTAMP: Date.now(),
    PROJECT_ENV: "production",
    RELEASE_CHANNEL: "stable",
    ALGOLIA_KEY: "",
    BRAINTREE_KEY: "",
    STRIPE_KEY: "",
    SENTRY_TAGS: { buildId: ERA.year, buildType: "normal" },
  });
};

window.ERA.lateConversations = ({ native }, named) => {
  const ERA = window.ERA;
  const { channels, conversations } = ERA;
  const { FORUMS } = conversations;
  conversations.supports({ replies: true, threads: native, errors: true });

  const channel = (value) => {
    const next = conversations.asChannel(value);
    return FORUMS.has(next?.type) ? { ...next, type: 0 } : next;
  };
  const remember = (value) => (channels.set(value.id, value), channel(value));
  const guild = (value) => {
    if (!value.channels) return value;
    const own = value.channels.map((x) => ({ ...x, guild_id: value.id }));
    own.forEach((x) => channels.set(x.id, x));
    const active = (value.threads ?? []).map((x) => ({ ...x, guild_id: value.id }));
    if (native) return { ...value, channels: own.map(channel) };
    const joined = conversations.active(active);
    joined.forEach((x) => channels.set(x.id, x));
    return { ...value, channels: [...own, ...joined].map(channel), threads: [] };
  };
  const message = (value) => named(conversations.note(value));
  let userId;

  const special = {
    READY: (data, gateway) => {
      userId = data.user.id;
      channels.clear();
      conversations.reset();
      const show = (value, known) => gateway.dispatch(native ? [["THREAD_CREATE", value]] : [[known ? "CHANNEL_UPDATE" : "CHANNEL_CREATE", channel(value)]]);
      const hide = (value) => native || gateway.dispatch([["CHANNEL_DELETE", channel(value)]]);
      conversations.start({ userId: () => userId, show, hide });
      (data.private_channels ?? []).forEach(remember);
      return [["READY", { ...data, guilds: data.guilds.map(guild) }]];
    },
    GUILD_CREATE: (data) => [["GUILD_CREATE", guild(data)]],
    CHANNEL_CREATE: (data) => [["CHANNEL_CREATE", remember(data)]],
    CHANNEL_UPDATE: (data) => {
      if (!native) setTimeout(() => conversations.parentChanged(data));
      return [["CHANNEL_UPDATE", remember(data)]];
    },
    CHANNEL_DELETE: (data) => {
      if (!native) conversations.parentRemoved(data);
      channels.delete(data.id);
      return [["CHANNEL_DELETE", channel(data)]];
    },
  };
  const threads = {
    THREAD_CREATE: (data) => (native ? conversations.posted(data) : conversations.created(data), []),
    THREAD_UPDATE: (data) => (native ? conversations.renamed(data) : conversations.updated(data), []),
    THREAD_DELETE: (data) => conversations.removed(data),
    THREAD_MEMBERS_UPDATE: (data) => (native || conversations.members(data), []),
  };
  const hidden = (data) => !native && data.channel_id && !channels.has(data.channel_id);

  return {
    routes: conversations.routes(message),
    events: (name, data, gateway) => {
      if (special[name]) return special[name](data, gateway);
      if (name.startsWith("THREAD_")) return [...(threads[name]?.(data) ?? []), ...(native ? [[name, data]] : [])];
      if (!name.startsWith("MESSAGE_")) return [[name, data]];
      const value = name === "MESSAGE_CREATE" || name === "MESSAGE_UPDATE" ? message(data) : data;
      const forum = conversations.forumOf(data.channel_id, data.message_id ?? data.id);
      return [
        ...(hidden(data) ? [] : [[name, value]]),
        ...(forum && channels.has(forum) ? [[name, { ...value, ...conversations.nonce(forum, data.author), channel_id: forum }]] : []),
      ];
    },
  };
};

window.ERA.installLateClient = ({ api = 9, receive = {}, routes = [], threads = null, oldSettings = false } = {}) => {
  const ERA = window.ERA;
  const VERSIONED_READ_STATES = 1 << 2;
  const VERSIONED_GUILD_SETTINGS = 1 << 3;

  ERA.configureLateClient(api);
  ERA.modernVoice = true;
  ERA.installSecureCalls();

  const nativeFetch = window.fetch;
  const DISCORD = /(?:^|\.)(?:discord(?:app)?\.(?:com|net|gg)|discordstatus\.com)$/;
  window.fetch = (request, options) => {
    const { hostname } = new URL(request.url ?? request, location.href);
    return hostname !== location.hostname && DISCORD.test(hostname) ? nativeFetch("/era/none") : nativeFetch(request, options);
  };

  const profile = (value) => ({
    ...value,
    connected_accounts: value.connected_accounts ?? [],
    mutual_guilds: value.mutual_guilds ?? [],
  });

  const calls = {
    VOICE_SERVER_UPDATE: ({ endpoint }) => ERA.calls.expect(endpoint),
    STREAM_SERVER_UPDATE: ({ endpoint }) => ERA.calls.expect(endpoint),
    STREAM_CREATE: (value) => ERA.calls.expectStream(value),
  };

  const tagged = (value) => {
    if (Array.isArray(value)) value.forEach(tagged);
    else if (value && typeof value === "object") {
      Object.values(value).forEach(tagged);
      if (value.id && value.avatar_decoration_data !== undefined) value.avatar_decoration = value.avatar_decoration_data?.asset ?? null;
      if (value.discriminator === "0" && value.id) value.discriminator = ERA.user(value).discriminator;
    }
    return value;
  };
  const hasTags = ERA.year < 2024;
  const named = hasTags ? tagged : (value) => value;

  const ready = (data, capabilities) => ({
    ...data,
    ...(oldSettings && data.user_settings ? { user_settings: { ...data.user_settings, theme: data.user_settings.theme === "light" ? "light" : "dark" } } : {}),
    read_state: capabilities & VERSIONED_READ_STATES ? data.read_state : ERA.entries(data.read_state),
    user_guild_settings: capabilities & VERSIONED_GUILD_SETTINGS ? data.user_guild_settings : ERA.entries(data.user_guild_settings),
    tutorial: data.tutorial ?? { indicators_suppressed: true, indicators_confirmed: [] },
    notes: data.notes ?? {},
  });

  const talk = threads && ERA.lateConversations(threads, named);

  ERA.installGateway(
    class extends ERA.Gateway {
      constructor(url) {
        if (ERA.calls.has(url)) return ERA.calls.open(url);
        super(url);
      }
      receive({ op, d, s, t }) {
        if (op !== 0) return this.deliver(op, d);
        calls[t]?.(d);
        const value = named(t === "READY" ? ready(d, this.capabilities) : d);
        const synced = oldSettings && t === "USER_SETTINGS_PROTO_UPDATE" && ERA.syncedSettings(d);
        if (synced) this.dispatch([["USER_SETTINGS_UPDATE", synced]]);
        const events = receive[t] ? receive[t](value, this) : talk ? talk.events(t, value, this) : [[t, value]];
        this.dispatch(events, s);
      }
      send(payload) {
        const message = JSON.parse(payload);
        if (message.op === 2) {
          this.capabilities = message.d.capabilities ?? 0;
          ERA.token = message.d.token;
          ERA.signedIn?.(ERA.token);
          message.d.compress = false;
        }
        if (message.op === 4) ERA.voiceChannel = message.d.channel_id;
        this.transmit(message.op, message.d);
      }
    },
  );

  const friendRequest = (body) => {
    const value = JSON.parse(body);
    return { ...value, discriminator: ERA.hasTag(value.discriminator) ? value.discriminator : null };
  };

  ERA.installApi([...routes, ...(talk?.routes ?? []), ...(hasTags ? [[/^\/users\/@me\/relationships$/, { send: friendRequest }]] : []), [/^\/users\/\d+\/profile$/, {
    query: (params) => {
      params.set("with_mutual_guilds", "true");
      return `?${params}`;
    },
    receive: (value) => named(profile(value)),
  }], [/^\/(?:track|science|metrics(?:\/v2)?|channels\/\d+\/messages\/ack)$/, { skip: true }]], { native: true, convert: hasTags && tagged });
};

(() => {
  const ERA = window.ERA;
  const HIDDEN = /^(?:Billing|Subscriptions|.+ Nitro|Nitro Server Boost|Library Inventory|merchandise|Townhall|changelog)$/;
  const STRUCTURE = new Set(["HEADER", "DIVIDER", "CUSTOM"]);

  ERA.settingsSections = (sections) => {
    if (!Array.isArray(sections) || !sections.some((x) => x.section === "Connections")) return sections;
    const kept = sections.filter((x) => !HIDDEN.test(x.section));
    kept.splice(kept.findIndex((x) => x.section === "Connections") + 1, 0, ...ERA.tabs());
    return kept.filter((x, index) => {
      const next = kept[index + 1];
      if (x.section === "HEADER") return next && !STRUCTURE.has(next.section);
      return x.section !== "DIVIDER" || (next && next.section !== "DIVIDER" && !(next.section === "HEADER" && (!kept[index + 2] || STRUCTURE.has(kept[index + 2].section))));
    });
  };

  const slides = '.is-mobile [class*="fullscreenOnMobile"]:has(>[class*="container"]>div>[style*="backface-visibility"])';
  const slideBody = `${slides}>[class*="container"]`;
  const PHONE_SLIDES = `${slides}{height:min(604px,100vh)}${slideBody}{flex:1 1 auto;width:100%;overflow:hidden auto}${slideBody}>div{flex:1 1 auto}${slideBody}>div>div{min-height:100%;display:flex!important}@media(max-width:485px){${slides}{height:100%}}`;

  document.head.append(
    Object.assign(document.createElement("style"), {
      textContent: `[aria-label="Send a gift"],[data-list-item-id$="___shop"],[data-list-item-id$="___nitro"],img[src*="/undefined.png"]{display:none!important}${PHONE_SLIDES}`,
    }),
  );
})();
