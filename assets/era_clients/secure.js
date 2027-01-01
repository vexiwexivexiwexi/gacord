window.ERA.installSecureCalls = () => {
  const ERA = window.ERA;
  const SEQUENCED = 8;
  const PICTURE = { rid: "100", quality: 100, max_bitrate: 2500000, max_framerate: 30, max_resolution: { type: "fixed", width: 1280, height: 720 } };
  const NativeWebSocket = window.WebSocket;
  const NativeConnection = window.RTCPeerConnection;
  const scripted = typeof RTCRtpScriptTransform === "function";
  const hosts = new Set();
  const streams = new Map();
  let starting = null;

  const h264 = ({ codecs }) => codecs.filter(({ mimeType, sdpFmtpLine = "" }) => mimeType === "video/H264" && /packetization-mode=1/.test(sdpFmtpLine) && /profile-level-id=42e01f/i.test(sdpFmtpLine));

  ERA.calls = {
    expect(endpoint) {
      if (endpoint) hosts.add(new URL(`https://${endpoint}`).host);
    },
    expectStream({ rtc_server_id, rtc_channel_id }) {
      if (rtc_server_id) streams.set(rtc_server_id, rtc_channel_id);
    },
    has: (url) => hosts.has(new URL(String(url).replace(/^ws:/, "wss:")).host),
    open: (url) => new SecureSocket(url),
  };

  class SecureSocket {
    constructor(url) {
      const target = new URL(url);
      if (location.protocol === "http:") target.protocol = "ws:";
      this.url = url;
      this.sequenced = Number(target.searchParams.get("v")) >= SEQUENCED;
      this.native = new NativeWebSocket(target);
      this.native.binaryType = "arraybuffer";
      this.worker = new Worker(`/era/voice/worker.js#${encodeURIComponent(JSON.stringify(ERA.voice))}`);
      this.worker.onmessage = ({ data }) => {
        if (data.failed) this.native.close(4005);
        else if (data.body) this.transmitBinary(data.op, data.body);
        else if (data.op) this.transmit(data.op, data.d);
      };
      this.worker.onerror = () => this.native.close(4005);
      this.native.onopen = () => this.onopen?.({ type: "open" });
      this.native.onerror = () => {};
      this.native.onclose = (event) => {
        this.worker.terminate();
        this.onclose?.(event);
      };
      this.native.onmessage = ({ data }) => {
        if (typeof data === "string") return this.receive(JSON.parse(data), data);
        const bytes = new Uint8Array(data, this.sequenced ? 2 : 0);
        this.worker.postMessage({ op: bytes[0], d: bytes.slice(1) });
      };
    }
    get readyState() {
      return this.native.readyState;
    }
    get bufferedAmount() {
      return this.native.bufferedAmount;
    }
    close(...args) {
      this.native.close(...args);
    }
    tell(type, value) {
      this.worker.postMessage({ type, value });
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
    deliver(data) {
      starting = this;
      try {
        this.onmessage?.({ data });
      } finally {
        starting = null;
      }
    }
    receive({ op, d, seq }, data) {
      if (op === 4) {
        if (d.dave_protocol_version !== 1) return this.native.close(4004);
        this.worker.postMessage({ op, d: null });
        return this.deliver(JSON.stringify({ op, seq, d: { ...d, dave_protocol_version: 0 } }));
      }
      if (op === 21 && d.protocol_version !== 1) return this.native.close(4004);
      if (op === 21 || op === 22 || op === 24) return this.worker.postMessage({ op, d });
      if (op === 11) this.tell("recognize", d.user_ids);
      else if (op === 12 && d.audio_ssrc) {
        this.tell("remote", { userId: d.user_id, ssrc: d.audio_ssrc, kind: "audio" });
        if (d.video_ssrc) this.tell("remote", { userId: d.user_id, ssrc: d.video_ssrc, kind: "video" });
      } else if (op === 13) this.tell("forget", d.user_id);
      this.deliver(data);
    }
    publish(d) {
      const audio = d.audio_ssrc || this.connection?.audioSsrc() || this.published?.audio_ssrc || 0;
      const retry = d.rtx_ssrc || this.connection?.retrySsrc(d.video_ssrc) || 0;
      const picture = { ...PICTURE, type: "video", ssrc: d.video_ssrc };
      const streams = (d.streams ?? (d.video_ssrc ? [picture] : [])).map((x) => ({ ...x, active: x.active ?? !!x.ssrc, rtx_ssrc: x.rtx_ssrc || (x.ssrc ? retry : 0) }));
      this.published = { ...d, audio_ssrc: audio, rtx_ssrc: retry, streams };
      this.tell("localSsrc", { audio, video: d.video_ssrc ?? 0 });
      this.transmit(12, this.published);
    }
    send(payload) {
      const { op, d } = JSON.parse(payload);
      if (op === 0) {
        this.tell("identity", { userId: d.user_id, channelId: streams.get(d.server_id) ?? ERA.voiceChannel });
        return this.transmit(op, { ...d, max_dave_protocol_version: 1 });
      }
      if (op === 12) return this.publish(d);
      if (op === 1 && !/a=fingerprint:/.test(d.data)) {
        const fingerprint = this.connection?.localDescription?.sdp.match(/^a=fingerprint:.*$/m)?.[0].trim();
        return this.transmit(op, { ...d, sdp: undefined, data: `${d.data}\n${fingerprint}` });
      }
      if (op === 5) {
        if (d.ssrc && d.ssrc !== this.published?.audio_ssrc) this.publish({ video_ssrc: 0, rtx_ssrc: 0, ...this.published, audio_ssrc: d.ssrc });
        return this.transmit(op, { ...d, speaking: Number(d.speaking) });
      }
      this.native.send(payload);
    }
  }
  Object.assign(SecureSocket.prototype, { CONNECTING: 0, OPEN: 1, CLOSING: 2, CLOSED: 3 });

  if (NativeConnection)
    window.RTCPeerConnection = class extends NativeConnection {
      constructor(options, ...rest) {
        const socket = starting;
        const { sdpSemantics, ...supported } = options ?? {};
        super(socket && !scripted ? { ...supported, encodedInsertableStreams: true } : supported, ...rest);
        this.secureSocket = socket;
        if (!socket) return;
        socket.connection = this;
        const announce = () => {
          const ssrc = this.signalingState === "stable" && this.audioSsrc();
          if (ssrc && ssrc !== socket.published?.audio_ssrc) socket.publish({ video_ssrc: 0, rtx_ssrc: 0, ...socket.published, audio_ssrc: ssrc });
        };
        this.addEventListener("signalingstatechange", announce);
        this.addEventListener("connectionstatechange", announce);
      }
      audioSsrc() {
        const sending = this.getTransceivers().find((x) => x.receiver.track.kind === "audio" && x.currentDirection?.startsWith("send"));
        const section = sending && this.localDescription?.sdp.split(/^m=/m).find((x) => x.match(/^a=mid:(\S+)/m)?.[1] === sending.mid);
        return Number(section?.match(/^a=ssrc:(\d+)/m)?.[1] ?? 0);
      }
      retrySsrc(ssrc) {
        return Number((ssrc && this.localDescription?.sdp.match(new RegExp(`^a=ssrc-group:FID ${ssrc} (\\d+)`, "m"))?.[1]) || 0);
      }
      addTransceiver(track, ...rest) {
        const transceiver = super.addTransceiver(track, ...rest);
        if (!this.secureSocket) return transceiver;
        const { kind } = transceiver.receiver.track;
        if (kind === "video") {
          const capabilities = RTCRtpReceiver.getCapabilities("video");
          transceiver.setCodecPreferences([...h264(capabilities), ...capabilities.codecs.filter((x) => x.mimeType === "video/rtx")]);
        }
        this.secure(transceiver.sender, "send", kind);
        this.secure(transceiver.receiver, "receive", kind);
        return transceiver;
      }
      secure(endpoint, direction, kind) {
        const { worker } = this.secureSocket;
        if (scripted) endpoint.transform = new RTCRtpScriptTransform(worker, { direction, kind });
        else {
          const { readable, writable } = endpoint.createEncodedStreams();
          worker.postMessage({ type: "transform", value: { direction, kind, readable, writable } }, [readable, writable]);
        }
      }
    };
};
