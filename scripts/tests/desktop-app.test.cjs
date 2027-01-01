const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { test } = require("node:test");
const express = require("express");
process.env.DATABASE ??= "sqlite::memory:";
const { default: DesktopApp, windowsGames } = require("../../dist/bundle/DesktopApp.js");
const { publishedApps } = require("../../dist/util/util/AppReleases.js");
const load = require("./era-client-harness.cjs");

const temporary = async (run) => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "desktop-app-"));
    const folders = { built: path.join(root, "built"), published: path.join(root, "published") };
    Object.values(folders).forEach((folder) => void fs.mkdirSync(folder));
    try {
        await run(folders);
    } finally {
        fs.rmSync(root, { recursive: true });
    }
};

const release = (folder, version, body) => {
    fs.writeFileSync(path.join(folder, "latest.json"), JSON.stringify({ version, file: "Setup.exe" }));
    fs.writeFileSync(path.join(folder, "Setup.exe"), body);
};

const serve = async (folders, run) => {
    const app = express();
    DesktopApp(app, folders);
    const server = app.listen(0);
    await new Promise((done) => server.once("listening", done));
    try {
        await run(`http://127.0.0.1:${server.address().port}`);
    } finally {
        server.close();
    }
};

test("the download address follows the newest installer", () =>
    temporary((folders) =>
        serve(folders, async (origin) => {
            const read = async (address) => (await fetch(`${origin}${address}`)).text();
            assert.equal((await fetch(`${origin}/download`)).status, 404);
            assert.equal((await fetch(`${origin}/desktop/latest.json`)).status, 404);
            release(folders.built, "1.0.9", "built");
            assert.equal(await read("/download"), "built");
            release(folders.published, "1.0.10", "published");
            assert.equal(await read("/download"), "published");
            assert.equal(JSON.parse(await read("/desktop/latest.json")).version, "1.0.10");
            release(folders.built, "1.1.0", "newer build");
            assert.equal(await read("/download?platform=win"), "newer build");
            assert.equal(JSON.parse(await read("/desktop/latest.json")).version, "1.1.0");
        }),
    ));

test("phones get their own app once it is published", () =>
    temporary((folders) =>
        serve(folders, async (origin) => {
            const open = (address, agent = "Windows") => fetch(`${origin}${address}`, { redirect: "manual", headers: { "user-agent": agent } });
            release(folders.built, "1.0.0", "setup");
            assert.equal((await open("/download", "Linux; Android 15")).status, 404);
            assert.deepEqual(publishedApps(folders), ["win"]);
            fs.writeFileSync(path.join(folders.published, "App.apk"), "apk");
            fs.writeFileSync(path.join(folders.published, "mobile.json"), JSON.stringify({ android: { file: "App.apk" }, ios: { url: "https://example.com/app" } }));
            assert.deepEqual(publishedApps(folders), ["win", "android", "ios"]);
            assert.equal((await open("/download", "Linux; Android 15")).headers.get("location"), "/desktop/App.apk");
            assert.equal((await open("/download", "iPhone")).headers.get("location"), "https://example.com/app");
            assert.equal((await open("/download?platform=android")).headers.get("location"), "/desktop/App.apk");
            assert.equal((await open("/download?platform=osx")).status, 404);
            assert.equal(await (await fetch(`${origin}/desktop/App.apk`)).text(), "apk");
        }),
    ));

test("publishing raises the version and refuses files that aren't apps", async () => {
    const { nextVersion, mobileProblem } = await import("../publish-apps.mjs");
    assert.equal(nextVersion(["1.0.0", "1.0.9", "1.0.10"]), "1.0.11");
    assert.equal(mobileProblem(Buffer.from("PK..AndroidManifest.xml"), "android"), undefined);
    assert.match(mobileProblem(Buffer.from("PK..AndroidManifest.xml"), "ios"), /not an iPhone app/);
    assert.match(mobileProblem(Buffer.from("hello"), "android"), /not an Android app/);
});

test("the app's game list only names Windows games", () => {
    const list = windowsGames([
        {
            id: "1",
            name: "Chess",
            executables: [
                { name: "chess.exe", os: "win32" },
                { name: "launcher.exe", os: "win32", is_launcher: true },
                { name: "chess.app", os: "darwin" },
            ],
        },
        { id: "2", name: "Mac only", executables: [{ name: "mac.app", os: "darwin" }] },
        { id: "3", name: "Added by staff", executables: [] },
    ]);
    assert.deepEqual(JSON.parse(JSON.stringify(list)), [{ id: "1", name: "Chess", executables: [{ name: "chess.exe" }] }]);
});

test("the published installer matches its checksum", () => {
    const folder = path.join(__dirname, "../../assets/desktop");
    const release = JSON.parse(fs.readFileSync(path.join(folder, "latest.json"), "utf8"));
    const digest = crypto
        .createHash("sha256")
        .update(fs.readFileSync(path.join(folder, release.file)))
        .digest("hex");
    assert.equal(digest, release.sha256);
});

test("old clients use the app's own game detection without arRPC", () => {
    for (const year of ["2015", "2018"]) {
        const link = { close() {} };
        const page = load(year, undefined, undefined, undefined, async () => ({ ok: false }), { InstanceDesktop: { games: () => link } });
        page.ERA.dispatcher = { dispatch() {} };
        const gateway = page.gateway();
        gateway.client.send(JSON.stringify({ op: 2, d: { token: "token" } }));
        gateway.server({
            op: 0,
            t: "READY",
            s: 1,
            d: {
                v: 9,
                session_id: "s",
                user: { id: "1", username: "a", discriminator: "0", avatar: null },
                guilds: [],
                private_channels: [],
                relationships: [],
                presences: [],
                user_settings: { status: "online" },
                read_state: [],
                user_guild_settings: [],
            },
        });
        link.onopen?.();
        assert.equal(page.ERA.games.isEnabled(), true);
        assert.equal(page.ERA.games.status(), "connected");
        assert.equal(
            page.sockets.some((x) => x.url.includes("1337")),
            false,
        );
    }
});

const connect = (year, theme, extra) => {
    const page = load(year, undefined, undefined, undefined, async () => ({ ok: false }), extra);
    page.ERA.dispatcher = { dispatch() {} };
    const gateway = page.gateway();
    gateway.client.send(JSON.stringify({ op: 2, d: { token: "token", properties: { os: "Windows", browser: "Chrome" } } }));
    gateway.server({
        op: 0,
        t: "READY",
        s: 1,
        d: {
            v: 9,
            session_id: "s",
            user: { id: "1", username: "a", discriminator: "0", avatar: null },
            guilds: [],
            private_channels: [],
            relationships: [],
            presences: [],
            user_settings: { status: "online", theme },
            read_state: [],
            user_guild_settings: [],
        },
    });
    return gateway;
};

test("old clients sign in as the desktop app only inside it", () => {
    for (const year of ["2015", "2018", "2021", "2025"]) {
        const browser = (extra) => connect(year, "dark", extra).sent.find((x) => x.op === 2).d.properties.browser;
        assert.equal(browser({ InstanceDesktop: { games: () => ({ close() {} }) } }), "Discord Client", year);
        assert.notEqual(browser({}), "Discord Client", year);
    }
});

test("clients without the black themes get dark instead", () => {
    for (const year of ["2015", "2018", "2019", "2020", "2021"])
        for (const [saved, shown] of [
            ["midnight", "dark"],
            ["darker", "dark"],
            ["light", "light"],
        ]) {
            const ready = connect(year, saved).received.find((x) => x.t === "READY");
            assert.equal(ready.d.user_settings.theme, shown, `${year} ${saved}`);
        }
});
