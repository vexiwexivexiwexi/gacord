const TAG = String.raw`([\w$]+(?:\.[\w$]+)*\.discriminator)\b`;
const EDITOR = String.raw`(?<!this\.username(?:\+|,)|(?:text|content):[^;{}]{0,40}\.username(?:\+|,)|\.toString\(\)(?:\+|,))`;

module.exports = (year) => {
    const kept = year >= 2020 ? EDITOR : "";
    return [
        { name: "made-up tags", match: new RegExp(String.raw`"#",\s*${TAG}`, "g"), replace: "window.ERA.tag($1)" },
        { name: "made-up tags in text", match: new RegExp(String.raw`${kept}"#"\+${TAG}`, "g"), replace: "window.ERA.tag($1)" },
        { name: "made-up tags in older text", match: new RegExp(String.raw`"#"\)\+${TAG}`, "g"), replace: '"")+window.ERA.tag($1)' },
        { name: "made-up tags in joined text", match: new RegExp(String.raw`${kept}"#"\)\.concat\(${TAG}\)`, "g"), replace: "window.ERA.tag($1))" },
        { name: "made-up tags alone", match: new RegExp(String.raw`"#"\.concat\(${TAG}\)`, "g"), replace: "window.ERA.tag($1)" },
        { name: "made-up tags beside names", match: /(null!=(\w+)(?:&&null==\w+)?\?[^;]{0,130}?)"#",\s*\2(?=[\])])/g, replace: "$1window.ERA.tag($2)" },
        { name: "made-up tags in headings", match: /((?:HEADER_SECONDARY\},void 0,|color:"header-secondary",children:\[))"#",\s*(\w+)(?=[\])])/g, replace: "$1window.ERA.tag($2)" },
        ...(year < 2020 ? [{ name: "made-up tags in the mention action", match: /(\w\+=)"#"\+(\w)(?=\))/g, replace: "$1window.ERA.tag($2)" }] : []),
        { name: "made-up tag hint", match: /(=)"#0000"(?=[,;])/g, replace: '$1""' },
        { name: "made-up tag example", match: /(?<=[\p{L}_])\s?#0000\b/gu, replace: "" },
        { name: "friend requests by username", match: /(\/\^\(\.\+\?@\.\+\?\\\.\.\+\?\|\.\+\?#\\d\{4\})(?=\)\$\/)/g, replace: "$1|[\\w.]{1,32}" },
    ];
};
