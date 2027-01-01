window.ERA.installModernClient = ({ knownBits: KNOWN_BITS, nativeMessages: NATIVE_MESSAGES, categories = false, lazyMembers = false, experiments = [], routes = [] }) => {
  const ERA = window.ERA;
  const { channels, conversations, entries, formErrors, json, keepUploads, list, openCurrentClient } = ERA;
  const CATEGORY = 4;
  const CUSTOM_STATUS = 4;
  const TYPES = { 0: 0, 1: 1, 2: 2, 3: 3, 5: 0, 13: 2, 15: 0, 16: 0, ...(categories ? { [CATEGORY]: CATEGORY } : {}) };
  const REPLIES = new Set([19, 20, 23]);
  const NOTICES = { 7: "joined the server.", 8: "boosted the server!" };
  const UNKNOWN = "sent something this client can't show.";

  ERA.modernVoice = true;

  const AUDIT_ACTIONS = new Set([1, 10, 11, 12, 13, 14, 15, 20, 21, 22, 23, 24, 25, 30, 31, 32, 40, 41, 42, 50, 51, 52, 60, 61, 62, 72]);

  const state = { token: null, status: "online", sequence: 0, sessionId: null, userId: null };
  const synced = new Set();
  const pending = new Set();
  const roles = new Map();
  const overwrites = new Map();

  const toBits = (value) => Number(BigInt(value ?? 0) & KNOWN_BITS);
  const fromBits = (value, original) => String((BigInt(original ?? 0) & ~KNOWN_BITS) | (BigInt(Number(value) >>> 0) & KNOWN_BITS));

  const user = (value) => value && { ...ERA.user(value), ...(value.bot === undefined ? {} : { bot: value.bot }), ...(value.public_flags === undefined ? {} : { flags: value.public_flags }) };
  const self = (value) => ({
    ...user(value),
    email: value.email || value.username,
    verified: value.verified ?? true,
    mfa_enabled: value.mfa_enabled ?? false,
    premium: (value.premium_type ?? 0) > 0,
    premium_type: value.premium_type ?? 0,
    ...(value.token ? { token: value.token } : {}),
  });
  const role = (value) => {
    roles.set(value.id, value.permissions);
    return { ...value, permissions: toBits(value.permissions) };
  };
  const overwrite = (channelId) => (value) => {
    overwrites.set(`${channelId}:${value.id}`, value);
    return { id: value.id, type: Number(value.type) === 0 ? "role" : "member", allow: toBits(value.allow), deny: toBits(value.deny) };
  };
  const isVisible = (channel) => channel.type in TYPES || conversations.THREADS.has(channel.type);
  const isPrivate = (channel) => channel.type === 1 || channel.type === 3;
  const channel = (original) => {
    const value = conversations.asChannel(original);
    if (typeof value?.type !== "number") return value;
    const next = { ...value, type: TYPES[value.type] ?? 0, permission_overwrites: (value.permission_overwrites ?? []).map(overwrite(value.id)) };
    if (value.recipients) next.recipients = value.recipients.map(user);
    return isPrivate(value) ? { ...next, guild_id: null } : { ...next, position: categories ? (value.position ?? 0) : ERA.channelPosition(value) };
  };
  const remember = (value) => (channels.set(value.id, value), channel(value));
  const channelList = (values) => {
    values.forEach((x) => channels.set(x.id, x));
    return values.filter(isVisible).map(channel);
  };
  const overwriteOut = (channelId) => (value) => {
    const before = overwrites.get(`${channelId}:${value.id}`);
    return { id: value.id, type: value.type === "role" ? 0 : 1, allow: fromBits(value.allow, before?.allow), deny: fromBits(value.deny, before?.deny) };
  };
  const channelOut = (value, channelId) => ({
    ...keepUploads(conversations.name(value), ["icon"]),
    ...(value.permission_overwrites ? { permission_overwrites: value.permission_overwrites.map(overwriteOut(channelId)) } : {}),
  });
  const message = (original) => {
    if (!original) return original;
    const value = conversations.note(original);
    const next = { ...value };
    if (value.author) next.author = user(value.author);
    if (value.mentions) next.mentions = value.mentions.map(user);
    if (value.type === undefined) return next;
    for (const key of ["mentions", "attachments", "embeds"]) next[key] ??= [];
    const stickers = (value.sticker_items ?? []).map((x) => `[sticker: ${x.name}]`);
    const content = [value.content, ...stickers].filter(Boolean).join("\n");
    if (value.type <= NATIVE_MESSAGES) next.content = content || (value.type || value.attachments?.length || value.embeds?.length ? "" : UNKNOWN);
    else {
      next.type = 0;
      delete next.message_reference;
      next.content = content || (REPLIES.has(value.type) && (value.attachments?.length || value.embeds?.length) ? "" : (NOTICES[value.type] ?? UNKNOWN));
    }
    return next;
  };
  const member = (value) => ({ ...value, user: user(value.user), roles: value.roles ?? [] });
  const status = (value) => (value === "invisible" ? "offline" : value);
  const presence = (value) => {
    const activities = value.activities?.filter((x) => x.type !== CUSTOM_STATUS) ?? [];
    const [game] = activities;
    return {
      ...value,
      user: value.user?.username ? user(value.user) : value.user,
      status: status(value.status),
      game: game ? { name: game.name, type: game.type === 1 ? 1 : 0, url: game.url ?? null } : null,
      roles: value.roles ?? [],
      ...(lazyMembers ? { activities } : {}),
    };
  };
  const session = (value) => ({ ...value, activities: value.activities?.filter((x) => x.type !== CUSTOM_STATUS) ?? [] });
  const listItem = (value) => (value.member ? { member: { ...member(value.member), presence: presence(value.member.presence) } } : value);
  const listChange = (value) => ({ ...value, ...(value.items ? { items: value.items.map(listItem) } : {}), ...(value.item ? { item: listItem(value.item) } : {}) });
  const voiceState = (value) => ({ ...value, self_video: !!value.self_video || !!(value.self_stream && value.user_id !== state.userId && ERA.canVideo()) });
  const guild = (value, extraMembers = []) => {
    if (value.unavailable) return value;
    const members = new Map([...(value.members ?? []), ...extraMembers].filter((x) => x?.user).map((x) => [x.user.id, member(x)]));
    return {
      ...value,
      roles: (value.roles ?? []).map(role),
      emojis: value.emojis ?? [],
      features: value.features ?? [],
      ...(value.channels ? { channels: channelList(value.channels.map((x) => ({ ...x, guild_id: value.id }))).concat(channelList(conversations.active(value.threads).map((x) => ({ ...x, guild_id: value.id })))) } : {}),
      members: [...members.values()],
      presences: (value.presences ?? []).map(presence),
      voice_states: (value.voice_states ?? []).map((x) => voiceState({ ...x, guild_id: value.id })),
    };
  };
  const settings = (value) => {
    const folders = value.guild_folders?.flatMap((x) => x.guild_ids) ?? [];
    return {
      ...value,
      ...(value.theme ? { theme: value.theme === "light" ? "light" : "dark" } : {}),
      ...("friend_source_flags" in value ? { friend_source_flags: value.friend_source_flags ?? { all: true } } : {}),
      ...("restricted_guilds" in value ? { restricted_guilds: value.restricted_guilds ?? [] } : {}),
      ...("guild_positions" in value ? { guild_positions: value.guild_positions?.length ? value.guild_positions : folders } : {}),
    };
  };
  const guildSettings = (value) => ({ ...value, channel_overrides: value.channel_overrides ?? [] });
  const relationship = (value) => ({ ...value, user: user(value.user) });
  const invite = (value) => ({ ...value, channel: channel(value.channel), ...(value.inviter ? { inviter: user(value.inviter) } : {}) });

  const ready = (data) => {
    state.sessionId = data.session_id;
    state.userId = data.user.id;
    state.status = data.user_settings?.status ?? "online";
    return {
      ...data,
      user: self(data.user),
      user_settings: settings({ friend_source_flags: null, restricted_guilds: [], guild_positions: [], ...(data.user_settings ?? {}), ...(categories ? { disable_games_tab: true } : {}) }),
      private_channels: data.private_channels.filter((x) => isPrivate(x)).map(remember),
      guilds: data.guilds.map((x, index) => guild({ ...(x.properties ?? {}), ...x }, data.merged_members?.[index])),
      relationships: (data.relationships ?? []).filter((x) => x.type && x.user).map(relationship),
      presences: (data.presences ?? []).map(presence),
      read_state: entries(data.read_state).filter((x) => channels.has(x.id) && isVisible(channels.get(x.id))),
      user_guild_settings: entries(data.user_guild_settings).map(guildSettings),
      notes: data.notes ?? {},
      connected_accounts: data.connected_accounts ?? [],
      friend_suggestion_count: data.friend_suggestion_count ?? 0,
      tutorial: data.tutorial ?? { indicators_suppressed: true, indicators_confirmed: [] },
      sessions: (data.sessions ?? []).map(session),
      experiments,
      guild_experiments: [],
    };
  };

  const knownChannel = (data) => channels.has(data.channel_id) && isVisible(channels.get(data.channel_id));
  const pass = (name) => (data) => [[name, data]];
  const inChannel =
    (name, convert = (data) => data) =>
    (data) => {
      const forum = name.startsWith("MESSAGE_") && conversations.forumOf(data.channel_id, data.message_id ?? data.id);
      return [
        ...(knownChannel(data) ? [[name, convert(data)]] : []),
        ...(forum && channels.has(forum) ? [[name, { ...convert(data), ...conversations.nonce(forum, data.author), channel_id: forum }]] : []),
      ];
    };
  const withMember = (name) => (data) => [[name, member(data)]];
  const withRole = (name) => (data) => [[name, { ...data, role: role(data.role) }]];
  const withRecipient = (name) => (data) => [[name, { ...data, user: user(data.user) }]];
  const call = (name) => (data) => [[name, { ...data, ringing: data.ringing ?? [] }]];

  const dispatches = {
    READY: (data) => [["READY", ready(data)]],
    RESUMED: pass("RESUMED"),
    GUILD_CREATE: (data) => [["GUILD_CREATE", guild({ ...(data.properties ?? {}), ...data })]],
    GUILD_UPDATE: (data) => [["GUILD_UPDATE", { ...data, roles: (data.roles ?? []).map(role), emojis: data.emojis ?? [], features: data.features ?? [] }]],
    GUILD_DELETE: (data) => (synced.delete(data.id), [["GUILD_DELETE", data]]),
    GUILD_ROLE_CREATE: withRole("GUILD_ROLE_CREATE"),
    GUILD_ROLE_UPDATE: withRole("GUILD_ROLE_UPDATE"),
    GUILD_ROLE_DELETE: pass("GUILD_ROLE_DELETE"),
    GUILD_EMOJIS_UPDATE: pass("GUILD_EMOJIS_UPDATE"),
    GUILD_INTEGRATIONS_UPDATE: pass("GUILD_INTEGRATIONS_UPDATE"),
    GUILD_MEMBER_ADD: withMember("GUILD_MEMBER_ADD"),
    GUILD_MEMBER_UPDATE: withMember("GUILD_MEMBER_UPDATE"),
    GUILD_MEMBER_REMOVE: withMember("GUILD_MEMBER_REMOVE"),
    GUILD_BAN_ADD: withMember("GUILD_BAN_ADD"),
    GUILD_BAN_REMOVE: withMember("GUILD_BAN_REMOVE"),
    GUILD_MEMBERS_CHUNK: (data) => {
      const members = data.members.map(member);
      const presences = (data.presences ?? []).map((x) => presence({ ...x, guild_id: data.guild_id }));
      if (lazyMembers) return [["GUILD_MEMBERS_CHUNK", { ...data, members, presences }]];
      if (pending.delete(data.guild_id)) return [["GUILD_SYNC", { id: data.guild_id, members, presences, large: false }]];
      return [["GUILD_MEMBERS_CHUNK", { ...data, members }], ...presences.map((x) => ["PRESENCE_UPDATE", x])];
    },
    GUILD_MEMBER_LIST_UPDATE: (data) => (lazyMembers ? [["GUILD_MEMBER_LIST_UPDATE", { ...data, ops: data.ops.map(listChange) }]] : []),
    SESSIONS_REPLACE: (data) => (lazyMembers ? [["SESSIONS_REPLACE", data.map(session)]] : []),
    PRESENCE_UPDATE: (data) => [["PRESENCE_UPDATE", presence(data)]],
    CHANNEL_CREATE: (data) => (channels.set(data.id, data), isVisible(data) ? [["CHANNEL_CREATE", channel(data)]] : []),
    CHANNEL_UPDATE: (data) => {
      channels.set(data.id, data);
      if (data.type === CATEGORY && !categories) return [...channels.values()].filter((x) => x.parent_id === data.id && isVisible(x)).map((x) => ["CHANNEL_UPDATE", channel(x)]);
      setTimeout(() => conversations.parentChanged(data));
      return isVisible(data) ? [["CHANNEL_UPDATE", channel(data)]] : [];
    },
    THREAD_CREATE: (data) => (conversations.created(data), []),
    THREAD_UPDATE: (data) => (conversations.updated(data), []),
    THREAD_DELETE: (data) => conversations.removed(data),
    THREAD_MEMBERS_UPDATE: (data) => (conversations.members(data), []),
    CHANNEL_DELETE: (data) => (conversations.parentRemoved(data), channels.delete(data.id), isVisible(data) ? [["CHANNEL_DELETE", channel(data)]] : []),
    CHANNEL_RECIPIENT_ADD: withRecipient("CHANNEL_RECIPIENT_ADD"),
    CHANNEL_RECIPIENT_REMOVE: withRecipient("CHANNEL_RECIPIENT_REMOVE"),
    CHANNEL_PINS_UPDATE: inChannel("CHANNEL_PINS_UPDATE"),
    CHANNEL_PINS_ACK: inChannel("CHANNEL_PINS_ACK"),
    MESSAGE_CREATE: inChannel("MESSAGE_CREATE", message),
    MESSAGE_UPDATE: inChannel("MESSAGE_UPDATE", message),
    MESSAGE_DELETE: inChannel("MESSAGE_DELETE"),
    MESSAGE_DELETE_BULK: inChannel("MESSAGE_DELETE_BULK"),
    MESSAGE_ACK: inChannel("MESSAGE_ACK"),
    MESSAGE_REACTION_ADD: inChannel("MESSAGE_REACTION_ADD"),
    MESSAGE_REACTION_REMOVE: inChannel("MESSAGE_REACTION_REMOVE"),
    MESSAGE_REACTION_REMOVE_ALL: inChannel("MESSAGE_REACTION_REMOVE_ALL"),
    TYPING_START: inChannel("TYPING_START", (data) => (data.member ? { ...data, member: member(data.member) } : data)),
    RECENT_MENTION_DELETE: pass("RECENT_MENTION_DELETE"),
    RELATIONSHIP_ADD: (data) => (data.type ? [["RELATIONSHIP_ADD", relationship(data)]] : []),
    RELATIONSHIP_REMOVE: pass("RELATIONSHIP_REMOVE"),
    USER_UPDATE: (data) => [["USER_UPDATE", self(data)]],
    USER_NOTE_UPDATE: pass("USER_NOTE_UPDATE"),
    USER_SETTINGS_UPDATE: (data) => ((state.status = data.status ?? state.status), [["USER_SETTINGS_UPDATE", settings(data)]]),
    USER_SETTINGS_PROTO_UPDATE: (data) => {
      const changed = ERA.syncedSettings(data);
      if (!changed) return [];
      state.status = changed.status ?? state.status;
      return [["USER_SETTINGS_UPDATE", changed]];
    },
    USER_GUILD_SETTINGS_UPDATE: (data) => [["USER_GUILD_SETTINGS_UPDATE", guildSettings(data)]],
    USER_CONNECTIONS_UPDATE: pass("USER_CONNECTIONS_UPDATE"),
    WEBHOOKS_UPDATE: pass("WEBHOOKS_UPDATE"),
    VOICE_STATE_UPDATE: (data) => {
      if (data.user_id === state.userId && data.session_id === state.sessionId) [ERA.voiceChannel, ERA.voiceGuild] = [data.channel_id, data.guild_id];
      setTimeout(() => ERA.casts.update([data]));
      return [["VOICE_STATE_UPDATE", { ...voiceState(data), guild_id: data.guild_id ?? null, ...(data.member ? { member: member(data.member) } : {}) }]];
    },
    VOICE_SERVER_UPDATE: (data) => [["VOICE_SERVER_UPDATE", { ...data, guild_id: data.guild_id ?? null, endpoint: ERA.voiceEndpoint(data.endpoint) }]],
    STREAM_CREATE: (data) => (ERA.casts.created(data), []),
    STREAM_SERVER_UPDATE: (data) => (ERA.casts.server(data), []),
    STREAM_DELETE: (data) => (ERA.casts.ended(data), []),
    CALL_CREATE: call("CALL_CREATE"),
    CALL_UPDATE: call("CALL_UPDATE"),
    CALL_DELETE: pass("CALL_DELETE"),
  };

  ERA.installGateway(
    class extends ERA.Gateway {
      receive({ op, d, s, t }) {
        if (typeof s === "number") state.sequence = s;
        if (op !== 0) return this.deliver(op, d);
        if (dispatches[t]) this.dispatch(dispatches[t](d), s);
      }
      sync(guildIds) {
        for (const id of guildIds) {
          if (synced.has(id)) continue;
          synced.add(id);
          pending.add(id);
          this.transmit(8, { guild_id: id, query: "", limit: 100, presences: true });
        }
      }
      send(payload) {
        const { op, d } = JSON.parse(payload);
        if (op === 1) this.transmit(1, state.sequence || null);
        else if (op === 2) {
          state.token = d.token;
          channels.clear();
          synced.clear();
          pending.clear();
          this.identify(d.token, d.presence?.status ?? state.status);
          this.wanted = d.synced_guilds ?? [];
        } else if (op === 3) {
          const presence = { status: d.status, since: d.since ?? 0, afk: !!d.afk };
          if (d.activities) this.transmit(3, { ...presence, activities: d.activities });
          else this.updatePresence(presence, d.game);
        }
        else if (op === 4 && d.channel_id && ERA.voiceProblem) alert(ERA.voiceProblem);
        else if (op === 4) this.transmit(4, ERA.voiceUpdate(d));
        else if (op === 6) this.transmit(6, { token: d.token, session_id: d.session_id, seq: state.sequence });
        else if (op === 8) for (const id of [d.guild_id].flat()) this.transmit(8, { ...d, guild_id: id, limit: d.limit || 100, presences: true });
        else if (op === 14) this.transmit(14, d);
        else if (op === 12) this.sync(d);
        else if (op === 13) this.transmit(13, d);
      }
      dispatch(events, s) {
        super.dispatch(events, s);
        const [name, data] = events[0] ?? [];
        if (name === "READY") {
          conversations.reset();
          conversations.start({
            userId: () => state.userId,
            show: (value, known) => this.dispatch([[known ? "CHANNEL_UPDATE" : "CHANNEL_CREATE", channel(value)]]),
            hide: (value) => this.dispatch([["CHANNEL_DELETE", channel(value)]]),
          });
          Object.assign(ERA.casts, { userId: state.userId, sessionId: state.sessionId, transmit: (op, d) => this.transmit(op, d) });
          ERA.casts.reset();
          this.sync(this.wanted ?? []);
        }
        const guilds = name === "READY" ? data.guilds : name === "GUILD_CREATE" ? [data] : [];
        const voiceStates = guilds.flatMap((x) => x.voice_states ?? []);
        if (voiceStates.length) ERA.casts.update(voiceStates);
      }
    },
  );

  ERA.installApi([
    ...routes,
    [
      /^\/auth\/login$/,
      {
        send: json(({ email, password }) => ({ login: email, password })),
        receive: (value) => {
          if (!value.token && !value.mfa) openCurrentClient("/login");
          return value;
        },
        failed: (value) => {
          if (value?.captcha_key) openCurrentClient("/login");
          return formErrors(value);
        },
      },
    ],
    [/^\/(?:track|science)$/, { skip: true }],
    [/^\/tutorial/, { receive: (value) => ({ indicators_suppressed: true, indicators_confirmed: [], ...value }), failed: () => ({}) }],
    [/^\/invite(\/.+)$/, { path: (m) => `/invites${m[1]}`, receive: invite }],
    [/^\/invites\/[^/]+$/, { receive: invite }],
    [/^\/(?:channels|guilds)\/\d+\/invites$/, { receive: (value) => (Array.isArray(value) ? value.map(invite) : invite(value)) }],
    ...conversations.routes(message),
    [/^\/(?:channels|guilds)\/\d+\/messages\/search$/, { receive: (value) => ({ ...value, messages: (value.messages ?? []).map((group) => group.map((x) => message(x))) }) }],
    [/^\/users\/@me\/mentions$/, { receive: list(message) }],
    [
      /^\/users\/[^/]+\/channels$/,
      { path: () => "/users/@me/channels", receive: (value) => (Array.isArray(value) ? value.map(remember) : remember(value)) },
    ],
    [/^\/users\/(\d+)\/profile$/, { path: (m) => `/users/${m[1]}/profile?with_mutual_guilds=true`, receive: (value) => ({ ...value, user: user(value.user), connected_accounts: value.connected_accounts ?? [], mutual_guilds: value.mutual_guilds ?? [] }) }],
    [
      /^\/users\/@me\/relationships$/,
      { send: json((value) => ({ ...value, discriminator: ERA.hasTag(value.discriminator) ? value.discriminator : null })), receive: list(relationship) },
    ],
    [/^\/users\/\d+\/relationships$/, { receive: list(user) }],
    [
      /^\/channels\/(\d+)\/permissions\/(\d+)$/,
      {
        send: (body, m) => overwriteOut(m[1])({ ...JSON.parse(body), id: m[2] }),
      },
    ],
    [/^\/channels\/\d+\/recipients\/\d+$/, { receive: (value) => (value?.id ? remember(value) : value) }],
    [/^\/channels\/(\d+)$/, { send: (body, m) => json(({ position, ...value }) => channelOut(categories && position !== undefined ? { ...value, position } : value, m[1]))(body), receive: channel }],
    [
      /^\/guilds\/\d+\/channels$/,
      {
        method: (method) => (method === "PATCH" && !categories ? "GET" : method),
        send: (body, m, method) => {
          if (method === "GET") return undefined;
          const value = JSON.parse(body);
          if (Array.isArray(value)) return conversations.withoutThreads(value);
          return channelOut({ ...value, type: value.type === "voice" ? 2 : value.type in TYPES ? value.type : 0 });
        },
        receive: (value) => (Array.isArray(value) ? channelList(value) : value?.id ? remember(value) : value),
      },
    ],
    [
      /^\/guilds\/\d+\/roles\/(\d+)$/,
      { send: (body, m) => json((value) => ("permissions" in value ? { ...value, permissions: fromBits(value.permissions, roles.get(m[1])) } : value))(body), receive: role },
    ],
    [/^\/guilds\/\d+\/roles$/, { receive: (value) => (Array.isArray(value) ? value.map(role) : role(value)) }],
    [/^\/guilds\/\d+\/bans$/, { receive: list((value) => ({ ...value, user: user(value.user) })) }],
    [/^\/guilds(\/\d+)?$/, { send: json((value) => keepUploads(value, ["icon", "splash"])), receive: (value) => guild(value) }],
    [
      /^\/users\/@me$/,
      {
        send: json(({ email, ...value }) => keepUploads({ ...value, ...(email?.includes("@") ? { email } : {}) }, ["avatar"], ["password", "new_password"])),
        receive: self,
      },
    ],
    [/^\/users\/@me\/settings$/, { receive: settings }],
    [/^\/guilds\/\d+\/audit-logs$/, { receive: (value) => ({ ...value, users: (value.users ?? []).map(user), audit_log_entries: (value.audit_log_entries ?? []).filter((x) => AUDIT_ACTIONS.has(x.action_type)) }) }],
    [/^\/guilds\/(\d+)\/embed$/, { path: (m) => `/guilds/${m[1]}/widget` }],
  ]);
};
