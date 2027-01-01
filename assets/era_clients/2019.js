(() => {
  const ERA = window.ERA;

  ERA.configureLateClient(6);

  for (const notice of ["hideTermsOfServiceUpdateOct2018", "hideNag", "hideConnectFacebook", "hidePremiumPromo", "hideMFASMSNotice", "hideGDPRPrivacyUpdate"]) localStorage[notice] ||= "true";

  ERA.video = true;
  ERA.joinedCall = () => {
    const { mute, deaf } = JSON.parse(localStorage.MediaEngineStore ?? "{}")._state?.default ?? {};
    if (!mute && !deaf) ERA.mediaActions.enable();
  };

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
      [/^\/(?:game-news|store\/.*|users\/@me\/(?:billing\/.*|library|activities\/statistics\/.*))$/, { reply: [] }],
      [/^\/(?:networking\/.*|unverified-applications.*|rtc\/quality-report|channels\/\d+\/messages\/ack|users\/@me\/feed\/settings)$/, { skip: true }],
    ],
  });
})();
