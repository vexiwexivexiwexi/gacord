module.exports = [
    { name: "claimed accounts", match: /(isClaimed(?:=function)?\(\)\{return )null!=this\.email(?:\|\|null!=this\.phone)?(?=\})/g, replace: "$1!0" },
    { name: "claimed account forms", match: /\b((?:isC|c)laimed:)null!=(\w+)\.email(?:&&""!==\2\.email)?/g, replace: "$1!0" },
    { name: "unclaimed account notice", match: /null!=(\w+)&&null==\1\.email(?=\?[\w$.]+\.type=[\w$.]+\.UNCLAIMED_ACCOUNT|\)[^;]{0,60}UNCLAIMED_ACCOUNT)/g, replace: "!1" },
    { name: "house quiz without a verified email", match: /(getHouseMembership\(\),isClaimed:(?:!0|\w+\.isClaimed\(\)),isVerified:)\w+\.verified/g, replace: "$1!0" },
];
