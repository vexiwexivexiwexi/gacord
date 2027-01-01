(() => {
  const ERA = window.ERA;
  const REACT = 1;
  const stroke = (color) => ({ fill: "none", stroke: color, strokeWidth: 2, strokeLinecap: "round", strokeLinejoin: "round" });
  const solid = (color) => ({ fill: color });
  const ICONS = [
    { chunk: 0, module: 1264, size: 16, paint: solid, paths: ["M5 7V5a3 3 0 0 1 6 0v2h1v6H4V7zm1.5 0h3V5a1.5 1.5 0 0 0-3 0z"] },
    { chunk: 1, module: 1258, size: 24, paint: stroke, paths: ["M7 10l5 5 5-5"], turns: true },
    { chunk: 4, module: 1269, size: 16, paint: solid, paths: ["M1 3h14v10H1zm1.5 1.5v7h11v-7z", "M8 6h4v4H8z"] },
    { chunk: 5, module: 1268, size: 16, paint: solid, paths: ["M1 3h14v10H1zm1.5 1.5v7h11v-7z", "M2.6 14.6l11-13 1 .9-11 13z"] },
    { chunk: 6, module: 1267, size: 24, paint: solid, paths: ["M12 4a2 2 0 1 1 0 4 2 2 0 0 1 0-4zm0 6a2 2 0 1 1 0 4 2 2 0 0 1 0-4zm0 6a2 2 0 1 1 0 4 2 2 0 0 1 0-4z"] },
    { chunk: 7, module: 1266, size: 18, paint: solid, paths: ["M9 1a8 8 0 1 1 0 16A8 8 0 0 1 9 1zM4.3 5.7a5.7 5.7 0 0 0 8 8zm1.4-1.4l8 8a5.7 5.7 0 0 0-8-8z"] },
    { chunk: 8, module: 1265, size: 30, paint: solid, paths: ["M11 6a4 4 0 1 1 0 8 4 4 0 0 1 0-8zM3 23c0-4 3.6-6.5 8-6.5s8 2.5 8 6.5v1H3z", "M20 7a3.5 3.5 0 1 1 0 7 3.5 3.5 0 0 1 0-7zM21 24v-1c0-2.6-1.1-4.7-2.800-6.2.6-.2 1.2-.3 1.800-.3 4 0 7 2.2 7 5.7V24z"] },
    { chunk: 11, module: 1261, size: 24, paint: stroke, paths: ["M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5"] },
    { chunk: 12, module: 1260, size: 24, paint: stroke, paths: ["M9 4v5H4M20 9h-5V4M15 20v-5h5M4 15h5v5"] },
    { chunk: 14, module: 1257, size: 16, paint: solid, paths: ["M10.5 1.9a2.5 2.5 0 0 1 3.6 3.6l-1.7 1.7.7.7-1.2 1.2-5-5L8.1 2.9l.7.7zM6.9 6.1l3 3-5 5L2 15l-1-1 .9-2.9z"] },
  ];

  ERA.addIcons = (register) =>
    register(
      ICONS.map((x) => x.chunk),
      Object.fromEntries(
        ICONS.map(({ module: id, size, paint, paths, turns }) => [
          id,
          (module, exports, load) => {
            const React = load(REACT);
            module.exports = ({ className, foreground, color = "currentColor", width = size, height = size, expanded }) =>
              React.createElement(
                "svg",
                { className, width, height, viewBox: `0 0 ${size} ${size}`, style: turns ? { transition: "transform .2s", transform: expanded ? "none" : "rotate(-90deg)" } : undefined },
                paths.map((d) => React.createElement("path", { key: d, className: foreground, d, fillRule: "evenodd", ...paint(color) })),
              );
          },
        ]),
      ),
    );

  localStorage.hideNag ||= "true";
  Object.assign(ERA, { video: true, nativeCalls: true });
  ERA.installModernClient({ knownBits: 0x7ff7fcffn, nativeMessages: 7, routes: [[/^\/users\/@me\/games\/start$/, { skip: true }]] });
})();
