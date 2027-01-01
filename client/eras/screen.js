module.exports = (MAIN) => [
    {
        name: "camera while sharing",
        match: /(\w+)\(!1,(\{id:\w,resolution:\w,frameRate:\w,sourcePid:\w,soundshareId:\w,soundshareSession:\w\})\)\}else \1\((\w+),null\)/,
        replace: "$1($3,$2)}else window.ERA.screenSource(null),$1($3,null)",
        required: MAIN,
    },
    {
        name: "separate screen stream",
        match: /\w\.setDesktopSource\((?=null,720,30,null|\w\.id,\w\.resolution)/g,
        replace: "(function(){})(",
        required: MAIN,
    },
    {
        name: "camera state while sharing",
        match: /(\.default\.isVideoEnabled\(\))\|\|\w\.default\.isScreenSharing\(\)/g,
        replace: "$1",
        required: MAIN,
    },
];
