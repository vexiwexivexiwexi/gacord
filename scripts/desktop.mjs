import { execFileSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

const root = path.join(import.meta.dirname, "..");
const source = path.join(root, "desktop");
const target = "x86_64-pc-windows-gnu";
const build = path.join(source, "target", target, "release");
const versionOf = (file) => fs.readFileSync(path.join(source, file), "utf8").match(/^version = "([^"]+)"/m)[1];

export const sourceVersion = () => {
    const version = versionOf("Cargo.toml");
    if (versionOf("setup/Cargo.toml") !== version) throw new Error("desktop/Cargo.toml and desktop/setup/Cargo.toml need the same version");
    return version;
};

export const writeFile = (file, body) => {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(`${file}.part`, body);
    fs.renameSync(`${file}.part`, file);
};

export const buildDesktop = ({ version = sourceVersion(), icons, output = path.join(root, "assets", "desktop") } = {}) => {
    const app = JSON.parse(fs.readFileSync(path.join(source, "app.json"), "utf8"));
    const env = { ...process.env, APP_VERSION: version, ...(icons && { ICON_FOLDER: icons }) };
    const cargo = (args, extra = {}) =>
        execFileSync("cargo", ["build", "--release", "--locked", "--target", target, ...args], { cwd: source, stdio: "inherit", env: { ...env, ...extra } });

    cargo(["-p", "instance-desktop"]);
    const loader = fs
        .readdirSync(path.join(build, "build"))
        .map((name) => path.join(build, "build", name, "out", "x64", "WebView2Loader.dll"))
        .find((file) => fs.existsSync(file));
    if (!loader) throw new Error("WebView2Loader.dll was not produced by the build");
    const payload = path.join(source, "target", "payload");
    fs.mkdirSync(payload, { recursive: true });
    fs.copyFileSync(path.join(build, "app.exe"), path.join(payload, "app.exe"));
    fs.copyFileSync(loader, path.join(payload, "WebView2Loader.dll"));
    cargo(["-p", "instance-desktop-setup"], { PAYLOAD_FOLDER: payload });

    const bytes = fs.readFileSync(path.join(build, "setup.exe"));
    const file = `${app.name.replace(/[^A-Za-z0-9]/g, "")}Setup.exe`;
    writeFile(path.join(output, file), bytes);
    writeFile(path.join(output, "latest.json"), `${JSON.stringify({ version, file, sha256: crypto.createHash("sha256").update(bytes).digest("hex") }, null, 4)}\n`);
    console.log(`[desktop] ${file} ${version}, ${(bytes.length / 1e6).toFixed(1)} MB`);
};

if (import.meta.main) buildDesktop();
