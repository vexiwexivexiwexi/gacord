(() => {
  const ORBS = "discord_orb";
  const payable = (value) => {
    if (Array.isArray(value)) return value.map(payable);
    if (!value || typeof value !== "object") return value;
    return Object.fromEntries(Object.entries(value).map(([key, x]) => [key, payable(key === "prices" && Array.isArray(x) ? x.filter((price) => price.currency !== ORBS) : x)]));
  };

  window.ERA.installLateClient({
    routes: [[/^\/(?:collectibles-|shop|store|users\/@me\/collectibles)/, { receive: payable }]],
  });
})();
