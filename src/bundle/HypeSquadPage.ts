import express, { Application } from "express";
import path from "node:path";

const ROOT = path.join(__dirname, "..", "..");
const QUIZ_PATH = path.join(path.resolve(process.env.ERA_CACHE_PATH || path.join(ROOT, "assets", "cache_eras")), "hypesquad");

export default function HypeSquadPage(app: Application) {
    app.use("/hypesquad/files", express.static(QUIZ_PATH, { index: false, fallthrough: false, maxAge: "1h" }));
    app.get("/hypesquad/page.js", (req, res) => {
        res.set("Cache-Control", "no-cache");
        res.sendFile("page.js", { root: path.join(ROOT, "assets", "hypesquad"), dotfiles: "allow" });
    });
}
