const { createHash } = require("node:crypto");
const fs = require("node:fs/promises");
const path = require("node:path");
const { promisify } = require("node:util");
const zlib = require("node:zlib");

const ROOT = path.join(__dirname, "..");
const PINS = path.join(ROOT, "client", "last-meadow.json");
const TARGET = path.join(path.resolve(process.env.ERA_CACHE_PATH || path.join(ROOT, "assets", "cache_eras")), "last-meadow");
const PUBLIC_PATH = "/last-meadow/files/";
const CONCURRENCY = 8;

const sha256 = (data) => createHash("sha256").update(data).digest("hex");

const RULES = 2;
const EDITS = [
    {
        name: "start the game instead of the app",
        find: "var __webpack_exports__=__webpack_require__(329563);__webpack_exports__=__webpack_require__.O(__webpack_exports__)})();",
        replace: "window.LAST_MEADOW_START(__webpack_require__)})();",
    },
    { name: "no prefetching", find: "__webpack_require__.f.prefetch=(t,n)=>{", replace: "__webpack_require__.f.prefetch=(t,n)=>{return;" },
    { name: "own file path", find: '__webpack_require__.p="/assets/"', replace: `__webpack_require__.p="${PUBLIC_PATH}"` },
    {
        name: "a new dragon every week",
        find: 'let f=new Date("2026-04-01T17:00:00.000+00:00").getTime(),p=new Date("2026-04-07T17:00:00.000+00:00").getTime()',
        replace: "let f=Date.now()-Date.now()%6048e5,p=f+6048e5",
    },
    { name: "http servers", find: '"https:"+window.GLOBAL_ENV.API_ENDPOINT', replace: "(location.protocol)+window.GLOBAL_ENV.API_ENDPOINT" },
];

const patchEntry = (source) => {
    for (const { name, find, replace } of EDITS) {
        if (source.split(find).length !== 2) throw new Error(`"${name}" no longer matches the game's file`);
        source = source.replace(find, () => replace);
    }
    return mirrored(source).replace(/\n\/\/# sourceMappingURL=.*\s*$/, "\n");
};

const mirrored = (text) => text.replaceAll("https://cdn.discordapp.com/assets/content/", "/content-assets/");

const localBody = (pins, file, body) => {
    if (file === pins.entry) return patchEntry(body.toString("utf8"));
    return /\.(?:js|css)$/.test(file) ? mirrored(body.toString("utf8")) : body;
};

const download = async (url) => {
    for (let attempt = 1; ; attempt++) {
        try {
            const res = await fetch(url, { signal: AbortSignal.timeout(60_000), redirect: "error" });
            if (res.ok) return Buffer.from(await res.arrayBuffer());
            throw Object.assign(new Error(`${url} answered ${res.status}`), { final: res.status === 404 });
        } catch (error) {
            if (error.final || attempt === 4) throw error;
            await new Promise((resolve) => setTimeout(resolve, 1000 * 2 ** attempt));
        }
    }
};

const stamp = (pins) => sha256(JSON.stringify([RULES, pins, EDITS]));
const installed = async (pins) => (await fs.readFile(path.join(TARGET, ".version"), "utf8").catch(() => "")) === stamp(pins);

const localName = (pins, file) => (file === pins.entry ? "game.js" : file === pins.style ? "game.css" : file);

const place = async (name, body) => {
    const partial = path.join(TARGET, `.${name}.${process.pid}.partial`);
    await fs.writeFile(partial, body);
    await fs.rename(partial, path.join(TARGET, name));
};

const install = async (pins) => {
    const queue = Object.entries(pins.files);
    const ready = [];
    const worker = async () => {
        for (let next = queue.shift(); next; next = queue.shift()) {
            const [file, digest] = next;
            const body = await download(pins.origin + file);
            if (sha256(body) !== digest) throw new Error(`${file} doesn't match the pinned hash, refusing to use it`);
            ready.push([localName(pins, file), localBody(pins, file, body)]);
        }
    };
    await Promise.all(Array.from({ length: CONCURRENCY }, worker));
    await fs.mkdir(TARGET, { recursive: true });
    for (const [name, body] of ready) await place(name, body);
    const game = ready.find(([name]) => name === "game.js")[1];
    await place("game.js.br", await promisify(zlib.brotliCompress)(game, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 9 } }));
    await place(".version", stamp(pins));
};

const main = async () => {
    const pins = JSON.parse(await fs.readFile(PINS, "utf8"));
    if (process.argv.includes("--outdated") && (await installed(pins))) return;
    await install(pins);
    console.log(`[last-meadow] installed ${Object.keys(pins.files).length} files`);
};

module.exports = { patchEntry };

if (require.main === module)
    main().catch((error) => {
        console.error("[last-meadow]", error.message);
        process.exitCode = 1;
    });
