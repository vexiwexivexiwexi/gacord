(() => {
  const ERA = window.ERA;
  const VOICE_PORT = 1;
  const OPUS = 111;
  const SPARE_RECEIVERS = 10;
  const HELLO_SCALE = 10;
  const NativeWebSocket = window.WebSocket;
  const NativeAudioContext = window.AudioContext;
  const VIDEO_BITRATE = 2500000;
  const VIDEO_SIZE = { width: 1280, height: 720, frameRate: 30 };
  const VIDEO_EXTENSIONS = /abs-send-time|toffset|playout-delay|transport-wide-cc|video-orientation/;
  let endpoint = null;
  const call = (ERA.call = { connection: null, socket: null, worker: null, view: null });
  const scripted = typeof RTCRtpScriptTransform === "function";
  const streamed = typeof RTCRtpSender === "function" && "createEncodedStreams" in RTCRtpSender.prototype;
  ERA.voiceProblem = !ERA.voice
    ? `Voice isn't set up for this year yet. Whoever runs this server needs to run: bun run generate:era ${ERA.year}`
    : !scripted && !streamed
      ? "This browser can't encrypt calls. Update it, or switch to the current client in User Settings > Appearance."
      : null;

  const h264 = (list) => list?.codecs.filter(({ mimeType, sdpFmtpLine = "" }) => mimeType === "video/H264" && /packetization-mode=1/.test(sdpFmtpLine) && /profile-level-id=42e01f/i.test(sdpFmtpLine)) ?? [];
  const retransmit = (list) => list.codecs.filter((x) => x.mimeType === "video/rtx");
  ERA.canVideo = () => !!ERA.video && typeof RTCRtpReceiver === "function" && h264(RTCRtpReceiver.getCapabilities?.("video")).length > 0;
  ERA.canShareScreen = () => ERA.canVideo() && !!navigator.mediaDevices?.getDisplayMedia;

  ERA.voiceEndpoint = (value) => {
    endpoint = value;
    return value && `${new URL(`http://${value}`).hostname}:${VOICE_PORT}`;
  };
  ERA.isVoiceSocket = (url) => new URL(url).port === String(VOICE_PORT);

  class Emitter {
    constructor() {
      this.listeners = {};
    }
    on(name, listener) {
      (this.listeners[name] ??= []).push(listener);
      return this;
    }
    once(name, listener) {
      const run = (...args) => {
        this.listeners[name] = this.listeners[name]?.filter((x) => x !== run);
        listener(...args);
      };
      return this.on(name, run);
    }
    emit(name, ...args) {
      for (const listener of [...(this.listeners[name] ?? [])]) listener(...args);
    }
    removeAllListeners() {
      this.listeners = {};
    }
  }

  ERA.VoiceConnection = class extends Emitter {
    constructor(ssrc, address, port, bitrate, link = call) {
      super();
      this.bitrate = bitrate;
      this.link = link;
      Object.assign(this, { ssrc, address, port, pc: null, remotes: new Map(), queue: Promise.resolve(), localStream: null, answer: null, payloadType: OPUS });
    }
    secure(endpoint, direction, kind) {
      const { worker } = this.link;
      if (scripted) endpoint.transform = new RTCRtpScriptTransform(worker, { direction, kind });
      else {
        const { readable, writable } = endpoint.createEncodedStreams();
        worker.postMessage({ type: "transform", value: { direction, kind, readable, writable } }, [readable, writable]);
      }
    }
    get iceGatheringState() {
      return this.pc?.iceGatheringState;
    }
    get iceConnectionState() {
      return this.pc?.iceConnectionState;
    }
    get signalingState() {
      return this.pc?.signalingState ?? "closed";
    }
    get negotiationNeeded() {
      return false;
    }
    get stream() {
      return this.localStream;
    }
    set stream(stream) {
      this.localStream = stream;
      this.track?.stop();
      this.track = stream?.getAudioTracks()[0]?.clone() ?? null;
      this.transmitting = this.link.socket?.speaking;
      this.sender?.replaceTrack(this.track).catch((error) => console.error("[era voice] couldn't change the microphone", error));
      if (!this.videoSender) return;
      const picture = stream?.getVideoTracks()[0] ?? null;
      const next = picture ?? ERA.cameraTrack?.() ?? null;
      if (next !== this.picture) this.showPicture(next);
    }
    showPicture(track) {
      this.picture = track;
      if (this.link === call) ERA.stage?.show(ERA.stage.OWN, "camera", track);
      if (!this.videoSender) return;
      this.videoSender
        .replaceTrack(track)
        .then(() => this.publish())
        .catch((error) => console.error("[era voice] couldn't change the video", error));
    }
    publish() {
      if (!this.pc || !["connected", "completed"].includes(this.pc.iceConnectionState)) return;
      const video = this.picture && this.videoSsrcs();
      this.link.socket?.publish(this.localSsrc(), video && { ...video, ...VIDEO_SIZE, ...this.picture.getSettings?.() });
      if (video) this.limitVideo();
    }
    limitVideo() {
      const parameters = this.videoSender.getParameters();
      if (!parameters.encodings?.length) return;
      Object.assign(parameters.encodings[0], { maxBitrate: VIDEO_BITRATE, maxFramerate: VIDEO_SIZE.frameRate });
      this.videoSender.setParameters(parameters).catch((error) => console.error("[era voice] couldn't limit the video", error));
    }
    set transmitting(active) {
      if (this.track) this.track.enabled = !!active;
    }
    get remoteSDP() {
      return this.answer;
    }
    set remoteSDP(sdp) {
      this.answer = sdp;
      this.run(() => this.applyAnswer());
      if (this.remotes.size) this.negotiate();
    }
    run(task) {
      this.queue = this.queue.then(() => this.pc && task()).catch((error) => console.error("[era voice] negotiation failed", error));
      return this.queue;
    }
    connect() {
      if (this.pc) return;
      this.link.connection = this;
      this.pc = new RTCPeerConnection({ bundlePolicy: "max-bundle", ...(scripted ? {} : { encodedInsertableStreams: true }) });
      this.pc.oniceconnectionstatechange = () => {
        const state = this.pc?.iceConnectionState;
        if (state === "connected") {
          this.publish();
          this.setBitRate(this.bitrate);
        }
        if (state) this.emit(state === "completed" ? "connected" : state);
      };
      const transceiver = this.pc.addTransceiver("audio", { direction: "sendrecv", streams: this.localStream ? [this.localStream] : [] });
      this.sender = transceiver.sender;
      this.secure(this.sender, "send", "audio");
      if (ERA.canVideo()) {
        const video = this.pc.addTransceiver("video", { direction: "sendonly" });
        const codecs = RTCRtpReceiver.getCapabilities("video");
        video.setCodecPreferences([...h264(codecs), ...retransmit(codecs)]);
        this.videoSender = video.sender;
        this.secure(this.videoSender, "send", "video");
      }
      this.stream = this.localStream;
      for (let i = 0; i < SPARE_RECEIVERS; i++) this.addReceiver();
      this.run(async () => {
        await this.pc.setLocalDescription(await this.pc.createOffer());
        const { sdp } = this.pc.localDescription;
        this.payloadType = Number(sdp.match(/^a=rtpmap:(\d+) opus\//m)[1]);
        this.video = this.videoSender && this.videoCodec(sdp);
        this.emit("offer", sdp);
      });
    }
    setBitRate(bitrate) {
      this.bitrate = bitrate;
      const parameters = this.sender?.getParameters();
      if (!bitrate || !parameters?.encodings?.length) return;
      parameters.encodings[0].maxBitrate = bitrate;
      this.sender.setParameters(parameters).catch((error) => console.error("[era voice] couldn't change the bitrate", error));
    }
    localSsrc() {
      return Number(this.section(this.sender)?.match(/^a=ssrc:(\d+)/m)?.[1] ?? 0);
    }
    section(sender) {
      const { mid } = this.pc.getTransceivers().find((x) => x.sender === sender);
      return this.pc.localDescription.sdp.split(/^m=/m).find((x) => x.match(/^a=mid:(\S+)/m)?.[1] === mid);
    }
    videoSsrcs() {
      const section = this.section(this.videoSender);
      const [, ssrc, rtx] = section.match(/^a=ssrc-group:FID (\d+) (\d+)/m) ?? section.match(/^a=ssrc:(\d+)/m) ?? [];
      return ssrc ? { ssrc: Number(ssrc), rtx: Number(rtx ?? 0) } : null;
    }
    videoCodec(sdp) {
      const [, payload] = sdp.match(/^a=fmtp:(\d+) .*packetization-mode=1;profile-level-id=42e01f/im);
      return { payload: Number(payload), rtx: Number(sdp.match(new RegExp(`^a=fmtp:(\\d+) apt=${payload}\\s*$`, "m"))?.[1] ?? 0) };
    }
    close() {
      if (this.link.connection === this) this.link.connection = null;
      const pc = this.pc;
      this.pc = null;
      if (this.link === call) {
        ERA.stage?.hide(ERA.stage.OWN, "camera");
        for (const remote of this.remotes.values()) if (this.isCamera(remote)) ERA.stage?.hide(remote.userId, "camera");
      }
      this.track?.stop();
      if (pc) pc.oniceconnectionstatechange = null;
      pc?.close();
      this.removeAllListeners();
    }
    setRemoteStream(userId, ssrc, kind = "audio", rtx = 0) {
      const key = `${kind}:${userId}`;
      const current = this.remotes.get(key);
      if (!this.pc || !ssrc || current?.ssrc === ssrc) return;
      if (current) this.hide(current);
      const used = new Set([...this.remotes.values()].map((x) => x.transceiver));
      const free = (x) => x.direction === "recvonly" && x.receiver.track.kind === kind && !used.has(x);
      const transceiver = current?.transceiver ?? this.pc.getTransceivers().find(free) ?? this.addReceiver(kind);
      this.remotes.set(key, { userId, kind, ssrc, rtx, transceiver, signaled: false, shown: false });
      this.negotiate();
    }
    addReceiver(kind = "audio") {
      const transceiver = this.pc.addTransceiver(kind, { direction: "recvonly" });
      if (kind === "video") {
        const codecs = RTCRtpReceiver.getCapabilities("video");
        transceiver.setCodecPreferences([...h264(codecs), ...retransmit(codecs)]);
      }
      this.secure(transceiver.receiver, "receive", kind);
      return transceiver;
    }
    isCamera(remote) {
      return remote.kind === "video" && this.link === call;
    }
    isEmitted(remote) {
      return !this.isCamera(remote) || Boolean(call.view);
    }
    hide(remote) {
      if (remote.shown && this.isCamera(remote)) ERA.stage?.hide(remote.userId, "camera");
      if (remote.shown && this.isEmitted(remote)) this.emit("removestream", remote.userId, remote.stream);
      remote.shown = false;
    }
    showRemotes() {
      for (const remote of this.remotes.values()) {
        if (remote.shown || !remote.signaled) continue;
        remote.shown = true;
        remote.stream = new MediaStream([remote.transceiver.receiver.track]);
        if (this.isCamera(remote)) ERA.stage?.show(remote.userId, "camera", remote.stream.getTracks()[0]);
        if (this.isEmitted(remote)) this.emit("addstream", remote.userId, remote.stream);
      }
    }
    removeRemoteStream(userId) {
      if (!this.pc) return;
      let changed = false;
      for (const [key, remote] of this.remotes) {
        if (remote.userId !== userId) continue;
        this.remotes.delete(key);
        this.hide(remote);
        changed = true;
      }
      if (changed) this.negotiate();
    }
    negotiate() {
      return this.run(async () => {
        if (!this.answer) return;
        await this.pc.setLocalDescription(await this.pc.createOffer());
        await this.applyAnswer();
        this.showRemotes();
      });
    }
    applyAnswer() {
      const field = (name) => this.answer.match(new RegExp(`^a=${name}:(.+)$`, "m"))[1].trim();
      const candidate = field("candidate");
      const [, , , , address, port] = candidate.split(" ");
      const transport = [`a=ice-ufrag:${field("ice-ufrag")}`, `a=ice-pwd:${field("ice-pwd")}`, `a=fingerprint:${field("fingerprint")}`, "a=setup:passive", "a=rtcp-mux"];
      const sections = this.pc.localDescription.sdp.split(/^m=/m).slice(1);
      const mids = sections.map((section) => section.match(/^a=mid:(\S+)/m)[1]);
      const media = mids.map((mid, index) => {
        const transceiver = this.pc.getTransceivers().find((x) => x.mid === mid);
        const remote = [...this.remotes.values()].find((x) => x.transceiver === transceiver);
        if (remote) remote.signaled = true;
        const video = transceiver.receiver.track.kind === "video";
        const id = remote && (video ? `${remote.userId}-video` : remote.userId);
        const source = remote ? [`a=msid:${id} ${id}`, `a=ssrc:${remote.ssrc} cname:${remote.userId}`] : [];
        if (video && remote?.rtx && this.video.rtx) source.push(`a=ssrc-group:FID ${remote.ssrc} ${remote.rtx}`, `a=ssrc:${remote.rtx} cname:${remote.userId}`);
        const codec = video
          ? [
              ...sections[index].split(/\r?\n/).filter((x) => x.startsWith("a=extmap:") && VIDEO_EXTENSIONS.test(x)),
              `a=rtpmap:${this.video.payload} H264/90000`,
              ...["ccm fir", "nack", "nack pli", "goog-remb", "transport-cc"].map((x) => `a=rtcp-fb:${this.video.payload} ${x}`),
              `a=fmtp:${this.video.payload} level-asymmetry-allowed=1;packetization-mode=1;profile-level-id=42e01f`,
              ...(this.video.rtx ? [`a=rtpmap:${this.video.rtx} rtx/90000`, `a=fmtp:${this.video.rtx} apt=${this.video.payload}`] : []),
            ]
          : [`a=rtpmap:${this.payloadType} opus/48000/2`, `a=rtcp-fb:${this.payloadType} nack`, `a=fmtp:${this.payloadType} minptime=10;useinbandfec=1`];
        const payloads = video ? [this.video.payload, this.video.rtx].filter(Boolean).join(" ") : this.payloadType;
        return [
          `m=${video ? "video" : "audio"} ${port} UDP/TLS/RTP/SAVPF ${payloads}`,
          `c=IN IP4 ${address}`,
          ...transport,
          ...(index === 0 ? [`a=candidate:${candidate}`, "a=end-of-candidates"] : []),
          `a=mid:${mid}`,
          `a=${[this.sender, this.videoSender].includes(transceiver.sender) ? "recvonly" : "sendonly"}`,
          ...codec,
          ...source,
        ];
      });
      const sdp = ["v=0", "o=- 1 1 IN IP4 127.0.0.1", "s=-", "t=0 0", "a=ice-lite", `a=group:BUNDLE ${mids.join(" ")}`, "a=msid-semantic: WMS *", ...media.flat(), ""].join("\r\n");
      return this.pc.setRemoteDescription({ type: "answer", sdp });
    }
  };

  ERA.mediaConnection = (Connection, ...args) => {
    const input = args.at(-2);
    const STATES = { checking: "ICE_CHECKING", connected: "CONNECTED", disconnected: "DISCONNECTED", failed: "DISCONNECTED" };
    return new (class extends Object.getPrototypeOf(Connection) {
      constructor() {
        super(...args);
        this.media = new ERA.VoiceConnection(0, null, 0, this.bitrate);
        for (const [name, state] of Object.entries(STATES)) this.media.on(name, () => this._setConnectionState(state));
        this.media.on("offer", (sdp) => this.emit("connected", "webrtc", { sdp, codecs: [] }));
        this.casts = new Map();
        this.media.on("addstream", (id, stream) => {
          const [track] = stream.getTracks();
          if (track.kind !== "video" || !this.casts.has(id)) this._createOutput(id, track);
        });
        this.media.on("removestream", (id, stream) => this._destroyOutput(id, stream.getTracks()[0]));
        this.media.stream = input.stream ?? null;
        this.media.connect();
        this.videoReady = true;
        call.view = this;
        setTimeout(() => {
          if (call.view !== this) return;
          ERA.casts.show(this);
          ERA.joinedCall?.();
        });
      }
      showCast(id, track) {
        const camera = this.media.remotes.get(`video:${id}`)?.stream?.getTracks()[0];
        const before = this.casts.get(id) ?? camera;
        if (before) this._destroyOutput(id, before);
        if (track) this.casts.set(id, track);
        else this.casts.delete(id);
        const next = track ?? camera;
        if (next) this._createOutput(id, next);
      }
      setSelfDeaf(value) {
        super.setSelfDeaf(value);
        ERA.casts.deafen(value);
      }
      setStream(stream) {
        this.media.stream = stream;
      }
      setSDP(sdp) {
        this.media.remoteSDP = sdp;
      }
      setBitRate(bitrate) {
        super.setBitRate(bitrate);
        this.media.setBitRate(bitrate);
      }
      destroyUser(id) {
        this.media.removeRemoteStream(id);
      }
      destroy() {
        if (call.view === this) call.view = null;
        this.media.close();
        ERA.stopScreen?.();
        super.destroy();
      }
    })();
  };

  ERA.VoiceSocket = class {
    constructor(address = endpoint, link = call) {
      this.link = link;
      this.heartbeatInterval = 13750;
      const native = new NativeWebSocket(`${location.protocol === "https:" ? "wss" : "ws"}://${address}${address.includes("/") ? "" : "/"}?v=4`);
      native.binaryType = "arraybuffer";
      this.native = native;
      link.socket = this;
      this.worker = new Worker(`/era/voice/worker.js#${encodeURIComponent(JSON.stringify(ERA.voice))}`);
      link.worker = this.worker;
      this.worker.onmessage = ({ data }) => {
        if (data.failed) this.native.close(4005);
        else if (data.body) this.transmitBinary(data.op, data.body);
        else if (data.op) this.transmit(data.op, data.d);
        else if ("encrypted" in data) this.encrypted = data.encrypted;
      };
      this.worker.onerror = () => this.native.close(4005);
      native.onopen = () => this.onopen?.({ type: "open" });
      native.onerror = () => {};
      native.onclose = (event) => {
        if (this.link.socket === this) this.link.socket = null;
        this.worker.terminate();
        this.onclose?.(event);
      };
      native.onmessage = ({ data }) => {
        if (typeof data === "string") return this.receive(JSON.parse(data));
        const bytes = new Uint8Array(data);
        this.worker.postMessage({ op: bytes[0], d: bytes.slice(1) });
      };
    }
    get readyState() {
      return this.native.readyState;
    }
    close(...args) {
      if (this.link.socket === this) this.link.socket = null;
      this.native.close(...args);
    }
    transmit(op, d) {
      if (this.native.readyState === NativeWebSocket.OPEN) this.native.send(JSON.stringify({ op, d }));
    }
    transmitBinary(op, body) {
      const message = new Uint8Array(body.length + 1);
      message[0] = op;
      message.set(body, 1);
      if (this.native.readyState === NativeWebSocket.OPEN) this.native.send(message);
    }
    tell(type, value) {
      this.worker.postMessage({ type, value });
    }
    deliver(op, d) {
      this.onmessage?.({ data: JSON.stringify({ op, d }) });
    }
    publish(ssrc, video) {
      this.ssrc = ssrc;
      this.tell("localSsrc", { audio: ssrc, video: video?.ssrc ?? 0 });
      const picture = video && {
        type: "video",
        rid: "100",
        ssrc: video.ssrc,
        rtx_ssrc: video.rtx,
        active: true,
        quality: 100,
        max_bitrate: VIDEO_BITRATE,
        max_framerate: Math.round(video.frameRate),
        max_resolution: { type: "fixed", width: Math.round(video.width), height: Math.round(video.height) },
      };
      this.transmit(12, { audio_ssrc: ssrc, video_ssrc: video?.ssrc ?? 0, rtx_ssrc: video?.rtx ?? 0, streams: picture ? [picture] : [] });
      this.transmit(5, { speaking: this.speaking ? (this.speakingFlag ?? 1) : 0, delay: 0, ssrc });
    }
    receive({ op, d }) {
      if (op === 8) {
        this.heartbeatInterval = d.heartbeat_interval;
        if (ERA.modernVoice) this.deliver(8, { heartbeat_interval: d.heartbeat_interval * HELLO_SCALE });
      }
      else if (op === 2) this.deliver(2, { ...d, heartbeat_interval: this.heartbeatInterval });
      else if (op === 6) this.deliver(ERA.modernVoice ? 6 : 3, d);
      else if (op === 4) {
        if (d.dave_protocol_version !== 1) return this.native.close(4004);
        this.worker.postMessage({ op, d: null });
        this.deliver(4, d);
      } else if (op === 21 && d.protocol_version !== 1) this.native.close(4004);
      else if (op === 21 || op === 22 || op === 24) this.worker.postMessage({ op, d });
      else if (op === 11) this.tell("recognize", d.user_ids);
      else if (op === 5) this.deliver(5, { user_id: d.user_id, ssrc: d.ssrc, speaking: (d.speaking & 1) === 1 });
      else if (op === 12 && d.audio_ssrc) {
        this.tell("remote", { userId: d.user_id, ssrc: d.audio_ssrc, kind: "audio" });
        this.link.connection?.setRemoteStream(d.user_id, d.audio_ssrc);
        if (!d.video_ssrc || !ERA.canVideo()) return;
        this.tell("remote", { userId: d.user_id, ssrc: d.video_ssrc, kind: "video" });
        this.link.connection?.setRemoteStream(d.user_id, d.video_ssrc, "video", d.rtx_ssrc);
      }
      else if (op === 13) {
        this.deliver(5, { user_id: d.user_id, ssrc: 0, speaking: false });
        this.link.connection?.removeRemoteStream(d.user_id);
        this.tell("forget", d.user_id);
      }
    }
    send(payload) {
      const { op, d } = JSON.parse(payload);
      if (op === 0) {
        this.tell("identity", { userId: d.user_id, channelId: this.channelId ?? ERA.voiceChannel });
        this.transmit(0, { ...d, video: ERA.canVideo(), max_dave_protocol_version: 1 });
      }
      else if (op === 1) {
        const { video } = this.link.connection ?? {};
        this.transmit(1, {
          ...d,
          codecs: [
            { name: "opus", type: "audio", priority: 1000, payload_type: Number(String(d.data).match(/^a=rtpmap:(\d+) opus\//m)?.[1] ?? OPUS) },
            ...(video ? [{ name: "H264", type: "video", priority: 1000, payload_type: video.payload, rtx_payload_type: video.rtx }] : []),
          ],
        });
      }
      else if (op === 5) {
        this.speaking = !!d.speaking;
        if (this.link.connection) this.link.connection.transmitting = this.speaking;
        if (this.ssrc) this.transmit(5, { speaking: this.speaking ? (this.speakingFlag ?? 1) : 0, delay: d.delay, ssrc: this.ssrc });
      } else if (op === 7) this.native.close(4006);
      else if (op === 12) return;
      else this.transmit(op, d);
    }
  };

  if (NativeAudioContext)
    window.AudioContext = class extends NativeAudioContext {
      constructor(...args) {
        super(...args);
        const resume = () => this.state === "suspended" && this.resume();
        for (const event of ["pointerdown", "keydown"]) window.addEventListener(event, resume, true);
      }
    };

  if (navigator.mediaDevices) {
    const PROMPT_MS = 800;
    const BUSY = "Your browser couldn't start the microphone. Close other apps that are using it, check that it's plugged in, then try again.";
    const errorName = ({ name, message }) => {
      if (name === "NotFoundError") return "DevicesNotFoundError";
      if (name !== "NotAllowedError") return name;
      return /dismissed/i.test(message) ? "PermissionDismissedError" : "PermissionDeniedError";
    };
    const nativeCapture = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
    const capture = (audio) =>
      nativeCapture({ audio }).catch((error) => {
        if (audio === true || ["NotAllowedError", "NotFoundError"].includes(error.name)) throw error;
        return capture(true);
      });
    const startMicrophone = (audio) => {
      const wanted = Object.assign({}, ...(audio?.optional ?? []));
      const started = Date.now();
      return capture({
        echoCancellation: wanted.googEchoCancellation ?? true,
        noiseSuppression: wanted.googNoiseSuppression ?? true,
        autoGainControl: wanted.googAutoGainControl ?? true,
        ...(wanted.sourceId ? { deviceId: { ideal: wanted.sourceId } } : {}),
      }).catch(async (error) => {
        const name = errorName(error);
        await new Promise((resolve) => setTimeout(resolve, Math.max(0, started + PROMPT_MS - Date.now())));
        if (name === error.name) setTimeout(() => alert(BUSY));
        throw { name };
      });
    };
    navigator.getUserMedia = ({ audio }, onStream, onError) => startMicrophone(audio).then(onStream, onError);
    let screen = null;
    const SCREEN_SOUND = { echoCancellation: false, noiseSuppression: false, autoGainControl: false, restrictOwnAudio: true };
    ERA.stopScreen = () => {
      const stream = screen;
      screen = null;
      stream?.getTracks().forEach((x) => x.stop());
      ERA.stage?.hide(ERA.stage.OWN, "screen");
      ERA.casts.unshare();
      if (stream) setTimeout(() => ERA.mediaActions?.setDesktopSource(null));
    };
    ERA.startCamera = () => setTimeout(() => ERA.mediaActions.setVideoEnabled(true));
    ERA.shareScreen = () => {
      if (!ERA.canShareScreen()) return alert("This browser can't share your screen.");
      navigator.mediaDevices.getDisplayMedia({ video: { frameRate: { ideal: VIDEO_SIZE.frameRate } }, audio: SCREEN_SOUND, systemAudio: "include" }).then(
        (stream) => {
          if (!ERA.voiceChannel) return stream.getTracks().forEach((x) => x.stop());
          screen?.getTracks().forEach((x) => x.stop());
          screen = stream;
          stream.getVideoTracks()[0].onended = () => screen === stream && ERA.stopScreen();
          ERA.casts.share(stream);
          ERA.stage?.show(ERA.stage.OWN, "screen", stream.getVideoTracks()[0]);
          ERA.mediaActions?.setDesktopSource(`screen:${stream.id}`);
        },
        (error) => error.name === "NotAllowedError" || alert("Your browser couldn't share your screen. Try again."),
      );
    };
    ERA.screenSource = (id) => {
      if (id === null && screen) ERA.stopScreen();
    };
    const startCamera = (video) => {
      const wanted = Object.assign({}, ...(video.optional ?? []));
      return nativeCapture({
        video: {
          width: { ideal: VIDEO_SIZE.width },
          height: { ideal: VIDEO_SIZE.height },
          frameRate: { ideal: VIDEO_SIZE.frameRate },
          ...(wanted.sourceId ? { deviceId: { ideal: wanted.sourceId } } : {}),
        },
      }).catch((error) => {
        setTimeout(() => {
          ERA.mediaActions?.setVideoEnabled(false);
          alert(error.name === "NotAllowedError" ? "Your browser is blocking the camera. Allow it from the icon left of the address bar, then try again." : "Your browser couldn't start the camera. Close other apps that are using it, check that it's plugged in, then try again.");
        });
        return new MediaStream();
      });
    };
    ERA.openCamera = startCamera;
    navigator.mediaDevices.getUserMedia = async (constraints) => {
      const { audio, video } = constraints ?? {};
      if (!audio?.optional && !video?.optional) return nativeCapture(constraints);
      const microphone = audio?.optional ? await startMicrophone(audio) : audio ? await nativeCapture({ audio }) : new MediaStream();
      const camera = video?.optional ? await startCamera(video) : new MediaStream();
      return new MediaStream([...microphone.getTracks(), ...camera.getTracks()]);
    };
    MediaStreamTrack.getSources = (callback) =>
      navigator.mediaDevices.enumerateDevices().then(
        (devices) => callback(devices.filter((x) => x.kind === "audioinput").map((x) => ({ id: x.deviceId, kind: "audio", label: x.label }))),
        () => callback([]),
      );
  }
})();
