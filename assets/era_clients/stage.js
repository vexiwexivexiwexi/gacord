(() => {
  const ERA = window.ERA;
  const SVG = "http://www.w3.org/2000/svg";
  const OWN = "me";
  const ICONS = {
    camera: "M3 6h11a1 1 0 0 1 1 1v3l5-3v10l-5-3v3a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1z",
    screen: "M3 4h18v12h-7v2h3v2H7v-2h3v-2H3zm2 2v8h14V6z",
    larger: "M4 4h6v2H6v4H4zm10 0h6v6h-2V6h-4zM4 14h2v4h4v2H4zm14 0h2v6h-6v-2h4z",
  };
  const LABELS = { camera: ["Turn On Camera", "Turn Off Camera"], screen: ["Share Your Screen", "Stop Sharing Your Screen"] };
  const people = (ERA.people = new Map());
  const tiles = new Map();
  const cameras = new Map();
  const stages = new Set();
  const controls = new Set();
  let collapsed = false;
  let focused = null;

  const el = (tag, props, ...children) => {
    const node = Object.assign(document.createElement(tag), props);
    node.append(...children);
    return node;
  };
  const icon = (name) => {
    const svg = document.createElementNS(SVG, "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    const path = document.createElementNS(SVG, "path");
    path.setAttribute("d", ICONS[name]);
    path.setAttribute("fill", "currentColor");
    svg.append(path);
    return svg;
  };
  const elementOf = (target) => target?.getDOMNode?.() ?? target;
  const inCall = () => !ERA.nativeCalls || Boolean(ERA.voiceGuild);
  const isShown = ({ kind, userId }) => kind === "screen" || userId === OWN || cameras.get(userId) === ERA.voiceChannel;
  const label = ({ userId, kind }) => {
    const name = userId === OWN ? "You" : (people.get(userId) ?? "Someone");
    return kind === "screen" ? (userId === OWN ? "Your screen" : `${name}'s screen`) : name;
  };

  const createTile = (key, tile) => {
    const video = el("video", { autoplay: true, playsInline: true, muted: true });
    const name = el("span", { className: "era-tile-name" });
    const larger = el("button", { type: "button", className: "era-tile-full", title: "Full Screen" }, icon("larger"));
    const node = el("div", { className: `era-tile ${tile.kind}${tile.userId === OWN && tile.kind === "camera" ? " mirrored" : ""}` }, video, name, larger);
    node.onclick = () => {
      focused = focused === key ? null : key;
      draw();
    };
    larger.onclick = (event) => {
      event.stopPropagation();
      if (document.fullscreenElement) document.exitFullscreen();
      else node.requestFullscreen().catch(() => {});
    };
    return Object.assign(tile, { node, video, name });
  };
  const fill = (tile) => {
    if (tile.video.srcObject?.getTracks()[0] !== tile.track) tile.video.srcObject = new MediaStream([tile.track]);
    if (tile.video.paused) tile.video.play().catch(() => {});
    tile.name.textContent = label(tile);
  };
  const drawStage = (stage) => {
    const shown = inCall() ? [...tiles].filter(([, tile]) => isShown(tile)) : [];
    stage.hidden = !shown.length;
    if (focused && !shown.some(([key]) => key === focused)) focused = null;
    const nodes = collapsed
      ? []
      : shown.map(([key, tile]) => {
          if (!tile.node) createTile(key, tile);
          tile.node.classList.toggle("focused", key === focused);
          return tile.node;
        });
    const [toggle, grid] = stage.children;
    toggle.textContent = collapsed ? `Show video (${shown.length})` : "Hide video";
    grid.classList.toggle("has-focus", Boolean(focused));
    grid.style.setProperty("--columns", Math.ceil(Math.sqrt(nodes.length || 1)));
    if (nodes.length !== grid.children.length || nodes.some((node, i) => grid.children[i] !== node)) grid.replaceChildren(...nodes);
    if (!collapsed) for (const [, tile] of shown) fill(tile);
  };
  const drawControls = (node) => {
    node.hidden = !ERA.canVideo();
    for (const button of node.children) {
      const active = tiles.has(`${button.dataset.kind}:${OWN}`);
      button.classList.toggle("active", active);
      button.title = LABELS[button.dataset.kind][Number(active)];
      button.setAttribute("aria-label", button.title);
      if (button.dataset.kind === "screen") button.hidden = !ERA.canShareScreen();
    }
  };
  const draw = () => {
    for (const [nodes, paint] of [
      [stages, drawStage],
      [controls, drawControls],
    ])
      for (const node of nodes) node.isConnected ? paint(node) : nodes.delete(node);
  };
  const place = (nodes, build) => (target) => {
    const node = elementOf(target);
    if (!node) return;
    if (!node.childElementCount) build(node);
    nodes.add(node);
    setTimeout(draw);
  };

  ERA.stage = {
    OWN,
    show(userId, kind, track) {
      if (!track) return ERA.stage.hide(userId, kind);
      const key = `${kind}:${userId}`;
      const tile = tiles.get(key);
      if (tile) tile.track = track;
      else tiles.set(key, { userId, kind, track });
      draw();
    },
    hide(userId, kind) {
      const tile = tiles.get(`${kind}:${userId}`);
      if (!tile) return;
      if (tile.node?.contains(document.fullscreenElement)) document.exitFullscreen();
      if (tile.video) tile.video.srcObject = null;
      tiles.delete(`${kind}:${userId}`);
      draw();
    },
    update(states) {
      for (const { user_id, channel_id, self_video } of states) self_video && channel_id ? cameras.set(user_id, channel_id) : cameras.delete(user_id);
      draw();
    },
    reset() {
      cameras.clear();
      draw();
    },
  };

  let camera = null;
  let opening = false;
  const setCamera = (track) => {
    if (camera !== track) camera?.stop();
    camera = track;
    if (track) track.onended = () => camera === track && setCamera(null);
    ERA.call.connection?.showPicture(track);
    ERA.announceVideo?.();
  };
  ERA.cameraTrack = () => camera;
  ERA.stopCamera = () => camera && setCamera(null);
  ERA.toggleCamera = async () => {
    if (ERA.mediaActions) return ERA.mediaActions.setVideoEnabled(!tiles.has(`camera:${OWN}`));
    if (camera) return setCamera(null);
    if (opening) return;
    opening = true;
    const [track] = (await ERA.openCamera({})).getVideoTracks();
    opening = false;
    if (!track) return;
    if (!ERA.voiceChannel) return track.stop();
    setCamera(track);
  };
  const toggleScreen = () => (tiles.has(`screen:${OWN}`) ? ERA.stopScreen() : ERA.shareScreen());

  ERA.videoStage = () =>
    ERA.createElement("div", {
      key: "era-stage",
      className: "era-stage",
      ref: place(stages, (node) => {
        const toggle = el("button", { type: "button", className: "era-stage-toggle" });
        toggle.onclick = () => {
          collapsed = !collapsed;
          draw();
        };
        node.hidden = true;
        node.append(toggle, el("div", { className: "era-tiles" }));
      }),
    });
  ERA.callControls = () =>
    ERA.createElement("div", {
      key: "era-call-controls",
      className: "era-call-controls",
      ref: place(controls, (node) => {
        for (const [kind, action] of [
          ["camera", ERA.toggleCamera],
          ["screen", toggleScreen],
        ]) {
          const button = el("button", { type: "button", onclick: action }, icon(kind));
          button.dataset.kind = kind;
          node.append(button);
        }
      }),
    });

  document.head.append(
    el("style", {
      textContent: `
.era-stage{position:relative;flex:none;background:#1e2124;padding:8px;box-sizing:border-box}
.era-stage[hidden],.era-call-controls[hidden],.era-call-controls button[hidden]{display:none!important}
.era-stage-toggle{position:absolute;top:14px;right:14px;z-index:2;padding:4px 10px;border:0;border-radius:3px;background:rgba(0,0,0,.6);color:#fff;font-family:inherit;font-size:12px;line-height:16px;cursor:pointer}
.era-tiles{display:grid;grid-template-columns:repeat(var(--columns,1),minmax(0,1fr));gap:8px;height:42vh;min-height:160px;grid-auto-rows:minmax(0,1fr)}
.era-tiles:empty{height:28px;min-height:0}
.era-tiles.has-focus{grid-template-columns:minmax(0,1fr)}
.era-tiles.has-focus .era-tile:not(.focused){display:none}
.era-tile{position:relative;overflow:hidden;border-radius:4px;background:#000;cursor:pointer}
.era-tile video{position:absolute;top:0;left:0;width:100%;height:100%;object-fit:contain}
.era-tile.mirrored video{transform:scaleX(-1)}
.era-tile-name{position:absolute;left:8px;bottom:8px;max-width:70%;padding:3px 8px;border-radius:3px;background:rgba(0,0,0,.6);color:#fff;font-size:12px;line-height:16px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.era-tile-full{position:absolute;right:8px;bottom:8px;width:26px;height:26px;padding:4px;border:0;border-radius:3px;background:rgba(0,0,0,.6);color:#fff;cursor:pointer;opacity:0}
.era-tile:hover .era-tile-full,.era-tile-full:focus{opacity:1}
.era-call-controls{display:flex;flex:none;align-items:center}
.btn-group>.era-call-controls{float:left}
#voice-connection .voice-connection-inner{min-width:0;overflow:hidden;white-space:nowrap}
.era-call-controls button{display:flex;align-items:center;justify-content:center;width:20px;height:32px;padding:0;border:0;background:none;color:#8a8e94;cursor:pointer}
.era-call-controls button:hover{color:#fff}
.era-call-controls button.active{color:#43b581}
.era-call-controls svg{width:18px;height:18px}
.era-tile-full svg{width:18px;height:18px}`,
    }),
  );
})();
