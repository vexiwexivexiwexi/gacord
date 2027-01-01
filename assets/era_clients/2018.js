(() => {
  const ERA = window.ERA;
  const { host } = location;

  Object.assign(window.GLOBAL_ENV, {
    API_ENDPOINT: `//${host}/api`,
    WEBAPP_ENDPOINT: `//${host}`,
    CDN_HOST: ERA.cdnHost,
    ASSET_ENDPOINT: `//${host}`,
    WIDGET_ENDPOINT: `//${host}/widget`,
    INVITE_HOST: `${host}/invite`,
    GIFT_CODE_HOST: `${host}/gifts`,
    MARKETING_ENDPOINT: `//${host}`,
    NETWORKING_ENDPOINT: `//${host}/era/none`,
    RELEASE_CHANNEL: "stable",
    BRAINTREE_KEY: "",
    STRIPE_KEY: "",
  });

  for (const notice of ["hideTermsOfServiceUpdateOct2018", "hideNag", "hideConnectFacebook", "hidePremiumPromo", "hideMFASMSNotice", "hideGDPRPrivacyUpdate"]) localStorage[notice] ||= "true";

  ERA.video = true;

  const GIF_PICKER = 4053686765;
  const TURNED_ON = 2;
  const experiments = [[GIF_PICKER, 0, TURNED_ON]];

  const gifQuery = (params) => {
    params.delete("provider");
    params.set("media_format", "mp4");
    return `?${params}`;
  };

  ERA.installModernClient({
    knownBits: 0x7ff7fdffn,
    nativeMessages: 7,
    categories: true,
    lazyMembers: true,
    experiments,
    routes: [
      [/^\/gifs\//, { query: gifQuery }],
      [/^\/applications$/, { path: () => "/applications/detectable" }],
      [/^\/experiments$/, { receive: (value) => ({ ...value, assignments: experiments }) }],
      [/^\/voice\/ice$/, { reply: { ttl: 86400, servers: [] } }],
      [/^\/store\/directory/, { reply: { id: "0", store_listings: [], data: { hero: [], premium_carousel: [], featured: [], premium: [] } } }],
      [/^\/(?:game-news|store\/.*|users\/@me\/(?:billing\/.*|library|activities\/statistics\/.*))$/, { reply: [] }],
      [/^\/(?:networking\/.*|unverified-applications.*|rtc\/quality-report|channels\/\d+\/messages\/ack|users\/@me\/feed\/settings)$/, { skip: true }],
    ],
  });
})();
