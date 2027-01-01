(() => {
  const ERA = window.ERA;
  const WATCH = 20;
  const RETRY_MS = 3000;
  const states = new Map();
  const casts = new Map();
  const VOICE_STATE = 4;
  const SHARE = 18;
  const STOP_SHARING = 19;
  const SHARE_TIMEOUT_MS = 10000;
  const SHARE_SOUND_BITRATE = 128000;
  const SCREEN_SOUND = 2;
  let own = null;
  let deaf = false;

  const isCasting = (x) => !!x?.self_stream && !!x.channel_id;
  const keyOf = (guildId, channelId, userId) => [...(guildId ? ["guild", guildId] : ["call"]), channelId, userId].join(":");
  const disconnect = (cast) => {
    cast.stopped = true;
    clearInterval(cast.heartbeat);
    cast.connection?.close();
    cast.socket?.close();
  };
  const stop = (userId) => {
    const cast = casts.get(userId);
    casts.delete(userId);
    if (!cast) return;
    disconnect(cast);
    if (cast.audio) cast.audio.srcObject = null;
    ERA.stage?.hide(userId, "screen");
    if (cast.track) ERA.call.view?.showCast(userId, null);
  };
  const play = (cast, track) => {
    cast.audio ??= Object.assign(new Audio(), { autoplay: true });
    cast.audio.muted = deaf;
    cast.audio.srcObject = new MediaStream([track]);
    cast.audio.play().catch(() => {});
  };
  const open = (cast, { endpoint, token }, { prepare, onClose, bitrate = 0 }) => {
    const link = { connection: null, socket: null, worker: null };
    const socket = (cast.socket = new ERA.VoiceSocket(endpoint, link));
    socket.channelId = cast.channelId;
    socket.onopen = () => socket.send(JSON.stringify({ op: 0, d: { server_id: cast.serverId, user_id: ERA.casts.userId, session_id: ERA.casts.sessionId, token } }));
    socket.onclose = () => {
      clearInterval(cast.heartbeat);
      cast.connection?.close();
      if (!cast.stopped) onClose();
    };
    socket.onmessage = ({ data }) => {
      const { op, d } = JSON.parse(data);
      if (op === 8) cast.heartbeat = setInterval(() => socket.transmit(3, Date.now()), socket.heartbeatInterval);
      else if (op === 4) cast.connection.remoteSDP = d.sdp;
      else if (op === 2) {
        const connection = (cast.connection = new ERA.VoiceConnection(d.ssrc, d.ip, d.port, bitrate, link));
        connection.on("offer", (sdp) => socket.send(JSON.stringify({ op: 1, d: { protocol: "webrtc", data: sdp } })));
        prepare(connection, socket);
        connection.connect();
      }
    };
  };
  const watch = (userId, cast, server) =>
    open(cast, server, {
      prepare: (connection) =>
        connection.on("addstream", (id, stream) => {
          const [track] = stream.getTracks();
          if (id !== userId) return;
          if (track.kind === "audio") return play(cast, track);
          cast.track = track;
          ERA.stage?.show(userId, "screen", track);
          ERA.call.view?.showCast(userId, track);
        }),
      onClose: () => {
        stop(userId);
        setTimeout(reconcile, RETRY_MS);
      },
    });
  const broadcast = (cast, server) =>
    open(cast, server, {
      bitrate: SHARE_SOUND_BITRATE,
      prepare: (connection, socket) => {
        clearTimeout(cast.timeout);
        socket.speakingFlag = SCREEN_SOUND;
        socket.speaking = true;
        connection.stream = cast.stream;
      },
      onClose: () => ERA.stopScreen(),
    });
  const reconcile = () => {
    const wanted = new Map([...states].filter(([id, x]) => ERA.voiceChannel && x.channel_id === ERA.voiceChannel && id !== ERA.casts.userId));
    for (const userId of [...casts.keys()]) if (!wanted.has(userId)) stop(userId);
    for (const [userId, { guild_id, channel_id }] of wanted) {
      if (casts.has(userId)) continue;
      const key = keyOf(guild_id, channel_id, userId);
      casts.set(userId, { key });
      ERA.casts.transmit(WATCH, { stream_key: key });
    }
  };
  const find = (key) => [...casts].find(([, x]) => x.key === key) ?? [];

  let joined = null;
  ERA.voiceUpdate = (d) => {
    joined = d;
    return { ...d, self_video: ERA.canVideo() && (!!d.self_video || !!ERA.cameraTrack?.()) };
  };
  ERA.announceVideo = () => {
    if (joined?.channel_id && ERA.voiceChannel) ERA.casts.transmit(VOICE_STATE, ERA.voiceUpdate(joined));
  };

  ERA.casts = {
    transmit: () => {},
    share(stream) {
      if (own) {
        own.stream = stream;
        if (own.connection) own.connection.stream = stream;
        return;
      }
      const [guildId, channelId] = [ERA.voiceGuild ?? null, ERA.voiceChannel];
      const timeout = setTimeout(() => {
        ERA.stopScreen();
        alert("Couldn't share your screen. You may not be allowed to share in this channel.");
      }, SHARE_TIMEOUT_MS);
      own = { key: keyOf(guildId, channelId, ERA.casts.userId), voiceChannel: channelId, stream, timeout };
      ERA.casts.transmit(SHARE, { type: guildId ? "guild" : "call", guild_id: guildId, channel_id: channelId, preferred_region: null });
    },
    unshare() {
      if (!own) return;
      const cast = own;
      own = null;
      clearTimeout(cast.timeout);
      disconnect(cast);
      ERA.casts.transmit(STOP_SHARING, { stream_key: cast.key });
    },
    reset() {
      ERA.stopScreen();
      for (const userId of [...casts.keys()]) stop(userId);
      states.clear();
      ERA.stage?.reset();
    },
    update(values) {
      if (!ERA.canVideo()) return;
      if (own && own.voiceChannel !== ERA.voiceChannel) ERA.stopScreen();
      if (!ERA.voiceChannel) ERA.stopCamera?.();
      ERA.stage?.update(values);
      for (const x of values) {
        if (isCasting(x)) states.set(x.user_id, x);
        else if (!x.channel_id || states.get(x.user_id)?.channel_id === x.channel_id) states.delete(x.user_id);
      }
      reconcile();
    },
    created({ stream_key, rtc_server_id, rtc_channel_id }) {
      const cast = own?.key === stream_key ? own : find(stream_key)[1];
      if (cast) Object.assign(cast, { serverId: rtc_server_id, channelId: rtc_channel_id });
    },
    server(d) {
      const mine = own?.key === d.stream_key;
      const [userId, cast] = mine ? [null, own] : find(d.stream_key);
      if (!cast?.serverId || cast.socket || !d.endpoint) return;
      if (mine) broadcast(cast, d);
      else watch(userId, cast, d);
    },
    ended({ stream_key }) {
      if (own?.key === stream_key) return ERA.stopScreen();
      const [userId, cast] = find(stream_key);
      if (!cast) return;
      stop(userId);
      states.delete(userId);
    },
    show(view) {
      for (const [userId, { track }] of casts) if (track) view.showCast(userId, track);
    },
    deafen(value) {
      deaf = value;
      for (const { audio } of casts.values()) if (audio) audio.muted = value;
    },
  };
})();
