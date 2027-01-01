const claimed = require("./claimed.js");
const cosmetics = require("./cosmetics.js");
const dispatcher = require("./dispatcher.js");
const tags = require("./tags.js");
const MAIN = "e668dc5f46b7d63a168b.js";
const LOADER = "6f7a90ff584a3fb29624.js";

module.exports = {
    css: [{ name: "asset path", match: /\/assets\//g, replace: "/era/2016/" }],
    rules: [
        { name: "asset path", match: /(\w\.p=)"\/assets\/"/, replace: '$1"/era/2016/"', required: LOADER },
        { name: "premium animation", match: /"https:\/\/cdn\.discordapp\.com\/animations\/premium\/v1\/data\.js"/g, replace: '"/era/none"', required: MAIN },
        { name: "cdn host", match: /"\/\/cdn\.discordapp\.com\//g, replace: '"//"+window.ERA.cdnHost+"/', required: MAIN },
        { name: "cdn host name", match: /"cdn\.discordapp\.com"/g, replace: "window.ERA.cdnHost", required: MAIN },
        { name: "api host", match: /"\/\/discordapp\.com\//g, replace: '"//"+location.host+"/', required: MAIN },
        { name: "invite host", match: /"discord\.gg"/g, replace: '(location.host+"/invite")', required: MAIN },
        { name: "username login", match: /(id:"register-email",ref:"email",)type:"email"/g, replace: '$1type:"text"', required: MAIN },
        { name: "status page api", match: /"https:\/\/status\.discordapp\.com\/api\/v2\//g, replace: 'location.origin+"/api/v9/', required: MAIN },
        { name: "status page", match: /"https:\/\/status\.discordapp\.com/g, replace: 'location.origin+"/status' },
        {
            name: "voice connection",
            match: /(_handleIceGatheringTimeout(?:(?!_handleIceGatheringTimeout).){0,2500}?\}\]\),t\}\(\w\.EventEmitter\);t\["default"\]=)\w(?=,e\.exports)/,
            replace: "$1window.ERA.VoiceConnection",
            required: MAIN,
        },
        {
            name: "voice browser check",
            match: /if\(\w\["default"\]\.name\.toLowerCase\(\)===\w&&parseInt\(\w\["default"\]\.version\)>=\w\)(?=\{\w=\w\(611\);break\})/,
            replace: "",
            required: MAIN,
        },
        { name: "voice output", match: /(\w)\.src=URL\.createObjectURL\((\w)\)(?=,this\._audioElement)/, replace: "$1.srcObject=$2", required: MAIN },
        {
            name: "default channel",
            match: /function (\w)\(\w\)\{var (\w)=\w\["default"\]\.getChannel\(\w\);if\(null!=\2\)return \2\.id\}/,
            replace: "function $1(e){return window.ERA.defaultChannel(e)}",
            required: MAIN,
        },
        {
            name: "default invite channel",
            match: /(\w)\.channel\.id==(\w)\.id\}\)\.channel/g,
            replace: "$1.channel.id==window.ERA.defaultChannel($2.id)}).channel",
            required: MAIN,
        },
        {
            name: "default channel prefetch",
            match: /prefetchMessages\(this\.props\.guild\.id,this\.props\.guild\.id\)/,
            replace: "prefetchMessages(this.props.guild.id,this.state.selectedChannelId||window.ERA.defaultChannel(this.props.guild.id))",
            required: MAIN,
        },
        { name: "channel list scroll", match: /return (\w)\.channel\.id===(\w)&&\((\w)=(\w),!0\)/g, replace: "return $1.channel&&$1.channel.id===$2&&($3=$4,!0)", required: MAIN },
        {
            name: "year picker",
            match: /((\w)\["default"\]\.createClass\(\{displayName:"UserSettingsModalAppearance"(?:(?!displayName:).)*?user-settings-appearance"\},void 0,)((?:(?!displayName:).)*?\w\((\w)\["default"\],\{name:"message-display-mode")/,
            replace: '$1window.ERA.picker($2["default"],$4["default"]),$3',
            required: MAIN,
        },
        {
            name: "message actions source",
            match: /fetchMessages:function\(\w,\w,\w,\w,\w\)\{(?=if\(!this\._tryFetchMessagesCached)/,
            replace: "$&window.ERA.messageActions=this;",
            required: MAIN,
        },
        {
            name: "page navigation",
            match: /(\w\["default"\]=)(\{transitionTo:function\(\w\)\{\w\.push\(\w\)\})/,
            replace: "$1window.ERA.router=$2",
            required: MAIN,
        },
        {
            name: "replies and threads in compact messages",
            match: /(\w\("div",\{className:"message-text",onContextMenu:this\.handleMessageContextMenu\},void 0,\w,\w,\w\)),this\.renderAccessories\((\w)\)(?=\):)/,
            replace: "window.ERA.above($2),$1,this.renderAccessories($2),window.ERA.below($2)",
            required: MAIN,
        },
        {
            name: "replies and threads in cozy messages",
            match: /(\{className:"body"\},void 0,\w,)(\w\("div",\{className:"message-text",onContextMenu:this\.handleMessageContextMenu\},void 0,\w,\w,\w\)\)),this\.renderAccessories\((\w)\)/,
            replace: "$1window.ERA.above($3),$2,this.renderAccessories($3),window.ERA.below($3)",
            required: MAIN,
        },
        {
            name: "message menu",
            match: /(\w)\("div",\{className:"option-popout small-popout-box"\},void 0,/,
            replace: '$&window.ERA.actions(this.props,(label,onClick)=>$1("div",{className:"btn-item",onClick},label,label)),',
            required: MAIN,
        },
        {
            name: "message menu button",
            match: /(\w)=(?=(\w)\.author\.id===\w\.id\|\|this\.props\.canDelete\|\|this\.props\.canPin)/,
            replace: "$1=window.ERA.hasActions($2)||",
            required: MAIN,
        },
        {
            name: "text box bar",
            match: /\("form",\{\},void 0,(?=\w\([^{}]{1,40},\{channel:(\w)\})/,
            replace: "$&window.ERA.composer($1),",
            required: MAIN,
        },
        { name: "own pages renderer", match: /createElement:(\w+)(?=,cloneElement:)/g, replace: "createElement:window.ERA.createElement=$1", required: LOADER },
        {
            name: "own settings pages",
            match: /\{section:\w+\.UserSettingsModalSections\.CONNECTIONS,label:[^{}]*?,element:\w+\["default"\]\},/,
            replace: "$&...window.ERA.tabs(),",
            required: MAIN,
        },
        {
            name: "own settings tab clicks",
            match: /(className:"form settings user-settings-modal"\},(?:(?!onItemSelect:).){0,200}onItemSelect:)(\w)/,
            replace: "$1window.ERA.selectTab($2)",
            required: MAIN,
        },
        {
            name: "camera and screen buttons",
            match: /\w\("div",\{className:"btn-group"\},void 0,(?=\w\(\w\["default"\],\{closeOnScroll:!1,tooltip:\w\["default"\]\.Messages\.VOICE_CONNECTION_INFO)/,
            replace: "$&window.ERA.callControls(),",
            required: MAIN,
        },
        {
            name: "video area",
            match: /this\.renderCall\(\),(?=\w\("div",\{className:"content flex-spacer flex-horizontal"\})/,
            replace: "$&window.ERA.videoStage(),",
            required: MAIN,
        },
        ...tags(2016),
        ...claimed,
        ...dispatcher(2016, MAIN),
        ...cosmetics[2016],
        { name: "instance name", match: /"(?:\\.|[^"\\\n])*\bDiscord\b(?:\\.|[^"\\\n])*"/g, replace: (text) => text.replace(/\bDiscord\b/g, "__INSTANCE_NAME__"), required: MAIN },
    ],
};
