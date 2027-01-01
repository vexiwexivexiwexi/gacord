(() => {
  const NOTICE_ID = "fc-non-affiliation";
  const AUTH_PAGES = /^\/(?:login|register|invite|gift|template)(?:\/|$)/;
  const name = () => window.GLOBAL_ENV?.INSTANCE_NAME || "This instance";

  const style = document.createElement("style");
  style.textContent = `
#${NOTICE_ID} {
    margin: 16px 0 0;
    font-size: 12px;
    line-height: 16px;
    text-align: center;
    color: var(--text-muted, #949ba4);
}
`;
  document.documentElement.append(style);

  const place = () => {
    if (!AUTH_PAGES.test(location.pathname)) return;
    const form = document.querySelector('input[type="password"]')?.closest("form");
    if (!form || form.querySelector(`#${NOTICE_ID}`)) return;
    form.append(
      Object.assign(document.createElement("p"), {
        id: NOTICE_ID,
        textContent: `${name()} is an independent service and isn't affiliated with Discord.`,
      }),
    );
  };

  let queued = false;
  new MutationObserver(() => {
    if (queued || document.getElementById(NOTICE_ID)) return;
    queued = true;
    requestAnimationFrame(() => {
      queued = false;
      place();
    });
  }).observe(document.documentElement, { childList: true, subtree: true });
})();
