(() => {
  const ERA = window.ERA;
  const API = `${location.origin}/api/v9`;
  const FRAME = 3;
  const FRESH_MS = 15000;
  const decorations = new Map();
  const frames = new Map();
  const products = new Map();
  const media = (path) => `${location.protocol}//${ERA.cdnHost}${path}`;
  const idOf = (who) => (typeof who === "string" ? who.match(/#u=(\d+)$/)?.[1] : who?.id);

  const paint = (id) => {
    const src = decorations.get(id);
    for (const node of document.querySelectorAll(`img.era-decoration[data-user="${id}"]`)) src ? node.setAttribute("src", src) : node.removeAttribute("src");
  };
  const wear = (id, data) => {
    const src = data?.asset && media(`/avatar-decoration-presets/${encodeURIComponent(data.asset)}.png?size=96&passthrough=true`);
    if (decorations.get(id) === (src || undefined)) return;
    src ? decorations.set(id, src) : decorations.delete(id);
    paint(id);
  };
  ERA.learnCosmetics = (value) => {
    if (!value || typeof value !== "object") return;
    if (!Array.isArray(value) && value.id && value.username) ERA.people?.set(String(value.id), value.username);
    if (!Array.isArray(value) && value.id && value.avatar_decoration_data !== undefined && !value.guild_id) wear(String(value.id), value.avatar_decoration_data);
    for (const x of Object.values(value)) ERA.learnCosmetics(x);
  };

  ERA.worn = (url, id) => (url && id ? `${url}#u=${id}` : url);
  ERA.decoration = (who) => {
    const id = idOf(who);
    if (!id) return null;
    return ERA.createElement("img", { key: `decoration-${id}`, className: "era-decoration", src: decorations.get(id), "data-user": id, alt: "", "aria-hidden": true });
  };
  ERA.adorned = (render, src) => (props) => render({ ...props, children: [ERA.createElement("span", { key: "avatar", style: { display: "contents" } }, props.children), ERA.decoration(src)] });

  const component = (render) => {
    class Component {
      constructor(props) {
        this.props = props;
      }
      render() {
        return render(this.props);
      }
    }
    Component.prototype.isReactComponent = {};
    return Component;
  };

  ERA.AvatarImage = component((props) => [
    ERA.createElement("img", { ...props, key: "avatar" }),
    ERA.createElement("span", { key: "decoration", className: `${props.className ?? ""} era-decoration-box` }, ERA.decoration(props.src)),
  ]);

  const token = () => {
    try {
      return ERA.token || JSON.parse(window.localStorage.getItem("token"));
    } catch {
      return null;
    }
  };
  const get = async (path) => {
    const reply = await window.fetch(`${API}${path}`, { headers: { authorization: token() } });
    if (!reply.ok) throw new Error(`${path} answered ${reply.status}`);
    return reply.json();
  };
  const product = (sku) => {
    if (!products.has(sku)) {
      const loading = get(`/collectibles-products/${sku}`).then((value) => value.items?.find((x) => x.type === FRAME) ?? null);
      loading.catch(() => products.delete(sku));
      products.set(sku, loading);
    }
    return products.get(sku);
  };
  const frameOf = (id) => {
    const known = frames.get(id);
    if (known && Date.now() - known.at < FRESH_MS) return known.loading;
    const loading = get(`/users/${id}/profile?with_mutual_guilds=false`).then(async ({ user_profile }) => {
      const sku = user_profile?.collectibles?.find((x) => x.type === FRAME)?.sku_id;
      const item = sku && (await product(sku));
      return item ? { sku, item } : null;
    });
    loading.catch(() => frames.delete(id));
    frames.set(id, { at: Date.now(), loading });
    return loading;
  };

  ERA.frameLayers = ({ sku, item }) => {
    const across = item.inner_width + 2 * item.overflow_horizontal;
    return item.layers
      .filter((x) => !x.responsive)
      .map((x) => {
        const image = media(`/media/v1/collectibles-shop/${sku}/${x.id}/static`);
        const style = { zIndex: x.order === "back" ? "-1" : "4" };
        if (x.type === "staple") {
          const bottom = x.anchor === "bottom";
          style[bottom ? "bottom" : "top"] = "0";
          style[bottom ? "marginBottom" : "marginTop"] = `${(-100 * (bottom ? item.overflow_bottom : item.overflow_top)) / across}%`;
          return { type: x.type, image, style };
        }
        return { type: x.type, style: { ...style, top: "0", height: "100%", background: `url("${image}") ${x.anchor || "top"} / 100% auto ${x.type === "border" ? "repeat-y" : "no-repeat"}` } };
      });
  };
  const PANEL = /userPanelOuter|user-profile-sidebar/;
  const draw = (mounted, id) => {
    const node = mounted?.getDOMNode?.() ?? mounted;
    if (!node) return;
    frameOf(id)
      .then((frame) => {
        const shown = frame?.sku ?? "";
        if (!node.isConnected || node.dataset.sku === shown) return;
        node.dataset.sku = shown;
        node.replaceChildren();
        const card = node.parentElement;
        const inset = Boolean(frame) && card.classList.contains("era-panel");
        Object.assign(card.style, { width: "", padding: "" });
        if (!frame) return;
        const { inner_width: inner, overflow_horizontal: side, overflow_top: above, overflow_bottom: below } = frame.item;
        if (inset) {
          const width = card.offsetWidth;
          const [top, edge, bottom] = [above, side, below].map((x) => Math.round((x * width) / (inner + 2 * side)));
          Object.assign(card.style, { width: `${width}px`, padding: `${top}px ${edge}px ${bottom}px` });
          Object.assign(node.style, { left: "0", width: "100%", top: `${top}px`, height: `calc(100% - ${top + bottom}px)` });
        } else Object.assign(node.style, { left: `${(-100 * side) / inner}%`, width: `${100 + (200 * side) / inner}%`, top: "", height: "" });
        for (const { image, style } of ERA.frameLayers(frame)) {
          const layer = document.createElement(image ? "img" : "div");
          if (image) Object.assign(layer, { src: image, alt: "" });
          layer.className = "era-frame-layer";
          Object.assign(layer.style, style);
          node.append(layer);
        }
      })
      .catch((error) => console.error(`[era ${ERA.year}] couldn't load a profile frame`, error));
  };

  ERA.Framed = component(({ eraType = "div", eraUser, eraRef, ...props }) => {
    const id = idOf(eraUser);
    const card = ERA.createElement(eraType, { ...props, key: "card", ...(eraRef && { ref: eraRef }) });
    const frame = id && ERA.createElement("div", { key: `frame-${id}`, className: "era-frame", "aria-hidden": true, ref: (node) => draw(node, id) });
    return ERA.createElement("div", { className: PANEL.test(props.className) ? "era-framed era-panel" : "era-framed" }, card, frame || null);
  });

  document.head.append(
    Object.assign(document.createElement("style"), {
      textContent: `
:where(:has(> .era-decoration)){position:relative}
.era-decoration{position:absolute!important;top:-10%!important;left:-10%!important;width:120%!important;height:120%!important;max-width:none!important;margin:0!important;border:0!important;border-radius:0!important;background:none!important;pointer-events:none;z-index:1}
.era-decoration:not([src]){display:none!important}
.era-decoration-box{overflow:visible!important;border-radius:0!important;background:none!important;pointer-events:none!important}
.era-framed{position:relative;z-index:0;display:flex;flex-direction:column;max-width:100%;max-height:inherit;pointer-events:auto}
:is([class*="fullscreenOnMobile"],[class*="clickTrapContainer"]):has(.era-frame>.era-frame-layer){overflow:visible!important}
.era-panel{box-sizing:border-box;height:100%}
.era-panel>:first-child{flex:1 1 auto;width:100%!important;min-height:0}
.era-frame{position:absolute;top:0;height:100%;pointer-events:none}
.era-frame-layer{position:absolute;left:0;width:100%;max-width:none;pointer-events:none}`,
    }),
  );
})();
