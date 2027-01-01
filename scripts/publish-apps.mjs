import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";

const root = path.join(import.meta.dirname, "..");
const target = "x86_64-pc-windows-gnu";
const icons = path.join(root, "desktop", "custom");

const USAGE = `Usage: bun run publish:apps [options]

  (no options)       build the Windows app and publish it
  --icon <image>     use this square PNG or SVG as the app's icon, now and in later builds
  --apk <file|link>  publish an Android app
  --ipa <file|link>  publish an iPhone app
  --windows          build the Windows app too when only --apk or --ipa is given
  --to <folder>      also copy everything to another gacord folder, such as /opt/gacord
  --check            only check that this computer can build the Windows app`;

const fail = (message) => {
    console.error(`[publish-apps] ${message}`);
    process.exit(1);
};

export const nextVersion = (versions) => {
    const parts = versions
        .map((version) => version.split(".").map(Number))
        .sort((a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2])
        .at(-1);
    return [parts[0], parts[1], parts[2] + 1].join(".");
};

export const mobileProblem = (bytes, platform) => {
    const marker = platform === "android" ? "AndroidManifest.xml" : "Payload/";
    if (bytes.subarray(0, 2).toString("latin1") === "PK" && bytes.includes(marker)) return undefined;
    return platform === "android" ? "is not an Android app (.apk)" : "is not an iPhone app (.ipa)";
};

const runs = (command, args) => spawnSync(command, args, { stdio: "ignore" }).status === 0;

const missingTools = () => {
    const missing = [];
    if (!runs("cargo", ["--version"])) missing.push("Rust:\n    curl -sSf https://sh.rustup.rs | sh -s -- -y\n    . ~/.cargo/env");
    const library = spawnSync("rustc", ["--print", "target-libdir", "--target", target], { encoding: "utf8" });
    if (library.status !== 0 || !fs.existsSync(library.stdout.trim())) missing.push(`Rust's Windows target:\n    rustup target add ${target}`);
    if (!runs("x86_64-w64-mingw32-gcc", ["--version"])) missing.push("The Windows compiler:\n    sudo apt-get install -y gcc-mingw-w64-x86-64");
    return missing;
};

const readJson = (file) => (fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) : undefined);

const main = async () => {
    let options;
    try {
        options = parseArgs({
            options: {
                icon: { type: "string" },
                apk: { type: "string" },
                ipa: { type: "string" },
                to: { type: "string" },
                windows: { type: "boolean" },
                check: { type: "boolean" },
                help: { type: "boolean" },
            },
        }).values;
    } catch (error) {
        fail(`${error.message}\n\n${USAGE}`);
    }
    if (options.help) return console.log(USAGE);

    const mobile = Object.entries({ android: options.apk, ios: options.ipa }).filter(([, value]) => value);
    const windows = options.windows || options.icon || options.check || !mobile.length;
    if (windows) {
        const missing = missingTools();
        if (missing.length) fail(`This computer can't build the Windows app yet. Install what is missing, then run this again.\n\n${missing.join("\n\n")}`);
    }
    if (options.check) return console.log("[publish-apps] everything needed to build the Windows app is installed");

    const { buildDesktop, sourceVersion, writeFile } = await import("./desktop.mjs");
    const published = path.join(root, "assets", "apps");
    const { name } = readJson(path.join(root, "desktop", "app.json"));
    if (options.to && !fs.existsSync(path.join(options.to, "assets"))) fail(`${options.to} has no assets folder, so it doesn't look like a gacord folder`);

    const releases = [];
    for (const [platform, value] of mobile) {
        if (/^https:\/\//.test(value)) {
            releases.push([platform, { url: value }]);
            continue;
        }
        if (!fs.existsSync(value)) fail(`${value} does not exist`);
        const bytes = fs.readFileSync(value);
        const problem = mobileProblem(bytes, platform);
        if (problem) fail(`${value} ${problem}`);
        releases.push([platform, { file: `${name.replace(/[^A-Za-z0-9]/g, "")}.${platform === "android" ? "apk" : "ipa"}` }, bytes]);
    }

    if (options.icon) {
        if (!fs.existsSync(options.icon)) fail(`${options.icon} does not exist`);
        const { writeIcons } = await import("./desktop-icon.mjs");
        await writeIcons(options.icon, icons);
    }
    if (windows) {
        const versions = ["desktop", "apps"].map((folder) => readJson(path.join(root, "assets", folder, "latest.json"))?.version).filter(Boolean);
        buildDesktop({
            version: nextVersion([sourceVersion(), ...versions]),
            icons: fs.existsSync(path.join(icons, "app.ico")) ? icons : undefined,
            output: published,
        });
    }
    for (const [platform, release, bytes] of releases) {
        if (bytes) writeFile(path.join(published, release.file), bytes);
        const list = path.join(published, "mobile.json");
        writeFile(list, `${JSON.stringify({ ...readJson(list), [platform]: release }, null, 4)}\n`);
        console.log(`[publish-apps] ${platform}: ${release.url ?? release.file}`);
    }
    if (options.to) {
        const copies = fs.readdirSync(published).filter((file) => !file.endsWith(".part"));
        for (const file of copies.sort((a, b) => Number(a.endsWith(".json")) - Number(b.endsWith(".json"))))
            writeFile(path.join(options.to, "assets", "apps", file), fs.readFileSync(path.join(published, file)));
        console.log(`[publish-apps] copied to ${options.to}`);
    }
    console.log("[publish-apps] done. A server running from this folder offers it right away. With Docker, run: docker compose up -d --build server");
};

if (import.meta.main) await main();
