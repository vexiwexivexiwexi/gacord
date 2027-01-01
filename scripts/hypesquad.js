const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");

const ROOT = path.join(__dirname, "..");
const pins = require("../client/eras.json")["2018"];
const OUT = path.join(path.resolve(process.env.ERA_CACHE_PATH || path.join(ROOT, "assets", "cache_eras")), "hypesquad");
const TEXT_FILE = pins.entry.at(-1);
const ART = {
    "crest-1.svg": { file: "59419b0683ef50f5e8ecd8748ecbcfeb.svg", hash: "efc717a7dd1d30f0151468edc87a80ee244c7e81b5905e4ef19c0947ad5779e1" },
    "crest-2.svg": { file: "0f1eadc1ec3616e0b1c9ce515ee5683a.svg", hash: "20b092da68033cbd2328d17c6fe45a80787eba9f1323ded867e00a399b0b914c" },
    "crest-3.svg": { file: "ac89ab7dd6f700d02b0ac958b98a3309.svg", hash: "5f05d1ddcd49680cc900436a17dfadcaa95dd1f290a508b2dab83f6be5dbc612" },
    "result-1.svg": { file: "a359371246d6353de6bc32715e092eba.svg", hash: "10e3070410cea9f0432c453f869691039daf8098708a95f02b8784aaf7a2d5d8" },
    "result-2.svg": { file: "8c59bddd746488fe8acf23d8d36c1a60.svg", hash: "0aba81df4a8aee8c52bd8c8de2ab543ba8d9381eeed5b72220b087e9df6223b7" },
    "result-3.svg": { file: "07ed671b6c823a6cae5be39860ac8bf0.svg", hash: "4f5ce7c82a9bea0c63a7885d551d2aa20ac3b5046e1aa51fb1c6a2b11e085b30" },
};
const QUESTIONS = 15;
const VERSION = "1";

const download = async (name, hash) => {
    for (const source of [pins.source, pins.fallback]) {
        const response = await fetch(`${source}/${name}`, { signal: AbortSignal.timeout(60_000) }).catch(() => null);
        if (!response?.ok) continue;
        const body = Buffer.from(await response.arrayBuffer());
        if (crypto.createHash("sha256").update(body).digest("hex") === hash) return body;
    }
    throw new Error(`couldn't download ${name}`);
};

const readMessages = (source) => {
    const messages = {};
    for (const [, key, value] of source.matchAll(/\b(HYPESQUAD_[A-Z0-9_]+):("(?:[^"\\]|\\.)*")/g)) messages[key] ??= JSON.parse(value);
    const missing = Array.from({ length: QUESTIONS }, (_, index) => `HYPESQUAD_QUESTION_${index}_PROMPT`).filter((key) => !messages[key]);
    if (missing.length) throw new Error(`the quiz text is incomplete: ${missing.join(", ")}`);
    return messages;
};

const main = async () => {
    const stamp = path.join(OUT, ".version");
    if (process.argv.includes("--outdated") && fs.existsSync(stamp) && fs.readFileSync(stamp, "utf8") === VERSION) return;
    const [text, ...art] = await Promise.all([download(TEXT_FILE, pins.files[TEXT_FILE]), ...Object.values(ART).map(({ file, hash }) => download(file, hash))]);
    fs.mkdirSync(OUT, { recursive: true });
    fs.writeFileSync(path.join(OUT, "text.json"), JSON.stringify(readMessages(text.toString("utf8"))));
    Object.keys(ART).forEach((name, index) => fs.writeFileSync(path.join(OUT, name), art[index]));
    fs.writeFileSync(stamp, VERSION);
    console.log("[hypesquad] installed the quiz");
};

module.exports = { readMessages };

if (require.main === module)
    main().catch((error) => {
        console.error(`[hypesquad] ${error.message}`);
        process.exit(1);
    });
