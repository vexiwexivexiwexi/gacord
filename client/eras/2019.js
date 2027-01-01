const conversations = require("./conversations.js");
const late = require("./late.js");
const screen = require("./screen.js");

const MAIN = "39eead0ad990f125bc80.js";

module.exports = late("2019", MAIN, [
    ...conversations[2019],
    ...screen(MAIN),
    {
        name: "voice connection",
        match: /new (\w)\.default\((\w),(\w),this\.input,(\w)\)(?=;return \w\.outputVolume=)/,
        replace: "window.ERA.mediaConnection($1.default,$2,$3,this.input,$4)",
        required: MAIN,
    },
    {
        name: "video calls",
        match: /(case \w\.Features\.VIDEO:)(case \w\.Features\.DESKTOP_CAPTURE:)(case \w\.Features\.VOICE_PROCESSING:return"Chrome"===)/,
        replace: "$1return window.ERA.canVideo();$2return window.ERA.canShareScreen();$3",
        required: MAIN,
    },
    {
        name: "screen share",
        match: /(open:function\(\w\)\{)(?=if\(null!=window\.chrome\)\{if\(null!=navigator\.getDisplayMedia)/g,
        replace: "$1return window.ERA.shareScreen();",
        required: "df70bccef8eef668fefb.js",
    },
    {
        name: "username login",
        match: /(error:this\.renderError\("email"\),onChange:function\(\w\)\{return \w\.setState\(\{email:\w\}\)\},)type:"email"/g,
        replace: '$1type:"text"',
    },
    {
        name: "video window in servers",
        match: /if\(!\(null==\w\)\)return!0;(?=var \w=\w\.default\.getChannel\(\w\);if\(!\(null!=\w&&\w\.default\.hasVideo\()/g,
        replace: "",
        required: "df70bccef8eef668fefb.js",
    },
    {
        name: "video controls",
        match: /(\w=)(?=\{enable:\w,toggleSelfMute:)/,
        replace: "$1window.ERA.mediaActions=",
        required: MAIN,
    },
]);
