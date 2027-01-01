import { publishedApps } from "@spacebar/util/util/AppReleases";
import { Application, Request, Response } from "express";
import express from "express";
import fs from "node:fs";
import path from "node:path";
import { Config, instanceName } from "@spacebar/util";

const ROOT = path.join(__dirname, "..", "..");
const ERA_CACHE_PATH = path.resolve(process.env.ERA_CACHE_PATH || path.join(ROOT, "assets", "cache_eras"));
const ERA_SCRIPTS_PATH = path.join(ROOT, "assets", "era_clients");
const NOTICE_SCRIPT = path.join(ROOT, "assets", "client_patches", "65-non-affiliation.js");
const ERA_COOKIE = "client_era";
const ERA_PAGES = /^\/(?:app|login|register|channels)(?:\/|$)/;
const CURRENT_YEAR = "2026";

type Pin = { files: Record<string, string>; entry?: string[] };
const pins = (): Record<string, Pin> => JSON.parse(fs.readFileSync(path.join(ROOT, "client", "eras.json"), "utf8"));

const voiceLibrary = () => {
    const { files, module }: { files: Record<string, string>; module: number } = JSON.parse(fs.readFileSync(path.join(ROOT, "client", "era-voice.json"), "utf8"));
    const names = Object.keys(files);
    return names.every((file) => fs.existsSync(path.join(ERA_CACHE_PATH, "voice", file))) ? { files: names, module } : null;
};

const installedEras = () =>
    Object.entries(pins())
        .filter(([year, { files }]) => Object.keys(files).every((file) => fs.existsSync(path.join(ERA_CACHE_PATH, year, file))))
        .map(([year]) => year)
        .sort();

const inlineJson = (value: unknown) => JSON.stringify(value).replace(/</g, "\\u003c");
const inlineScript = (file: string) => fs.readFileSync(file, "utf8").replace(/<\/script/gi, "<\\/script");
const escapeHtml = (text: string) => text.replace(/[<>&"']/g, (c) => `&#${c.charCodeAt(0)};`);

const cookieEra = (req: Request) =>
    req.headers.cookie
        ?.split("; ")
        .find((x) => x.startsWith(`${ERA_COOKIE}=`))
        ?.slice(ERA_COOKIE.length + 1);

const eraPage = (year: string, { files: pinned, entry }: Pin) => {
    const files = Object.keys(pinned);
    const env = {
        year,
        voice: voiceLibrary(),
        current: CURRENT_YEAR,
        years: [...installedEras(), CURRENT_YEAR],
        apps: publishedApps(),
        cdnHost:
            Config.get()
                .cdn.endpointPublic?.replace(/^https?:\/\//, "")
                .replace(/\/$/, "") || null,
    };
    const styles = files
        .filter((x) => x.endsWith(".css"))
        .map((x) => `<link rel="stylesheet" href="/era/${year}/${x}?v=${Math.floor(fs.statSync(path.join(ERA_CACHE_PATH, year, x)).mtimeMs)}">`);
    const scripts = (entry ?? files.filter((x) => x.endsWith(".js") && !x.endsWith(".worker.js"))).map((x) => `<script src="/era/${year}/${x}"></script>`);
    return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(instanceName())}</title>
<link rel="icon" href="/favicon.ico">
${styles.join("\n")}
<script>window.GLOBAL_ENV=${inlineJson({ INSTANCE_NAME: instanceName() })};window.ERA=${inlineJson(env)};window.ERA.cdnHost||=location.host;window.__require=window.require;window.__OVERLAY__=false;</script>
<script>${inlineScript(path.join(ERA_SCRIPTS_PATH, "voice.js"))}</script>
<script>${inlineScript(path.join(ERA_SCRIPTS_PATH, "video.js"))}</script>
<script>${inlineScript(path.join(ERA_SCRIPTS_PATH, "stage.js"))}</script>
<script>${inlineScript(path.join(ERA_SCRIPTS_PATH, "presence.js"))}</script>
<script>${inlineScript(path.join(ERA_SCRIPTS_PATH, "core.js"))}</script>
<script>${inlineScript(path.join(ERA_SCRIPTS_PATH, "cosmetics.js"))}</script>
<script>${inlineScript(path.join(ERA_SCRIPTS_PATH, "conversations.js"))}</script>
<script>${inlineScript(path.join(ERA_SCRIPTS_PATH, "modern.js"))}</script>
<script>${inlineScript(path.join(ERA_SCRIPTS_PATH, "extras.js"))}</script>
<script>${inlineScript(path.join(ERA_SCRIPTS_PATH, "secure.js"))}</script>
<script>${inlineScript(path.join(ERA_SCRIPTS_PATH, "late.js"))}</script>
<script>${inlineScript(path.join(ERA_SCRIPTS_PATH, `${year}.js`))}</script>
<script>${inlineScript(path.join(ERA_SCRIPTS_PATH, "signup.js"))}</script>
<script>${inlineScript(NOTICE_SCRIPT)}</script>
</head>
<body>
<div id="app-mount"></div>
${scripts.join("\n")}
</body>
</html>`;
};

const branded = new Map<string, { stamp: string; body: string }>();
const brandedScript = (file: string) => {
    const name = instanceName();
    const stamp = `${name}:${fs.statSync(file).mtimeMs}`;
    const cached = branded.get(file);
    if (cached?.stamp === stamp) return cached.body;
    const escaped = JSON.stringify(name).slice(1, -1).replace(/'/g, "\\'");
    const body = fs.readFileSync(file, "utf8").replaceAll("__INSTANCE_NAME__", () => escaped);
    branded.set(file, { stamp, body });
    return body;
};

export function EraClientAssets(app: Application) {
    app.get("/era/years.json", (req, res) => {
        res.set("Cache-Control", "no-cache").json({ current: CURRENT_YEAR, years: installedEras() });
    });
    app.get("/era/none", (req, res) => {
        res.json({});
    });
    app.get("/era/voice/worker.js", (req, res) => {
        res.set("Cache-Control", "no-cache").sendFile(path.join(ERA_SCRIPTS_PATH, "voice-worker.js"));
    });
    app.get("/era/:year/:file", (req, res, next) => {
        const { year, file } = req.params;
        if (!/^[\w.-]+\.js$/.test(file) || !pins()[year]) return next();
        const source = path.join(ERA_CACHE_PATH, year, file);
        if (!fs.existsSync(source)) return void res.sendStatus(404);
        res.set("Cache-Control", "no-cache").type("js").send(brandedScript(source));
    });
    app.use(
        "/era",
        express.static(ERA_CACHE_PATH, {
            index: false,
            maxAge: "1h",
            setHeaders: (res) => {
                res.set("Content-Security-Policy", "default-src 'none'; style-src 'unsafe-inline'");
                res.set("X-Content-Type-Options", "nosniff");
            },
        }),
        (req, res) => void res.sendStatus(404),
    );
}

export const sendEraPage = (req: Request, res: Response) => {
    if (!ERA_PAGES.test(req.path) || req.query.client === "current") return false;
    if (req.path.startsWith("/register") && Object.keys(req.query).length) return false;
    const year = cookieEra(req);
    if (!year || !installedEras().includes(year)) return false;
    res.set("Cache-Control", "no-store").type("html").send(eraPage(year, pins()[year]));
    return true;
};
