const fs = require("node:fs/promises");
const path = require("node:path");
const zlib = require("node:zlib");
const { createHash } = require("node:crypto");

const ROOT = path.join(__dirname, "..");
const PINS = path.join(ROOT, "client", "eras.json");
const VOICE_PINS = path.join(ROOT, "client", "era-voice.json");
const OUTPUT = path.resolve(process.env.ERA_CACHE_PATH || path.join(ROOT, "assets", "cache_eras"));
const ASSET = /(?<![0-9a-f])[0-9a-f]{16,32}\.(?:png|svg|jpe?g|gif|mp3|ogg|wav|woff2?|ttf|eot|ico|webm|mp4|webp|json|lottie|wasm)\b/g;
const WORKER = /[0-9a-f]{20}\.(?:worker|worklet)\.js|\bworklet\.[0-9a-f]{16,20}\.js/g;
const WASM = /\.v\(\w+,\w+\.id,"([0-9a-f]{16,20})"/g;
const MIRROR = "https://cdn.oldcordapp.com/assets";
const EMPTY_STYLE = "31d6cfe0d16ae931b73c";
const CONCURRENCY = 16;
const STAMP = ".version";
const LOCK = path.join(OUTPUT, ".updating");
const LOCK_EXPIRY = 30 * 60 * 1000;

const sha256 = (data) => createHash("sha256").update(data).digest("hex");
const MANGLED_WITHIN = 65536;
const REPLACEMENT_CHARACTER = Buffer.from("\ufffd");
const isPage = (data) => /^\s*<(?:!doctype html|html|head|body)\b/i.test(data.subarray(0, 256).toString("latin1"));
const isMangled = (file) => {
    const data = file.subarray(0, MANGLED_WITHIN);
    const first = data.indexOf(REPLACEMENT_CHARACTER);
    return first >= 0 && data.indexOf(REPLACEMENT_CHARACTER, first + 1) >= 0;
};
const isMedia = (data, name) => data.length > 0 && !isPage(data) && (name.endsWith(".svg") || !isMangled(data));

const download = async (url, attempts = 3) => {
    for (let attempt = 1; ; attempt++) {
        try {
            const res = await fetch(url, { signal: AbortSignal.timeout(30000) });
            if (!res.ok) throw Object.assign(new Error(`HTTP ${res.status}`), { final: res.status < 500 && res.status !== 429 });
            return Buffer.from(await res.arrayBuffer());
        } catch (error) {
            if (error.final || attempt === attempts) throw new Error(`${url}: ${error.message}`);
        }
    }
};

const downloadMedia = async (sources, name) => {
    for (const source of sources) {
        const body = await download(`${source}/${name}`).catch(() => null);
        if (body && isMedia(body, name)) return body;
    }
    return null;
};

const downloadCode = async (sources, file, digest) => {
    let problem;
    for (const source of sources) {
        const body = await download(`${source}/${file}`).catch((error) => void (problem = error));
        if (!body) continue;
        if (isPage(body)) problem = new Error(`${source}/${file} is a web page instead of a client file`);
        else if (digest && sha256(body) !== digest) problem = new Error(`${file} doesn't match the pinned hash, refusing to use it`);
        else return body;
    }
    throw problem;
};

const each = async (items, run) => {
    const queue = [...items];
    await Promise.all(
        Array.from({ length: CONCURRENCY }, async () => {
            while (queue.length) await run(queue.shift());
        }),
    );
};

const untar = (archive) => {
    const files = new Map();
    for (let offset = 0; offset + 512 <= archive.length && archive[offset]; ) {
        const field = (start, length) =>
            archive
                .subarray(offset + start, offset + start + length)
                .toString("latin1")
                .split("\0")[0]
                .trim();
        const size = parseInt(field(124, 12), 8) || 0;
        files.set(path.posix.basename(field(0, 100)), archive.subarray(offset + 512, offset + 512 + size));
        offset += 512 + Math.ceil(size / 512) * 512;
    }
    return files;
};

const emojiAssets = async ({ package: url, integrity }, source) => {
    const archive = await download(url);
    if (`sha512-${createHash("sha512").update(archive).digest("base64")}` !== integrity) throw new Error("the emoji package doesn't match its pinned hash, refusing to use it");
    const drawings = untar(zlib.gunzipSync(archive));
    const modules = [...source.matchAll(/"\.\/([0-9a-f-]+\.svg)":(\d+(?:e\d+)?)/g)].map(([, name, id]) => ({ name, id: Number(id) }));
    const first = Math.min(...modules.map((x) => x.id));
    const start = source.indexOf(`.id=${first - 1}}`);
    if (start < 0) throw new Error("couldn't find the emoji list in the client");
    const hashed = [...source.slice(start).matchAll(/e\.exports=n\.p\+"([0-9a-f]{32}\.\w+)"/g)].slice(0, modules.length).map((x) => x[1]);
    if (hashed.length !== modules.length || hashed.some((x) => !x.endsWith(".svg"))) throw new Error("the emoji list in the client has an unexpected layout");
    return new Map(modules.filter((x) => drawings.has(x.name)).map((x) => [hashed[x.id - first], drawings.get(x.name)]));
};

const workerPieces = (source) => {
    const start = source.includes("importScripts") ? source.search(/\.u=\w+=>(?:""\+\(\{|"[0-9a-f]{16,20}\.js")/) : -1;
    if (start < 0) return [];
    const list = source.slice(start, source.indexOf('.js"', start) + 4);
    return [...list.matchAll(/"([0-9a-f]{16,20})(?:"|\.js")/g)].map(([, hash]) => `${hash}.js`);
};

const workerParts = (source) => {
    const hash = source.match(/\.u=\w+=>\w+\+"\."\+\w\.h\(\)\+"\.worker\.js"\s*;\s*\w\.h=\(\)=>"([0-9a-f]{20})"/)?.[1];
    return hash ? [...source.matchAll(/\b\w\.e\((\d+)\)/g)].map(([, id]) => `${id}.${hash}.worker.js`) : [];
};

const workerNames = (source) => [...(source.match(WORKER) ?? []), ...[...source.matchAll(WASM)].map((x) => `${x[1]}.module.wasm`), ...workerPieces(source)];

const pieceNames = (source) => {
    const names = new Set([
        ...[...source.matchAll(/"(\d+)"===\w\?""\+\w\+"(\.[0-9a-f]{16,20}\.(?:js|css))"/g)].map(([, id, rest]) => `${id}${rest}`),
        ...[...source.matchAll(/"(\d+)"===\w\?"(\1\.[0-9a-f]{16,20}\.(?:js|css))"/g)].map(([, , name]) => name),
    ]);
    const styles = source.slice(Math.max(0, source.indexOf(".f.css=")));
    const styled = styles.slice(styles.indexOf("/^") + 1, styles.indexOf("$/.test(") + 1);
    const hasStyle = source.includes(".f.css=") && styled.startsWith("^") ? (id) => new RegExp(styled).test(id) : () => true;
    const lists = [];
    for (const match of source.matchAll(/"?(\d+(?:e\d+)?)"?:"([0-9a-f]{16,20})",?\s*/g)) {
        const last = lists.at(-1);
        const list = last?.end === match.index ? last : { start: match.index, pieces: [] };
        if (list !== last) lists.push(list);
        list.pieces.push([Number(match[1]), match[2]]);
        list.end = match.index + match[0].length;
    }
    for (const { start, end, pieces } of lists) {
        const extension = source.slice(end, end + 16).match(/^\}\)?\[\w\]\+"(\.(?:js|css))"/)?.[1];
        if (!extension) continue;
        const numbered = /"\."\+\(?\{$/.test(source.slice(start - 8, start));
        for (const [id, hash] of pieces) if (hash !== EMPTY_STYLE && (extension === ".js" || hasStyle(id))) names.add(`${numbered ? `${id}.` : ""}${hash}${extension}`);
    }
    if (!names.size) throw new Error("couldn't find the list of code pieces in the client");
    return names;
};

const outsideJson = (code, change) => {
    const parts = [];
    let from = 0;
    for (let start; (start = code.indexOf("JSON.parse('", from)) >= 0; ) {
        let end = start + 12;
        while (end < code.length && code[end] !== "'") end += code[end] === "\\" ? 2 : 1;
        parts.push(change(code.slice(from, start)), code.slice(start, end));
        from = end;
    }
    return parts.join("") + change(code.slice(from));
};

const rewrite = (file, source, year) => {
    const { rules, css } = require(path.join(ROOT, "client", "eras", `${year}.js`));
    const list = file.endsWith(".css") ? css : rules;
    return list.reduce((code, { name, match, replace, required, literal }) => {
        const next = literal ? outsideJson(code, (part) => part.replace(match, replace)) : code.replace(match, replace);
        if (next === code && required === file) throw new Error(`${year}: the "${name}" rewrite no longer matches ${file}`);
        return next;
    }, source);
};

const voiceFiles = async () => {
    const { source, files } = JSON.parse(await fs.readFile(VOICE_PINS, "utf8"));
    const target = path.join(OUTPUT, "voice");
    await fs.mkdir(target, { recursive: true });
    for (const [file, digest] of Object.entries(files)) {
        const body = await download(`${source}/${file}`);
        if (sha256(body) !== digest) throw new Error(`${file} doesn't match the pinned hash, refusing to use it`);
        await fs.writeFile(path.join(target, file), body);
    }
    console.log("[era-client] wrote the voice encryption library");
};

const versionOf = (year, pin) => {
    const { rules, css } = require(path.join(ROOT, "client", "eras", `${year}.js`));
    const describe = (list) => list.map(({ name, match, replace, required, literal }) => [name, String(match), String(replace), required ?? null, !!literal]);
    return sha256(JSON.stringify([pin, describe(rules), describe(css)]));
};

const outdatedYears = async (pins) => {
    const years = [];
    for (const [year, pin] of Object.entries(pins)) {
        const installed = await fs.stat(path.join(OUTPUT, year)).catch(() => null);
        if (!installed) continue;
        const version = await fs.readFile(path.join(OUTPUT, year, STAMP), "utf8").catch(() => null);
        if (version !== versionOf(year, pin)) years.push(year);
    }
    return years;
};

const isRunning = (pid) => {
    try {
        process.kill(pid, 0);
        return pid !== process.pid;
    } catch (error) {
        return error.code === "EPERM";
    }
};

const lock = async () => {
    await fs.mkdir(OUTPUT, { recursive: true });
    const held = await fs.stat(LOCK).catch(() => null);
    if (held && Date.now() - held.mtimeMs < LOCK_EXPIRY && isRunning(Number(await fs.readFile(LOCK, "utf8")))) return false;
    await fs.rm(LOCK, { force: true });
    return fs.writeFile(LOCK, String(process.pid), { flag: "wx" }).then(
        () => true,
        () => false,
    );
};

const main = async () => {
    const pins = JSON.parse(await fs.readFile(PINS, "utf8"));
    const requested = process.argv.slice(2).filter((x) => !x.startsWith("--"));
    const record = process.argv.includes("--record");
    const outdated = process.argv.includes("--outdated");
    const years = outdated ? await outdatedYears(pins) : requested.length ? requested : Object.keys(pins);
    if (outdated && !years.length) return;
    if (!(await lock())) {
        if (outdated) return;
        throw new Error("another update is already running, try again when it's done");
    }
    if (outdated) console.log(`[era-client] updating ${years.join(", ")} to match this version`);
    try {
        await install(years, pins, record);
    } finally {
        await fs.rm(LOCK, { force: true });
    }
};

const install = async (years, pins, record) => {
    await voiceFiles();
    for (const year of years) {
        const pin = pins[year];
        if (!pin) throw new Error(`No client is pinned for ${year}. Pinned years: ${Object.keys(pins).join(", ")}`);
        const target = path.join(OUTPUT, year);
        const staging = `${target}.staging`;
        await fs.rm(staging, { recursive: true, force: true });
        await fs.mkdir(staging, { recursive: true });
        const assets = new Set();
        const digests = [];
        const missing = [];
        const pieces = new Set();
        const workers = new Set();
        const emoji = new Map();
        await each(Object.keys(pin.files), async (file) => {
            const body = await downloadCode([pin.source, pin.fallback], file, record ? null : pin.files[file]);
            if (record) pin.files[file] = sha256(body);
            const source = body.toString("utf8");
            for (const [name] of source.matchAll(ASSET)) assets.add(name);
            if (file === pin.emoji?.file) for (const [name, body] of await emojiAssets(pin.emoji, source)) emoji.set(name, body);
            if (file === pin.loader) for (const name of pieceNames(source)) if (!(name in pin.files)) pieces.add(name);
            if (pin.loader) for (const name of workerNames(source)) if (!pieces.has(name)) workers.add(name);
            await fs.writeFile(path.join(staging, file), rewrite(file, source, year));
        });
        await each(pieces, async (file) => {
            const body = await downloadCode([pin.source, pin.fallback], file).catch((error) => {
                if (!file.endsWith(".css") || !error.message.includes("HTTP 404")) throw error;
            });
            if (!body) return missing.push(file);
            digests.push(`${file}:${sha256(body)}`);
            const source = body.toString("utf8");
            for (const name of workerNames(source)) if (!pieces.has(name)) workers.add(name);
            for (const [name] of source.matchAll(ASSET)) assets.add(name);
            await fs.writeFile(path.join(staging, file), rewrite(file, source, year));
        });
        const parts = new Set();
        const saveWorker = async (file) => {
            const body = await downloadCode([pin.source, pin.fallback], file);
            digests.push(`${file}:${sha256(body)}`);
            const source = file.endsWith(".js") ? body.toString("utf8") : "";
            for (const name of workerParts(source)) parts.add(name);
            const own = source.replace(/(\w\.p=)"\/assets\/"/g, `$1"/era/${year}/"`);
            await fs.writeFile(path.join(staging, file), own === source ? body : own);
        };
        await each(pin.loader ? workers : [], saveWorker);
        await each(parts, saveWorker);
        const digest = pin.loader && sha256(digests.sort().join("\n"));
        if (record && pin.loader) pin.pieces = digest;
        else if (pin.loader && digest !== pin.pieces) throw new Error(`${year}: the code pieces don't match the pinned hash, refusing to use them`);
        await each(assets, async (name) => {
            const body = emoji.get(name) ?? (await downloadMedia(new Set([pin.source, pin.fallback, MIRROR]), pin.replacements?.[name] ?? name));
            if (!body) return missing.push(name);
            await fs.writeFile(path.join(staging, name), body);
        });
        await fs.writeFile(path.join(staging, STAMP), versionOf(year, pin));
        await fs.rm(target, { recursive: true, force: true });
        await fs.rename(staging, target);
        console.log(
            `[era-client] ${year}: wrote ${Object.keys(pin.files).length + pieces.size} client files and ${assets.size - missing.length} of ${assets.size} images and sounds`,
        );
        if (record) {
            const latest = JSON.parse(await fs.readFile(PINS, "utf8"));
            latest[year] = pin;
            await fs.writeFile(PINS, `${JSON.stringify(latest, null, 4)}\n`);
        }
        if (missing.length) console.warn(`[era-client] ${year}: ${missing.length} aren't available from the source: ${missing.slice(0, 5).join(", ")}`);
    }
};

if (require.main === module)
    main().catch((error) => {
        console.error(`[era-client] ${error.message}`);
        process.exit(1);
    });

module.exports = { versionOf, outdatedYears };
