(() => {
  const ERA = window.ERA;
  const { channels, conversations, entries, formErrors, json, keepUploads, list, openCurrentClient, user } = ERA;
  const HEARTBEAT_MS = 45000;
  const ALL_PERMISSIONS = 0x7fffffff;
  const ADMINISTRATOR = 1n << 3n;
  const MANAGE_ROLES = 1n << 28n;
  const LEGACY_MANAGE_ROLES = 8;
  const LEGACY_BITS = 0x03f3fc3fn;
  const CATEGORY = 4;
  const TEXT_TYPES = new Set([0, 5, ...ERA.conversations.THREADS, ...ERA.conversations.FORUMS]);
  const VOICE_TYPES = new Set([2, 13]);
  const REPLIES = new Set([0, 19, 20, 23]);
  const NOTICES = {
    1: "added someone to the group.",
    2: "left the group.",
    3: "started a call.",
    4: "changed the channel name.",
    5: "changed the channel icon.",
    6: "pinned a message to this channel.",
    7: "joined the server.",
    8: "boosted the server!",
  };

  ERA.video = true;
  const state = { token: null, status: "online", voiceChannel: null, userId: null, sequence: 0, sessionId: null };
  const roles = new Map();
  const overwrites = new Map();

  const toLegacyBits = (value) => {
    const bits = BigInt(value ?? 0);
    if (bits & ADMINISTRATOR) return ALL_PERMISSIONS;
    return Number(bits & LEGACY_BITS & ~ADMINISTRATOR) | (bits & MANAGE_ROLES ? LEGACY_MANAGE_ROLES : 0);
  };
  const fromLegacyBits = (value, original) => {
    const before = BigInt(original ?? 0);
    if (before & ADMINISTRATOR && Number(value) === ALL_PERMISSIONS) return String(before);
    const wanted = BigInt(Number(value) >>> 0);
    const known = LEGACY_BITS & ~ADMINISTRATOR;
    return String((before & ~(known | MANAGE_ROLES | ADMINISTRATOR)) | (wanted & known) | (wanted & BigInt(LEGACY_MANAGE_ROLES) ? MANAGE_ROLES : 0n));
  };

  const self = (value) => ({ ...user(value), email: value.email || value.username, verified: value.verified ?? true, ...(value.token ? { token: value.token } : {}) });
  const role = (value) => {
    roles.set(value.id, value.permissions);
    return { ...value, permissions: toLegacyBits(value.permissions) };
  };
  const overwrite = (channelId) => (value) => {
    overwrites.set(`${channelId}:${value.id}`, value);
    return { id: value.id, type: Number(value.type) === 0 ? "role" : "member", allow: toLegacyBits(value.allow), deny: toLegacyBits(value.deny) };
  };
  const isVisible = (channel) => channel.type === 1 || TEXT_TYPES.has(channel.type) || VOICE_TYPES.has(channel.type);
  const channel = (original) => {
    const value = conversations.asChannel(original);
    if (typeof value.type !== "number") return value;
    const base = { ...value, type: VOICE_TYPES.has(value.type) ? "voice" : "text", permission_overwrites: (value.permission_overwrites ?? []).map(overwrite(value.id)) };
    if (value.type === 1) return { ...base, is_private: true, guild_id: null, recipient: user(value.recipients?.[0] ?? value.recipient) };
    return { ...base, is_private: false, position: ERA.channelPosition(value) + (conversations.THREADS.has(original.type) ? 0.5 : 0) };
  };
  const channelList = (list) => {
    list.forEach((x) => channels.set(x.id, x));
    return list.filter(isVisible).map(channel);
  };
  const message = (original) => {
    const value = conversations.note(original);
    const next = { ...value };
    if (value.author) next.author = user(value.author);
    if (value.mentions) next.mentions = value.mentions.map(user);
    if (value.type && !REPLIES.has(value.type)) next.content = value.content || NOTICES[value.type] || "sent something this client can't show.";
    const stickers = (value.sticker_items ?? []).map((x) => `[sticker: ${x.name}]`).join(" ");
    if (stickers) next.content = [value.content, stickers].filter(Boolean).join("\n");
    if (typeof next.content === "string") next.content = next.content.replace(/<@!(?=\d+>)/g, "<@");
    return next;
  };
  const member = (value) => ({ ...value, user: user(value.user), roles: value.roles ?? [] });
  const status = (value) => (value === "dnd" ? "online" : value === "invisible" ? "offline" : value);
  const presence = (value) => {
    const game = value.activities?.find((x) => x.type !== 4);
    return { ...value, user: value.user?.username ? user(value.user) : value.user, status: status(value.status), game: game ? { name: game.name } : null, roles: value.roles ?? [] };
  };
  const guild = (value, extraMembers = []) => {
    if (value.unavailable) return value;
    const members = new Map([...(value.members ?? []), ...extraMembers].filter((x) => x?.user).map((x) => [x.user.id, member(x)]));
    return {
      ...value,
      roles: (value.roles ?? []).map(role),
      emojis: value.emojis ?? [],
      ...(value.channels ? { channels: channelList(value.channels.map((x) => ({ ...x, guild_id: value.id }))).concat(channelList(conversations.active(value.threads).map((x) => ({ ...x, guild_id: value.id })))) } : {}),
      members: [...members.values()],
      presences: (value.presences ?? []).map(presence),
      voice_states: value.voice_states ?? [],
    };
  };
  const settings = (value) => ({
    ...value,
    ...(value.theme ? { theme: value.theme === "light" ? "light" : "dark" } : {}),
    muted_channels: value.muted_channels ?? [],
  });
  const invite = (value) => ({ ...value, channel: value.channel && channel(value.channel), ...(value.inviter ? { inviter: user(value.inviter) } : {}) });

  const ready = (data) => {
    state.sessionId = data.session_id;
    state.userId = data.user.id;
    state.status = data.user_settings?.status ?? "online";
    return {
      ...data,
      heartbeat_interval: HEARTBEAT_MS,
      user: self(data.user),
      user_settings: settings(data.user_settings ?? {}),
      private_channels: data.private_channels.filter((x) => x.type === 1 && x.recipients?.length).map((x) => (channels.set(x.id, x), channel(x))),
      guilds: data.guilds.map((x, index) => guild({ ...(x.properties ?? {}), ...x }, data.merged_members?.[index])),
      read_state: entries(data.read_state).filter((x) => channels.has(x.id)),
      user_guild_settings: entries(data.user_guild_settings).map((x) => ({ ...x, channel_overrides: x.channel_overrides ?? [] })),
    };
  };

  const knownChannel = (data) => channels.has(data.channel_id) && isVisible(channels.get(data.channel_id));
  const inChannel =
    (name, convert = (data) => data) =>
    (data) => {
      const forum = conversations.forumOf(data.channel_id, data.id);
      return [
        ...(knownChannel(data) ? [[name, convert(data)]] : []),
        ...(forum && channels.has(forum) ? [[name, { ...convert(data), ...conversations.nonce(forum, data.author), channel_id: forum }]] : []),
      ];
    };
  const dispatches = {
    READY: (data) => [["READY", ready(data)]],
    RESUMED: (data) => [["RESUMED", { ...data, heartbeat_interval: HEARTBEAT_MS }]],
    GUILD_CREATE: (data) => [["GUILD_CREATE", guild({ ...(data.properties ?? {}), ...data })]],
    GUILD_UPDATE: (data) => [["GUILD_UPDATE", { ...data, roles: data.roles?.map(role) ?? [], emojis: data.emojis ?? [] }]],
    GUILD_DELETE: (data) => [["GUILD_DELETE", data]],
    GUILD_ROLE_CREATE: (data) => [["GUILD_ROLE_CREATE", { ...data, role: role(data.role) }]],
    GUILD_ROLE_UPDATE: (data) => [["GUILD_ROLE_UPDATE", { ...data, role: role(data.role) }]],
    GUILD_ROLE_DELETE: (data) => [["GUILD_ROLE_DELETE", data]],
    GUILD_EMOJIS_UPDATE: (data) => [["GUILD_EMOJIS_UPDATE", data]],
    GUILD_INTEGRATIONS_UPDATE: (data) => [["GUILD_INTEGRATIONS_UPDATE", data]],
    GUILD_MEMBER_ADD: (data) => [["GUILD_MEMBER_ADD", member(data)]],
    GUILD_MEMBER_UPDATE: (data) => [["GUILD_MEMBER_UPDATE", member(data)]],
    GUILD_MEMBER_REMOVE: (data) => [["GUILD_MEMBER_REMOVE", member(data)]],
    GUILD_BAN_ADD: (data) => [["GUILD_BAN_ADD", member(data)]],
    GUILD_BAN_REMOVE: (data) => [["GUILD_BAN_REMOVE", member(data)]],
    GUILD_MEMBERS_CHUNK: (data) => [
      ["GUILD_MEMBERS_CHUNK", { ...data, members: data.members.map(member) }],
      ...(data.presences ?? []).map((x) => ["PRESENCE_UPDATE", presence({ ...x, guild_id: data.guild_id })]),
    ],
    PRESENCE_UPDATE: (data) => (data.guild_id ? [["PRESENCE_UPDATE", presence(data)]] : []),
    CHANNEL_CREATE: (data) => (channels.set(data.id, data), data.type === CATEGORY || !isVisible(data) ? [] : [["CHANNEL_CREATE", channel(data)]]),
    CHANNEL_UPDATE: (data) => {
      channels.set(data.id, data);
      if (data.type === CATEGORY) return [...channels.values()].filter((x) => x.parent_id === data.id && isVisible(x)).map((x) => ["CHANNEL_UPDATE", channel(x)]);
      setTimeout(() => conversations.parentChanged(data));
      return isVisible(data) ? [["CHANNEL_UPDATE", channel(data)]] : [];
    },
    THREAD_CREATE: (data) => (conversations.created(data), []),
    THREAD_UPDATE: (data) => (conversations.updated(data), []),
    THREAD_DELETE: (data) => conversations.removed(data),
    THREAD_MEMBERS_UPDATE: (data) => (conversations.members(data), []),
    CHANNEL_DELETE: (data) => (conversations.parentRemoved(data), channels.delete(data.id), isVisible(data) ? [["CHANNEL_DELETE", channel(data)]] : []),
    MESSAGE_CREATE: inChannel("MESSAGE_CREATE", message),
    MESSAGE_UPDATE: inChannel("MESSAGE_UPDATE", message),
    MESSAGE_DELETE: inChannel("MESSAGE_DELETE"),
    MESSAGE_DELETE_BULK: (data) => (knownChannel(data) ? data.ids.map((id) => ["MESSAGE_DELETE", { ...data, id }]) : []),
    MESSAGE_ACK: (data) => (knownChannel(data) ? [["MESSAGE_ACK", data]] : []),
    TYPING_START: (data) => (knownChannel(data) ? [["TYPING_START", data]] : []),
    USER_UPDATE: (data) => [["USER_UPDATE", self(data)]],
    USER_SETTINGS_UPDATE: (data) => ((state.status = data.status ?? state.status), [["USER_SETTINGS_UPDATE", settings(data)]]),
    USER_SETTINGS_PROTO_UPDATE: (data) => {
      const changed = ERA.syncedSettings(data);
      if (!changed) return [];
      state.status = changed.status ?? state.status;
      return [["USER_SETTINGS_UPDATE", changed]];
    },
    USER_GUILD_SETTINGS_UPDATE: (data) => [["USER_GUILD_SETTINGS_UPDATE", { ...data, channel_overrides: data.channel_overrides ?? [] }]],
    USER_CONNECTIONS_UPDATE: (data) => [["USER_CONNECTIONS_UPDATE", data]],
    VOICE_STATE_UPDATE: (data) => {
      if (!data.guild_id) return [];
      if (data.user_id === state.userId && data.session_id === state.sessionId) {
        state.voiceChannel = data.channel_id;
        ERA.voiceChannel = data.channel_id;
        ERA.voiceGuild = data.guild_id;
      }
      setTimeout(() => ERA.casts.update([data]));
      return [["VOICE_STATE_UPDATE", data]];
    },
    STREAM_CREATE: (data) => (ERA.casts.created(data), []),
    STREAM_SERVER_UPDATE: (data) => (ERA.casts.server(data), []),
    STREAM_DELETE: (data) => (ERA.casts.ended(data), []),
    VOICE_SERVER_UPDATE: (data) => (data.guild_id ? [["VOICE_SERVER_UPDATE", { ...data, endpoint: ERA.voiceEndpoint(data.endpoint) }]] : []),
  };

  class LegacyGateway extends ERA.Gateway {
    receive({ op, d, s, t }) {
      if (typeof s === "number") state.sequence = s;
      if (op === 10) {
        clearInterval(this.heartbeat);
        this.heartbeat = setInterval(() => this.transmit(1, state.sequence || null), d.heartbeat_interval);
      } else if (op === 9) {
        channels.clear();
        this.identify(state.token, state.status);
      } else if (op === 7) this.socket.close(4000);
      else if (op === 0 && dispatches[t]) {
        this.dispatch(dispatches[t](d), s);
        if (t === "READY") {
          conversations.reset();
          conversations.start({
            userId: () => state.userId,
            show: (value, known) => this.dispatch([[known ? "CHANNEL_UPDATE" : "CHANNEL_CREATE", channel(value)]]),
            hide: (value) => this.dispatch([["CHANNEL_DELETE", channel(value)]]),
          });
        }
        if (t === "READY") {
          Object.assign(ERA.casts, { userId: state.userId, sessionId: state.sessionId, transmit: (code, value) => this.transmit(code, value) });
          ERA.casts.reset();
        }
        const loaded = t === "READY" ? d.guilds : t === "GUILD_CREATE" ? [d] : [];
        for (const { id, unavailable } of loaded) if (!unavailable) this.transmit(8, { guild_id: id, query: "", limit: 100, presences: true });
        const voiceStates = loaded.flatMap((x) => (x.voice_states ?? []).map((value) => ({ ...value, guild_id: x.id })));
        if (voiceStates.length) ERA.casts.update(voiceStates);
      }
    }
    send(payload) {
      const { op, d } = JSON.parse(payload);
      if (op === 2) {
        state.token = d.token;
        this.identify(state.token, state.status);
      } else if (op === 6) this.transmit(6, { token: state.token, session_id: d.session_id, seq: d.seq });
      else if (op === 3) this.updatePresence({ status: d.idle_since && state.status === "online" ? "idle" : state.status, since: d.idle_since ?? 0, afk: !!d.idle_since }, d.game);
      else if (op === 8) this.transmit(8, { ...d, limit: d.limit || 100, presences: true });
      else if (op === 4 && d.channel_id && ERA.voiceProblem) alert(ERA.voiceProblem);
      else if (op === 4 && (d.channel_id || state.voiceChannel)) {
        state.voiceChannel = d.channel_id;
        this.transmit(4, ERA.voiceUpdate(d));
      }
    }
  }
  ERA.installGateway(LegacyGateway);

  const routes = [
    [
      /^\/auth\/login$/,
      {
        send: json(({ email, password }) => ({ login: email, password })),
        receive: (value) => {
          if (!value.token) openCurrentClient("/login");
          return value;
        },
        failed: (value) => {
          if (value?.captcha_key) openCurrentClient("/login");
          return formErrors(value);
        },
      },
    ],
    [/^\/track$/, { skip: true }],
    [/^\/tutorial/, { receive: (value) => ({ indicators_suppressed: true, indicators_confirmed: [], ...value }), failed: () => ({}) }],
    [/^\/invite(\/.+)$/, { path: (m) => `/invites${m[1]}`, receive: invite }],
    [/^\/channels\/\d+\/invites$/, { receive: (value) => (Array.isArray(value) ? value.map(invite) : invite(value)) }],
    [/^\/guilds\/\d+\/invites$/, { receive: list(invite) }],
    ...conversations.routes(message),
    [
      /^\/users\/\d+\/channels$/,
      { path: () => "/users/@me/channels", send: json(({ recipient_id }) => ({ recipients: [recipient_id] })), receive: (value) => (channels.set(value.id, value), channel(value)) },
    ],
    [
      /^\/channels\/(\d+)\/permissions\/(\d+)$/,
      {
        send: (body, m) => {
          const { id, type, allow, deny } = JSON.parse(body);
          const before = overwrites.get(`${m[1]}:${m[2]}`);
          return { id, type: type === "role" ? 0 : 1, allow: fromLegacyBits(allow, before?.allow), deny: fromLegacyBits(deny, before?.deny) };
        },
      },
    ],
    [/^\/channels\/\d+$/, { send: json(({ name, topic }) => ({ ...(name === undefined ? {} : conversations.name({ name })), ...(topic === undefined ? {} : { topic }) })), receive: channel }],
    [
      /^\/guilds\/\d+\/channels$/,
      {
        method: (method) => (method === "PATCH" ? "GET" : method),
        send: (body, m, method) => (method === "GET" ? undefined : json((value) => ({ ...value, type: value.type === "voice" ? 2 : 0 }))(body)),
        receive: (value) => (Array.isArray(value) ? channelList(value) : (channels.set(value.id, value), channel(value))),
      },
    ],
    [
      /^\/guilds\/\d+\/roles\/(\d+)$/,
      { send: (body, m) => json((value) => ("permissions" in value ? { ...value, permissions: fromLegacyBits(value.permissions, roles.get(m[1])) } : value))(body), receive: role },
    ],
    [/^\/guilds\/\d+\/roles$/, { receive: (value) => (Array.isArray(value) ? value.map(role) : role(value)) }],
    [/^\/guilds\/\d+\/bans$/, { receive: list((value) => ({ ...value, user: user(value.user) })) }],
    [/^\/guilds(\/\d+)?$/, { send: json((value) => keepUploads(value, ["icon", "splash"])), receive: (value) => guild(value) }],
    [/^\/users\/@me$/, {
        send: json(({ email, ...value }) => keepUploads({ ...value, ...(email?.includes("@") ? { email } : {}) }, ["avatar"], ["password", "new_password"])),
        receive: self,
      }],
    [/^\/users\/@me\/settings$/, { receive: settings }],
    [/^\/guilds\/(\d+)\/embed$/, { path: (m) => `/guilds/${m[1]}/widget` }],
    [/^\/voice\/ice$/, { failed: () => ({ ttl: "86400", servers: [] }) }],
  ];
  ERA.installApi(routes);
})();
