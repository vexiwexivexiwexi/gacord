const claimed = require("./claimed.js");
const cosmetics = require("./cosmetics.js");
const dispatcher = require("./dispatcher.js");
const screen = require("./screen.js");
const tags = require("./tags.js");
const LOADER = "44f170f56767e73f2511.js";
const MAIN = "17038f4b15bee5e5102b.js";
const APP = "21bae0866042dd4946ea.js";
const LOGIN = "b8b0bde1b32d1be93e0b.js";
const CHANNELS = "7770cdf5bdc7ad8d52c9.js";
const MESSAGES = "af69b15a2e9bfcbb4dd5.js";
const STATUS = "b93a204bd8c08eed67fc.js";

module.exports = {
    css: [{ name: "asset path", match: /\/assets\//g, replace: "/era/2018/" }],
    rules: [
        { name: "asset path", match: /(\w\.p=)"\/assets\/"/, replace: '$1"/era/2018/"', required: LOADER },
        { name: "error reports", match: /"https:\/\/[0-9a-f]{32}@sentry\.io\/\d+"/, replace: '""', required: MAIN },
        {
            name: "plain gateway messages",
            match: /(\w\.canUse=function\(\)\{return )void 0!==window\.Uint8Array(?=\},\w\.prototype\.getAlgorithm=function\(\)\{return"zlib-stream"\})/,
            replace: "$1!1",
            required: MAIN,
        },
        { name: "invite address", match: /"discordapp\.com\/invite"/, replace: '(location.host+"/invite")', required: MAIN },
        { name: "gift address", match: /"discordapp\.com\/gifts"/, replace: '(location.host+"/gifts")', required: MAIN },
        { name: "invite link", match: /"https:\/\/discord\.gg"/, replace: '(location.origin+"/invite")', required: MAIN },
        { name: "vanity invite link", match: /"\/\/discord\.gg"/, replace: '("//"+location.host+"/invite")', required: MAIN },
        { name: "example invite links", match: /https:\/\/discord\.gg\/(?=qJq5C|discord-devs)/g, replace: '"+location.origin+"/invite/', required: MAIN },
        { name: "guidelines link", match: /https:\/\/discordapp\.com\/guidelines/g, replace: '"+location.origin+"/guidelines', required: MAIN },
        { name: "own address", match: /"https:\/\/discordapp\.com"/g, replace: "location.origin", required: MAIN },
        { name: "own links", match: /\/\(\?:\^\|\\\.\)discordapp\\\.com\$\/i/, replace: "{test:function(e){return e===location.hostname}}", required: MAIN },
        { name: "cdn host", match: /"https:\/\/cdn\.discordapp\.com\//g, replace: '"//"+window.ERA.cdnHost+"/', required: MAIN },
        { name: "status page api", match: /\w\.STATUS_PAGE_ENDPOINT\+"\/api\/v2\//g, replace: 'location.origin+"/api/v9/', required: STATUS },
        { name: "status page", match: /"(?:https:)?\/\/status\.discordapp\.com"/g, replace: '(location.origin+"/status")', required: MAIN },
        { name: "status page text", match: /https:\/\/status\.discordapp\.com(?=\))/g, replace: '"+location.origin+"/status', required: MAIN },
        {
            name: "paid settings tabs",
            match: /\{section:\w+\.UserSettingsSections\.BILLING,.*?(?=\{section:\w+\.UserSettingsSections\.HYPESQUAD_ONLINE,)/,
            replace: "",
            required: APP,
        },
        { name: "store tab setting", match: /this\.renderDisableGamesTab\(\),/, replace: "", required: APP },
        { name: "store news", match: /\* (?:[^\\]|\\(?!n))*discordapp\.com\/(?:nitro|store)(?:[^\\]|\\(?!n))*\\n/g, replace: "", required: APP },
        { name: "store news section", match: /\\n\\n[^\\{]*\{fixed\}\\n=+\\n\\n.*?\\n(?=\\n)/g, replace: "\\n", required: APP },
        {
            name: "download apps button",
            match: /return \w\|\|(?=\(\w=\w\("button",\{type:"button",onClick:function\(\)\{return \w\.default\.push\(\w\.default,\{source:"Guilds"\}\))/,
            replace: "return window.ERA.hidesApps||",
            required: CHANNELS,
        },
        {
            name: "username login",
            match: /(error:this\.renderError\("email"\),onChange:function\(\w\)\{return \w\.setState\(\{email:\w\}\)\},)type:"email"/,
            replace: '$1type:"text"',
            required: LOGIN,
        },
        {
            name: "voice connection",
            match: /this\.p2p\?new \w\.default\((\w),(\w),this\.input,(\w)\):new (\w)\.default\(\1,\2,this\.input,\3\)/,
            replace: "window.ERA.mediaConnection($4.default,$1,$2,this.input,$3)",
            required: MAIN,
        },
        {
            name: "video calls",
            match: /(case \w\.Features\.VIDEO:)(case \w\.Features\.DESKTOP_CAPTURE:)(case \w\.Features\.VOICE_PROCESSING:return"Chrome"===)/,
            replace: "$1return window.ERA.canVideo();$2return window.ERA.canShareScreen();$3",
            required: MAIN,
        },
        {
            name: "video call camera",
            match: /type:\w\.ActionTypes\.VOICE_CHANNEL_SELECT,guildId:\w,channelId:\w,video:(\w)\}\)/,
            replace: "$&,$1&&window.ERA.startCamera()",
            required: MAIN,
        },
        ...screen(MAIN),
        { name: "video controls", match: /(\w\.default=)(?=\{enable:\w,toggleSelfMute:)/, replace: "window.ERA.mediaActions=$1", required: MAIN },
        {
            name: "screen share",
            match: /(\w\.default\.setDesktopSource\(\w\.streamId\).{0,900}?open:function\(\w\)\{)null!=window\.chrome\?window\.chrome\.runtime\.sendMessage\(.*?,\w\):(?=\w\.default\.dispatch\(\{type:\w\.ActionTypes\.SCREENSHARE_MODAL_OPEN)/,
            replace: "$1return window.ERA.shareScreen();",
            required: APP,
        },
        {
            name: "video in servers",
            match: /(\.prototype\.isAvailable=function\(\w\)\{)if\(!(\w\.default\.supports\(\w\.Features\.VIDEO\))\)return!1;(?=var \w=this\.getExperimentDescriptor)/,
            replace: "$1return $2;",
            required: CHANNELS,
        },
        { name: "spoiler tags", match: /(\.prototype\.spoiler(?:Text|Embeds|Attachments)Available=function\(\w\)\{)/g, replace: "$1return!0;", required: MAIN },
        { name: "spoiler marks", match: /\/\^\{\{\(\[\\s\\S\]\+\?\)\}\}\//g, replace: "/^\\|\\|([\\s\\S]+?)\\|\\|/", required: MAIN },
        { name: "spoiler command", match: /"\{\{"\+(\w\.content)\+"\}\}"/, replace: '"||"+$1+"||"', required: MAIN },
        { name: "spoiler button", match: /"\{\{"\+(\w)\+"\}\}"\+/, replace: '"||"+$1+"||"+', required: "c689bf3d4d3beb3c9c20.js" },
        {
            name: "video notice",
            match: /!\w\|\|\w\.default\.supports\(\w\.Features\.VIDEO\)\|\|(?=\w\(\w\.NoticeTypes\.VIDEO_UNSUPPORTED_BROWSER\))/,
            replace: "!0||",
            required: STATUS,
        },
        {
            name: "voice browser check",
            match: /(\.supported=function\(\)\{return!__OVERLAY__&&\()\w\.default\.some\(\w\.SUPPORTED_BROWSERS,function\(\w,\w\)\{return .*?\}\)&&(?=null!=window\.AudioContext)/,
            replace: "$1",
            required: MAIN,
        },
        {
            name: "year picker",
            match: /(\w)\.prototype\.renderDisplayMode=function\(\)\{return (\w)\((\w\.FormItem),\{title:.*?,className:(\w\.default\.marginTop40)\},void 0,\2\((\w\.default),/,
            replace: "$1.prototype.renderClientYear=function(){return window.ERA.formPicker($2,$3,$5,$4)},$&",
            required: APP,
        },
        { name: "year picker place", match: /(?=this\.renderDisplayMode\(\),)/, replace: "this.renderClientYear(),", required: APP },
        {
            name: "message actions source",
            match: /fetchMessages:function\((\w,\w,\w,\w,\w)\)\{(?=if\(!(\w)\._tryFetchMessagesCached)/,
            replace: "fetchMessages:function($1){window.ERA.messageActions=$2;",
            required: MAIN,
        },
        {
            name: "page navigation",
            match: /\w\.default=(?=\{transitionTo:function\(\w,\w\)\{null==)/,
            replace: "$&window.ERA.router=",
            required: MAIN,
        },
        {
            name: "replies and threads in cozy messages",
            match: /(\.contentCozy\},void 0,)(\w&&null!=\w\?.{0,500}?,)(\w)\(\{message:(\w)\}\)/,
            replace: "$1window.ERA.above($4),$2$3({message:$4}),window.ERA.below($4)",
            required: MESSAGES,
        },
        {
            name: "replies and threads in compact messages",
            match: /(\w&&this\.renderCompactHeader\(\),)(\w&&null!=\w\?.{0,600}?,)(\w)\(\{message:(\w)\}\)/,
            replace: "window.ERA.above($4),$1$2$3({message:$4}),window.ERA.below($4)",
            required: MESSAGES,
        },
        {
            name: "message menu",
            match: /(\w)\("div",\{className:(\w)\.default\.container,role:"menu"\},void 0,(?=(?:\w,){3})/,
            replace:
                '$&window.ERA.actions(this.props,(label,onClick)=>$1(i.default,{look:i.default.Looks.BLANK,size:i.default.Sizes.NONE,className:$2.default.item,onClick,role:"menuitem"},label,label)),',
            required: MESSAGES,
        },
        {
            name: "message menu button",
            match: /(\w)\.author\.isLocalBot\(\)\?null:(?=\1\.author\.id===)/,
            replace: "$&window.ERA.hasActions($1)||",
            required: MESSAGES,
        },
        {
            name: "text box bar",
            match: /\("form",\{onSubmit:\w+\},void 0,(?=\w\(\w,\{channel:(\w),)/,
            replace: "$&window.ERA.composer($1),",
            required: APP,
        },
        { name: "own pages renderer", match: /createElement:(\w+)(?=,cloneElement:)/g, replace: "createElement:window.ERA.createElement=$1", required: MAIN },
        {
            name: "own settings pages",
            match: /\{section:\w+\.UserSettingsSections\.CONNECTIONS,label:[^{}]*?,element:\w+\.default\},/,
            replace: "$&...window.ERA.tabs(),",
            required: APP,
        },
        ...tags(2018),
        ...claimed,
        ...dispatcher(2018, MAIN),
        ...cosmetics[2018],
        { name: "instance name", match: /\bDiscord\b/g, replace: "__INSTANCE_NAME__", required: MAIN },
    ],
};
