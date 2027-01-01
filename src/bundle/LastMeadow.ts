import express, { Application } from "express";
import fs from "node:fs";
import path from "node:path";
import { compressedStatic } from "../util/util/CompressedStatic";

const ROOT = path.join(__dirname, "..", "..");
const GAME_PATH = path.join(path.resolve(process.env.ERA_CACHE_PATH || path.join(ROOT, "assets", "cache_eras")), "last-meadow");
const BOOT_SCRIPT = path.join(ROOT, "assets", "last_meadow", "boot.js");

export const lastMeadowInstalled = () => fs.existsSync(path.join(GAME_PATH, ".version"));

const version = () => fs.readFileSync(path.join(GAME_PATH, ".version"), "utf8").slice(0, 12);

const gamePage = (env: string) => `<!doctype html>
<html lang="en" class="theme-dark">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Last Meadow Online</title>
<link rel="stylesheet" href="/last-meadow/files/game.css?v=${version()}">
<style>html,body,#app-mount{height:100%;margin:0;background:#fff}</style>
</head>
<body>
<div id="app-mount"></div>
<script>window.__OVERLAY__=false;window.__BILLING_STANDALONE__=false;Object.defineProperty(navigator,"language",{value:"en-US"});Object.defineProperty(navigator,"languages",{value:["en-US"]});</script>
${env}
<script>Object.assign(window.GLOBAL_ENV,{PUBLIC_PATH:"/last-meadow/files/",STATIC_ENDPOINT:""});</script>
<script>${fs.readFileSync(BOOT_SCRIPT, "utf8")}</script>
<script src="/last-meadow/files/game.js?v=${version()}"></script>
</body>
</html>`;

export default function LastMeadow(app: Application, clientEnv: () => string) {
    app.get("/last-meadow/files/game.js", (req, res, next) => {
        res.vary("Accept-Encoding");
        if (req.headers.range || !req.acceptsEncodings("br")) return next();
        res.set({ "Content-Encoding": "br", "Content-Type": "text/javascript; charset=utf-8" });
        res.sendFile("game.js.br", { root: GAME_PATH, dotfiles: "allow", immutable: true, maxAge: "30d" }, (error) => error && next(error));
    });
    app.use("/last-meadow/files", compressedStatic(GAME_PATH), express.static(GAME_PATH, { immutable: true, maxAge: "30d", index: false, fallthrough: false }));
    app.get("/last-meadow", (req, res) => {
        res.set("Cache-Control", "no-cache");
        if (!lastMeadowInstalled()) return res.status(404).type("txt").send("The game isn't installed yet. Run `bun run generate:last-meadow` on the server.");
        return res.set("Content-Security-Policy", "frame-ancestors 'self'").type("html").send(gamePage(clientEnv()));
    });
}
