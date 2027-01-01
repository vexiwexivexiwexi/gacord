const claimed = require("./claimed.js");
const cosmetics = require("./cosmetics.js");
const dispatcher = require("./dispatcher.js");
const pins = require("../eras.json");
const tags = require("./tags.js");

module.exports = (year, main, extra = []) => {
    const { loader } = pins[year];
    return {
        css: [{ name: "asset path", match: /\/assets\//g, replace: `/era/${year}/` }],
        rules: [
            { name: "asset path", match: /(\w\.p=)"\/assets\/"/, replace: `$1"/era/${year}/"`, required: loader },
            { name: "background worker path", match: /"\/assets\/"(?=\+\w\.u\()/g, replace: `"/era/${year}/"` },
            { name: "stored settings", match: /delete window\.localStorage/g, replace: "void 0" },
            { name: "error reports", match: /(?<![\\\s])"https:\/\/[0-9a-f]{32}@(?:o\d+\.ingest\.)?sentry\.io\/\d+"/g, replace: '""', literal: true },
            {
                name: "plain gateway messages",
                match: /(canUse(?:=function)?\(\)\{return )void 0!==window\.Uint8Array(?=;?\})/g,
                replace: "$1!1",
                required: main,
            },
            { name: "connection protocol", match: /(?<![\\\s])"https:"(?=\+window\.GLOBAL_ENV)/g, replace: " location.protocol", literal: true },
            { name: "connection protocol in templates", match: /`https:(?=\$\{window\.GLOBAL_ENV|\/\/\$\{)/g, replace: "`${location.protocol}" },
            {
                name: "image protocol",
                match: /(?<![\\\s])"https:\/\/"(?=\.concat\(\w+(?:,"\/|\)\.concat\())/g,
                replace: '(location.protocol+"//")',
                literal: true,
            },
            { name: "vanity invite link", match: /(?<![\\\s])"\/\/discord\.gg"/g, replace: '("//"+location.host+"/invite")', literal: true },
            { name: "invite link", match: /(?<![\\\s])"https:\/\/discord\.gg"/g, replace: '(location.origin+"/invite")', literal: true },
            { name: "example invite links", match: /https:\/\/discord\.gg\/(?=qJq5C|discord-devs|cool-people)/g, replace: '"+location.origin+"/invite/' },
            { name: "own address", match: /(?<![\\\s])"https:\/\/(?:www\.)?discord(?:app)?\.com"/g, replace: "location.origin", literal: true },
            { name: "guidelines link", match: /(?<![\\\s])"https:\/\/discord(?:app)?\.com\/guidelines"/g, replace: '(location.origin+"/guidelines")', literal: true },
            { name: "cdn host", match: /(?<![\\\s])"https:\/\/cdn\.discordapp\.com\//g, replace: 'location.protocol+"//"+window.ERA.cdnHost+"/', literal: true },
            {
                name: "status page",
                match: /(?<![\\\s])"(?:https:)?\/\/(?:status\.discord(?:app)?\.com|discordstatus\.com)"/g,
                replace: '(location.origin+"/status")',
                literal: true,
            },
            {
                name: "own settings pages",
                match: /(onSetSection:[\w.]+,onClose:[\w.]+,sections:)(this\.generateSections\(\)|\w+)(?=[,}])/g,
                replace: "$1window.ERA.settingsSections($2)",
            },
            { name: "own pages renderer", match: /createElement:(\w+)(?=,cloneElement:)/g, replace: "createElement:window.ERA.createElement=$1" },
            {
                name: "own pages renderer in newer React",
                match: /(\w\.createElement=)(?=\w+[;,]\w\.createFactory=|function\(\w,\w,\w\)\{var)/g,
                replace: "$1window.ERA.createElement=",
            },
            {
                name: "boost advertisement",
                match: /\{type:[\w.$]+\.(?:PREMIUM_)?GUILD_(?:BOOSTING|SUBSCRIPTIONS?)(?:_GUILD_AFFINITY)?,store:[\w.$]+(?:,\s*dismissibleContentType:[\w.$]+)?\},?/g,
                replace: "",
            },
            {
                name: "app download card",
                match: /\(0,\s*[\w.$]+\)\(\)(?=&&\w+\.push\(\(0,[^;]{0,340}\},"download"\))/g,
                replace: "!1",
            },
            { name: "app download card in older code", match: /\w+\.default\.isWeb\(\)(?=&&\w+\.push\([^;]{0,240}\.WELCOME_CTA_DOWNLOAD_TITLE)/g, replace: "!1" },
            { name: "gift button", match: /(\w+)\.displayName="ChannelPremiumGiftButton"/g, replace: "$1=()=>null" },
            ...claimed,
            ...dispatcher(Number(year), main),
            ...cosmetics[year],
            ...(year < 2024 ? tags(Number(year)) : []),
            ...extra,
            { name: "instance name", match: /\bDiscord\b(?![\w]|\.(?:com|gg))/g, replace: "__INSTANCE_NAME__", required: main },
        ],
    };
};
