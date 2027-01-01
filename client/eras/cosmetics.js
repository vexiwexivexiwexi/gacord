const decoration = "window.ERA.decoration";
const framed = "window.ERA.Framed";

const address = [
    {
        name: "avatar owner",
        match: /return (\w\(\w\.Endpoints\.AVATAR,\s*"avatars",(\w),\w,\w,\w\)\|\|\w\.DEFAULT_AVATARS\[[^\]]+\])(?=\})/g,
        replace: "return window.ERA.worn($1,$2)",
    },
];
const drawn = [
    {
        name: "avatar decoration",
        match: /return (\w)\((\{children:)(?=\w\("svg".{0,2600}?foreignObject",\{x:0,y:0,.{0,120}?\w\("img",\{src:(\w))/g,
        replace: "return window.ERA.adorned($1,$3)($2",
    },
];
const wrapped = [
    {
        name: "avatar decoration",
        match: /(\{(?:to:\w,)?className:\w,style:\w\}\),\w)(?=\))(?<="stop-animation":!this\.state\.isFocused\}\);.{0,280})/g,
        replace: `$1,${decoration}(t)`,
    },
];
const bodyModal = [
    {
        name: "profile frame",
        match: /\((\w+\.default),\{(direction:\1\.Direction\.VERTICAL,className:\w+\.default\.root)(?=\},void 0,\w+\("div",\{className:\(0,\w+\.getClass\)\(\w+\.default,"topSection")/g,
        replace: `(${framed},{eraType:$1,eraUser:this.props.user,$2`,
    },
];
const plainPopout = [{ name: "popup frame", match: /\("div",\{(?=className:\w+\.default\.userPopout\})/g, replace: `(${framed},{eraUser:this.props.user,` }];
const namedPopout = [
    {
        name: "popup frame",
        match: /createElement\("div",(\w\(\{className:"user-popout")(?=\},.{0,600}?\{user:(\w),size:"popout")/g,
        replace: `createElement(${framed},$1,eraUser:$2`,
    },
    { name: "profile frame", match: /(\w)\("div",\{id:"user-profile-modal"(?=\},.{0,400}?\{user:(\w)\}\))/g, replace: `$1(${framed},{id:"user-profile-modal",eraUser:$2` },
];
const nativeDecorations = [
    { name: "avatar decorations", match: /canUseAvatarDecorations:!1/g, replace: "canUseAvatarDecorations:!0" },
    {
        name: "avatar decoration address",
        match: /"\/avatar-decorations\/"\)\.concat\(\w,"\/"\)\.concat\((\w),"\.png"\)/g,
        replace: '"/avatar-decoration-presets/").concat($1,".png")',
    },
    {
        name: "profile frame",
        match: /\("div",\{ref:(\w,\s*className:\w\(\)\(\w\(\w\),\w\?\w\(\)\.userProfileOuterThemed)(?<=\(0,\w\.Z\)\((\w)\.id,\w\)[\s\S]{0,1000})/g,
        replace: `(${framed},{eraUser:$2,eraRef:$1`,
    },
];
const themedCard = [
    {
        name: "profile frame",
        match: /\("div",\{(className:\w\(\)\((?:\w\(\w,\w\),\w\?\w\.showOutOfBoundaryComponents:void 0|\w\.outer),\w,\w\),style:\w,)ref:(?<=\{user:(\w),displayProfile:[\s\S]{0,1300})/g,
        replace: `(${framed},{eraUser:$2,$1eraRef:`,
    },
];

module.exports = {
    2015: [
        { name: "avatar decoration", match: /(\{animate:this\.state\.isFocused\}\),style:\w\}\),\w)(?=\))/g, replace: `$1,${decoration}(this.props.user)` },
        { name: "popup frame", match: /createElement\("div",(\w\(\{className:"user-popout")(?=\},this\.props\))/g, replace: `createElement(${framed},$1,eraUser:this.props.user` },
    ],
    2016: [...wrapped, ...namedPopout],
    2017: [
        ...wrapped,
        ...namedPopout,
        {
            name: "avatar owner",
            match: /(\w=\w\|\|\w\.DEFAULT_AVATARS\[parseInt\(\w\)%\w\.DEFAULT_AVATARS\.length\])(?=\})(?<=\.Endpoints\.AVATAR,"avatars",(\w),.{0,160})/g,
            replace: "window.ERA.worn($1,$2)",
        },
        {
            name: "avatar decoration by address",
            match: /(\w\("div",\{className:\(0,\w\.default\)\(\w\.default\.avatar,\w\.default\[\w\],\w\),style:\w\})(?=\)\},\w\}\(\w\.default\.PureComponent\))/g,
            replace: `$1,void 0,${decoration}(this.props.src)`,
        },
    ],
    2018: [
        ...address,
        { name: "avatar decoration", match: /(hideTooltip:\w,style:\w\}\):null)(?=\)\};\w\.displayName="Avatar")/g, replace: `$1,${decoration}(t)` },
        { name: "avatar decoration by user", match: /(className:\w,style:this\.getStyle\(\)\}\)\),this\.renderStatus\(\))(?=\))/g, replace: `$1,${decoration}(this.props.user)` },
        ...plainPopout,
        ...bodyModal,
    ],
    2019: [...address, ...drawn, ...plainPopout, ...bodyModal],
    2020: [
        ...address,
        ...drawn,
        ...bodyModal,
        { name: "message avatar decoration", match: /\("img",(?=\{src:\w&&\(0,\w\.hasAnimatedAvatar\)\(\w\)\?)/g, replace: "(window.ERA.AvatarImage," },
        {
            name: "popup frame",
            match: /\((\w\.default),\{(?="aria-label":\w\.username,className:\w\.default\.userPopout)/g,
            replace: `(${framed},{eraType:$1,eraUser:this.props.user,`,
        },
    ],
    2021: [
        { name: "avatar owner", match: /return (\w\(\{endpoint:\w\.Endpoints\.AVATAR,path:"avatars",id:(\w),[^{}]*\}\)\|\|\w)(?=\})/g, replace: "return window.ERA.worn($1,$2)" },
        {
            name: "avatar decoration",
            match: /return (\w)\((\{children:)(?=\w,size:\w,onClick:\w,onKeyDown:)(?<=\{src:(\w),isSpeaking:\w\s*\}[\s\S]{0,1600})/g,
            replace: "return window.ERA.adorned($1,$3)($2",
        },
        {
            name: "changing avatar decoration",
            match: /return (\w)\((\{children:)(?=\w\("svg"[\s\S]{0,3000}?\{src:(\w),isSpeaking:)/g,
            replace: "return window.ERA.adorned($1,$3)($2",
        },
        {
            name: "message avatar decoration",
            match: /\("img",(?=\{src:\w,onClick:\w,onContextMenu:\w,onMouseDown:\w,onKeyDown:\w,"aria-hidden":!0,className:)/g,
            replace: "(window.ERA.AvatarImage,",
        },
        {
            name: "popup frame",
            match: /createElement\((\w\.default),\{ref:(?=function\(e\)\{function t\(t\)[\s\S]{0,320}?"aria-label":(\w)\.username,className:\w\.default\.userPopout)/g,
            replace: `createElement(${framed},{eraType:$1,eraUser:$2,eraRef:`,
        },
        {
            name: "profile frame",
            match: /\((\w\.ModalRoot),\{(?=\s*transitionState:\w,className:\w\.default\.root,"aria-label":\w\.default\.Messages\.USER_PROFILE_MODAL\},void 0,\w\("div",\{[^{}]*\},void 0,\w\(\w\.default,\{user:(\w))/g,
            replace: `(${framed},{eraType:$1,eraUser:$2,`,
        },
    ],
    2022: nativeDecorations,
    2023: [
        ...nativeDecorations,
        {
            name: "avatar decoration limit",
            match: /null==(\w)\.avatarDecoration\|\|\(0,\s*\w+\.\w+\)\(\1\.avatarDecoration\)\|\|\1\.isStaff\(\)\|\|\(\1\.avatarDecoration=null\)/g,
            replace: "void 0",
        },
    ],
    2024: themedCard,
    2025: themedCard,
};
