(() => {
  const parentWindow = window.parent === window ? null : window.parent;
  const tell = (type, data) => parentWindow?.postMessage({ source: "last-meadow", type, ...data }, location.origin);
  const close = () => (parentWindow ? tell("close") : location.assign("/app"));

  const APP_MODULES = [323874, 14289, 35956, 142703, 627968, 140595, 64700, 507240, 284009, 999212, 242120, 716680, 908379, 46460, 557042, 8917];

  const start = async (r) => {
    for (const id of APP_MODULES) r(id);
    const { jsx, jsxs } = r(627968);
    const Game = r(782915).A;
    const Modals = r(638495).b;
    const { Yf: LayerProvider, C8: LayerContainer } = r(750506);
    const Confetti = r(681582).l;
    r(21947).A.initialize();
    r(73153).h.subscribe("LOCAL_ACTIVITY_UPDATE", ({ socketId, activity }) => socketId === "gorilla-game" && tell("activity", { activity: activity ?? null }));
    r(251358).QL();

    const App = () => jsx(LayerProvider, { children: jsxs(Confetti, { children: [jsx(Game, { onClose: close }), jsx(Modals, {}), jsx(LayerContainer, {})] }) });
    const root = r(507240).createRoot(document.getElementById("app-mount"));
    root.render(jsx(r(975616).e, { children: jsx(r(772432).A, { children: jsx(r(397927).WaV, { children: jsx(App, {}) }) }) }));
    tell("ready");
  };
  window.LAST_MEADOW_START = start;
})();
