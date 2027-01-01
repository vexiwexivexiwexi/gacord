import { DetectableGames } from "@spacebar/api/util/utility/games";
import { APP_FOLDERS, appDownload, platformOf, windowsRelease } from "@spacebar/util/util/AppReleases";
import express, { Application } from "express";

interface Executable {
    name: string;
    os?: string;
    is_launcher?: boolean;
    arguments?: string;
}

interface ListedGame {
    id: string;
    name: string;
    executables?: unknown[];
}

export const windowsGames = (games: ListedGame[]) =>
    games.flatMap(({ id, name, executables }) => {
        const programs = ((executables ?? []) as Executable[])
            .filter((program) => typeof program?.name === "string" && program.os === "win32" && !program.is_launcher)
            .map((program) => ({ name: program.name, arguments: program.arguments }));
        return programs.length ? [{ id, name, executables: programs }] : [];
    });

export default function DesktopApp(app: Application, folders = APP_FOLDERS) {
    let list: { games: ListedGame[]; body: string } | undefined;
    app.get("/desktop/games.json", async (req, res) => {
        const { games } = await DetectableGames.load();
        if (list?.games !== games) list = { games, body: JSON.stringify(windowsGames(games)) };
        res.set("Cache-Control", "public, max-age=3600").type("json").send(list.body);
    });
    app.get("/desktop/latest.json", (req, res) => {
        const found = windowsRelease(folders);
        if (!found) return res.sendStatus(404);
        return res.set("Cache-Control", "no-cache").json(found.release);
    });
    const files = [folders.built, folders.published].map((folder) => express.static(folder, { index: false, setHeaders: (res) => void res.set("Cache-Control", "no-cache") }));
    app.use("/desktop", (req, res, next) => {
        const [first, second] = windowsRelease(folders)?.folder === folders.built ? files : [...files].reverse();
        first(req, res, (error) => (error ? next(error) : second(req, res, next)));
    });
    app.use("/desktop", (req, res) => res.sendStatus(404));
    app.get("/download", (req, res, next) => {
        const { platform } = req.query;
        const target = appDownload(typeof platform === "string" ? platform : platformOf(req.get("user-agent")), folders);
        if (!target) return next();
        return res.set("Cache-Control", "no-cache").redirect(target);
    });
}
