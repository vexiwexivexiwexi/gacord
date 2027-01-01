const TEXT = /(void 0,)(\w\|\|function\(\w,\w\)\{return \w\.hasFlag\(\w\.MessageFlags\.SOURCE_MESSAGE_DELETED\)\?[^}]*\}\((\w),\w\),)/g;
const BOX = /(\[\w+\.default\.highlighted\]=\w+,\w\)\),onMouseDown:\w+\},)/.source;

const inMessages = { name: "forum posts and threads in messages", match: TEXT, replace: "$1window.ERA.above($3),$2window.ERA.below($3)," };

const newer = {
    2020: [
        { name: "page navigation", match: /(\w=)(?=\{transitionTo:function\(\w,\w\)\{\w\.log\()/, replace: "$1window.ERA.router=", required: "eff06df81f16f8619a92.js" },
        inMessages,
        { name: "text box bar", match: new RegExp(`${BOX}(?=[\\s\\S]{0,1800}?,channel:(\\w+),type:(\\w+),)`, "g"), replace: "$1window.ERA.composer($2,$3)," },
        {
            name: "create thread",
            match: /\w&&(\w+\(\w\.MenuItem,\{id:"thread",label:[\w.]+,icon:[\w.]+,action:function\(\)\{return)\(0,[\w$]+\.createThread\)\(\w,(\w)\)/g,
            replace: "window.ERA.canStartThread($2)&&$1 window.ERA.startThread($2)",
        },
    ],
    2021: [
        {
            name: "page navigation",
            match: /(\w)\.transitionTo=(\w);(?=\1\.transitionToGuild=)/,
            replace: "$&window.ERA.router={transitionTo:$2};",
            required: "20ecc6419b34a7d184a9.js",
        },
        inMessages,
        { name: "text box bar", match: new RegExp(`${BOX}(?=\\w+\\(\\w+\\.default,\\{type:(\\w+),channel:(\\w+),)`, "g"), replace: "$1window.ERA.composer($3,$2)," },
    ],
};

const older = [
    {
        name: "message actions source",
        match: /fetchMessages:function\((\w,\w,\w,\w,\w)\)\{(?=.{0,200}?if\(!(\w)\._tryFetchMessagesCached)/,
        replace: "fetchMessages:function($1){window.ERA.messageActions=$2;",
        required: "39eead0ad990f125bc80.js",
    },
    { name: "page navigation", match: /(\w=)(?=\{transitionTo:function\(\w,\w\)\{null==)/, replace: "$1window.ERA.router=", required: "39eead0ad990f125bc80.js" },
    {
        name: "replies and threads in cozy messages",
        match: /(\.contentCozy\},void 0,)(\w&&null!=\w&&null!=\w\?.{0,700}?,)(\w\(\{message:(\w),hasSpoilerEmbeds:[\w.]+\}\))/g,
        replace: "$1window.ERA.above($4),$2$3,window.ERA.below($4)",
    },
    {
        name: "replies and threads in compact messages",
        match: /(\w&&this\.renderCompactHeader\(\),)(\w&&null!=\w&&null!=\w\?.{0,800}?,)(\w\(\{message:(\w),hasSpoilerEmbeds:[\w.]+\}\))/g,
        replace: "window.ERA.above($4),$1$2$3,window.ERA.below($4)",
    },
    {
        name: "message menu",
        match: /(\w\((\w\.default),\{label:\w\.default\.Messages\.REACTIONS,className:(\w)\.default\.item,.{0,60}?)(\w)\("div",\{className:\3\.default\.container,role:"menu"\},void 0,(\w\(\w\.default,\{\},void 0,)/g,
        replace:
            '$1$4("div",{className:$3.default.container,role:"menu"},void 0,$5window.ERA.actions(this.props,(label,action)=>$4($2,{label,className:$3.default.item,action},label)),',
    },
    { name: "message menu button", match: /(\w)\.author\.isLocalBot\(\)\?null:(?=\1\.author\.id===)/g, replace: "$&window.ERA.hasActions($1)||" },
    {
        name: "text box bar",
        match: /(\[\w\.default\.hasAutocomplete\]=\w+,\w\)\),onMouseDown:\w+\},)(?=[\s\S]{0,900}?,channel:(\w),type:(\w),)/g,
        replace: "$1window.ERA.composer($2,$3),",
    },
];

module.exports = { ...newer, 2019: older };
