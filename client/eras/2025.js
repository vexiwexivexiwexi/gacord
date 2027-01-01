const late = require("./late.js");

const main = "web.1e440593b9c5171e.js";

module.exports = late("2025", main, [
    {
        name: "server profile banner separate from the discovery splash",
        match: /,customBanner:null!=\(\w+=\w+\.discovery_splash\)\?\w+:null(?=\}\);)/g,
        replace: "",
        required: main,
    },
]);
