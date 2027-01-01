const claimed = require("./claimed.js");
const cosmetics = require("./cosmetics.js");
const dispatcher = require("./dispatcher.js");
const MAIN = "759304da32de9eaccd56.js";
const LOADER = "e1b7d89af668b71ef8d6.js";

module.exports = {
    css: [{ name: "asset path", match: /\/assets\//g, replace: "/era/2015/" }],
    rules: [
        { name: "asset path", match: /(\w\.p=)"\/assets\/"/, replace: '$1"/era/2015/"', required: LOADER },
        { name: "cdn host", match: /"\/\/cdn\.discordapp\.com\//g, replace: '"//"+window.ERA.cdnHost+"/', required: MAIN },
        { name: "api host", match: /"\/\/discordapp\.com\//g, replace: '"//"+location.host+"/', required: MAIN },
        { name: "invite host", match: /"discord\.gg"/g, replace: '(location.host+"/invite")', required: MAIN },
        { name: "widget address", match: /"\/api\/servers\/"/g, replace: '"/api/guilds/"', required: MAIN },
        { name: "username login", match: /(id:"register-email",ref:"email",)type:"email"/g, replace: '$1type:"text"', required: MAIN },
        { name: "status page api", match: /"https:\/\/status\.discordapp\.com\/api\/v2\//g, replace: 'location.origin+"/api/v9/', required: MAIN },
        { name: "status page", match: /"https:\/\/status\.discordapp\.com/g, replace: 'location.origin+"/status' },
        { name: "debug upload", match: /"http:\/\/45\.33\.95\.252:1127\/post"/g, replace: '"/era/none"' },
        {
            name: "voice connection",
            match: /(_handleIceGatheringTimeout.{0,2500}?\}\]\),t\}\(\w\.EventEmitter\);t\["default"\]=)\w(?=,e\.exports)/,
            replace: "$1window.ERA.VoiceConnection",
            required: MAIN,
        },
        {
            name: "voice browser check",
            match: /if\(\w\["default"\]\.name\.toLowerCase\(\)===\w&&parseInt\(\w\["default"\]\.version\)>=\w\)(?=\{\w=\w\(522\);break\})/,
            replace: "",
            required: MAIN,
        },
        { name: "mute in every browser", match: /"Chrome"===\w\["default"\]\.name(?=\)\{var e=this\.mode===)/, replace: "!0", required: MAIN },
        { name: "unmute microphone", match: /this\._mute=(\w),this\._setSpeaking\(!1\)(?=\}\},\{key:"echoCancellation")/, replace: "$&,this._updateAudioTracks()", required: MAIN },
        { name: "voice output", match: /(\w)\.src=URL\.createObjectURL\((\w)\)(?=,this\._audioElement)/, replace: "$1.srcObject=$2", required: MAIN },
        { name: "login artwork format", match: /\("Blink"===\w\["default"\]\.layout\?"\.webp":"\.jpg"\)/, replace: '".jpg"', required: MAIN },
        { name: "login artwork list", match: /star_citizen\.jpg\\n/, replace: "", required: MAIN },
        {
            name: "default channel",
            match: /function (\w)\(\w\)\{var (\w)=\w\["default"\]\.getChannel\(\w\);return null!=\2\?\2\.id:void 0\}/,
            replace: "function $1(e){return window.ERA.defaultChannel(e)}",
            required: MAIN,
        },
        {
            name: "year picker",
            match: /(displayName:"UserSettingsModalAppearance".{0,900}?user-settings-text-chat"\},)((\w)\["default"\]\.createElement\("div",\{className:"control-groups"\},.{0,260}?createElement\((\w)\["default"\],\{name:"theme")/,
            replace: '$1window.ERA.picker($3["default"],$4["default"]),$2',
            required: MAIN,
        },
        {
            name: "page navigation",
            match: /\w\["default"\]=(?=\{makePath:function\(\w,\w,\w\)\{return \w\.makePath)/,
            replace: "$&window.ERA.router=",
            required: MAIN,
        },
        {
            name: "replies and threads in compact messages",
            match: /(createElement\("div",\{className:"message-text"\},)(\w,\w\),this\.renderAccessories\((\w)\))\)(?=:)/,
            replace: "$1window.ERA.above($3),$2,window.ERA.below($3))",
            required: MAIN,
        },
        {
            name: "replies and threads in cozy messages",
            match: /(\{className:"body"\},\w,)(\w\["default"\]\.createElement\("div",\{className:"message-text"\},\w,\w\)\),this\.renderAccessories\((\w)\))\)/,
            replace: "$1window.ERA.above($3),$2,window.ERA.below($3))",
            required: MAIN,
        },
        {
            name: "message menu permissions",
            match: /(renderOptionPopout:function\(\)\{return \w\["default"\]\.createElement\(\w+,\{)/,
            replace: "$1canDelete:this.props.canDelete,",
            required: MAIN,
        },
        {
            name: "message menu",
            match: /(\w)(\["default"\]\.createElement\("div",\{className:"option-popout small-popout-box"\},)(\w,\w,)(\w\["default"\]\.createElement\("div",\{className:"btn-item",onClick:this\.handleDelete\})/,
            replace:
                '$1$2window.ERA.actions(this.props,(label,onClick)=>$1["default"].createElement("div",{key:label,className:"btn-item",onClick},label)),$3window.ERA.canDelete(this.props)&&$4',
            required: MAIN,
        },
        {
            name: "message menu button",
            match: /return (?=(\w)\.author\.id!==\w\.id&&!this\.props\.canDelete\|\|\w\|\|\w\?null:)/,
            replace: "return !window.ERA.hasActions($1)&&",
            required: MAIN,
        },
        {
            name: "text box bar",
            match: /(channel:(\w)\}\),\w\["default"\]\.createElement\("form",null,)/,
            replace: "$1window.ERA.composer($2),",
            required: MAIN,
        },
        { name: "own pages renderer", match: /createElement:(\w+)(?=,cloneElement:)/g, replace: "createElement:window.ERA.createElement=$1", required: LOADER },
        {
            name: "own settings pages",
            match: /(switch\(this\.props\.section\)\{)(?=case \w+\.UserSettingsModalSections\.ACCOUNT:(\w)=)/,
            replace: "$1default:$2=window.ERA.page(this.props.section);break;",
            required: MAIN,
        },
        {
            name: "own settings tabs",
            match: /(\w)\["default"\]\.createElement\((\w)\["default"\]\.Item,\{key:\w+\.UserSettingsModalSections\.CONNECTIONS\},\w+\["default"\]\.Messages\.CONNECTIONS\),/,
            replace: '$&...window.ERA.tabs().map(function(e){return $1["default"].createElement($2["default"].Item,{key:e.section},e.label)}),',
            required: MAIN,
        },
        {
            name: "own settings tab clicks",
            match: /(className:"form settings user-settings-modal"\},(?:(?!onItemSelect:).){0,200}onItemSelect:)(\w)/,
            replace: "$1window.ERA.selectTab($2)",
            required: MAIN,
        },
        {
            name: "download apps link",
            match: /(?=\w\["default"\]\.createElement\("li",null,\w\["default"\]\.createElement\("a",\{onClick:this\.handleDownloadApps\})/,
            replace: "window.ERA.hidesApps?null:",
            required: MAIN,
        },
        {
            name: "camera and screen buttons",
            match: /(\w)(\["default"\]\.createElement\("div",\{className:"btn-group"\},)(?=\1\["default"\]\.createElement\(\w\["default"\],\{closeOnScroll:!1,tooltip:\w\["default"\]\.Messages\.VOICE_CONNECTION_INFO)/,
            replace: "$1$2window.ERA.callControls(),",
            required: MAIN,
        },
        {
            name: "video area",
            match: /(?=(\w)\["default"\]\.createElement\("div",\{className:"content flex-spacer flex-horizontal"\},\1\["default"\]\.createElement\("div",\{className:"flex-spacer flex-vertical"\})/,
            replace: "window.ERA.videoStage(),",
            required: MAIN,
        },
        ...claimed,
        ...dispatcher(2015, MAIN),
        ...cosmetics[2015],
        { name: "instance name", match: /"(?:\\.|[^"\\\n])*\bDiscord\b(?:\\.|[^"\\\n])*"/g, replace: (text) => text.replace(/\bDiscord\b/g, "__INSTANCE_NAME__"), required: MAIN },
    ],
};
