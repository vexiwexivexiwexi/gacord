(() => {
    if (window.top !== window || location.origin !== "__ORIGIN__" || window.InstanceDesktop) return;
    const EDGE = 5;
    const BAR = 32;
    const post = (kind, value) => window.ipc.postMessage(JSON.stringify({ kind, value }));
    const links = new Set();

    window.InstanceDesktop = Object.freeze({
        version: "__VERSION__",
        receive(message) {
            links.forEach((link) => link.onmessage?.({ data: message }));
        },
        games() {
            const link = {
                close() {
                    if (!links.delete(link)) return;
                    if (!links.size) post("games", false);
                    link.onclose?.();
                },
            };
            links.add(link);
            setTimeout(() => {
                if (!links.has(link)) return;
                link.onopen?.();
                post("games", true);
            }, 0);
            return link;
        },
    });

    const edge = (event) => {
        if (document.documentElement.dataset.maximized === "true") return "";
        const y = event.clientY < EDGE && ownBar ? "n" : event.clientY >= innerHeight - EDGE ? "s" : "";
        const x = event.clientX < EDGE ? "w" : event.clientX >= innerWidth - EDGE ? "e" : "";
        return y + x;
    };
    const CURSORS = { n: "ns", s: "ns", e: "ew", w: "ew", ne: "nesw", sw: "nesw", nw: "nwse", se: "nwse" };
    const INTERACTIVE = "a,button,input,textarea,select,video,[role=button],[role=link],[role=tab],[role=menuitem],[role=textbox],[contenteditable=true],[draggable=true]";
    let ownBar = false;

    addEventListener(
        "mousemove",
        (event) => {
            const side = edge(event);
            document.documentElement.style.cursor = side ? `${CURSORS[side]}-resize` : "";
        },
        true,
    );
    addEventListener(
        "mousedown",
        (event) => {
            if (event.button !== 0) return;
            const side = edge(event);
            const onBar = ownBar && event.clientY < BAR && !event.target.closest?.(INTERACTIVE);
            if (!side && !onBar) return;
            event.preventDefault();
            if (side) post("resize", side);
            else post(event.detail === 2 ? "maximize" : "drag");
        },
        true,
    );

    const start = () => {
        ownBar = !window.ERA;
        post("bar", ownBar ? "page" : "strip");
        if (ownBar) {
            const style = document.createElement("style");
            style.textContent = `
        #desktop-buttons{position:fixed;top:0;right:0;height:${BAR}px;display:flex;z-index:2147483000;color:var(--interactive-normal,#b5bac1)}
        #desktop-buttons button{all:unset;width:28px;height:${BAR}px;display:grid;place-items:center;color:inherit}
        #desktop-buttons button:hover{background:rgba(128,132,142,.25);color:var(--interactive-hover,#dbdee1)}
        #desktop-buttons button:last-child:hover{background:#da373c;color:#fff}
        [class*="trailing_"][class*="trailing_"]:is([class^="bar_"] > *,[class*=" bar_"] > *,[class*="bar_"] > *){margin-right:84px}
      `;
            document.head.append(style);
            const bar = document.createElement("div");
            bar.id = "desktop-buttons";
            const icon = (path) => `<svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" aria-hidden="true"><path d="${path}"/></svg>`;
            for (const [kind, label, path] of [
                ["minimize", "Minimize", "M1 6.5h10"],
                ["maximize", "Maximize", "M1.5 1.5h9v9h-9z"],
                ["close", "Close", "M1.5 1.5l9 9M10.5 1.5l-9 9"],
            ]) {
                const button = document.createElement("button");
                button.type = "button";
                button.setAttribute("aria-label", label);
                button.innerHTML = icon(path);
                button.addEventListener("click", () => post(kind));
                bar.append(button);
            }
            document.documentElement.append(bar);
        }
        let shown;
        const title = () => {
            if (document.title === shown) return;
            shown = document.title;
            post("title", shown);
        };
        new MutationObserver(title).observe(document.head, { childList: true, subtree: true, characterData: true });
        title();
        addEventListener("contextmenu", (event) => event.target.closest?.("input,textarea,[contenteditable=true]") || event.preventDefault());
    };
    if (document.readyState === "loading") addEventListener("DOMContentLoaded", start, { once: true });
    else start();
})();
