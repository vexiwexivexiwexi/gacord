const assert = require("node:assert/strict");
const { test } = require("node:test");
const { mkdtempSync, rmSync, writeFileSync } = require("node:fs");
const { tmpdir } = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

test("a connected account belongs to one person and play time counts every connected client", { timeout: 90_000 }, async () => {
    if (process.env.CONNECTIONS_TEST_CHILD !== "1") {
        const directory = mkdtempSync(path.join(tmpdir(), "gacord-connections-test-"));
        try {
            writeFileSync(
                path.join(directory, "config.json"),
                JSON.stringify({
                    general: { serverName: "http://localhost:3001" },
                    api: { endpointPublic: "http://localhost:3001/api/v9" },
                    cdn: { endpointPublic: "http://localhost:3001", endpointPrivate: "http://localhost:3001" },
                    gateway: { endpointPublic: "ws://localhost:3001" },
                }),
            );
            const result = spawnSync(process.execPath, ["test", __filename], {
                env: {
                    ...process.env,
                    CONNECTIONS_TEST_CHILD: "1",
                    APPLY_DB_MIGRATIONS: "true",
                    DB_LOGGING: "",
                    DATABASE: `sqlite:${path.join(directory, "database.sqlite")}`,
                    DB_SYNC: "",
                    CONFIG_PATH: path.join(directory, "config.json"),
                },
                encoding: "utf8",
                timeout: 85_000,
            });
            assert.equal(result.status, 0, result.stdout + result.stderr);
        } finally {
            rmSync(directory, { recursive: true, force: true });
        }
        return;
    }
    const { initDatabase, closeDatabase } = require("../../dist/database");
    const { User, ConnectedAccount, Session, UserBadgeStats } = require("../../dist/database/entities");
    const { Config } = require("../../dist/util/util/Config.js");
    const { claimNamedConnection, claimProvenConnection } = require("../../dist/util/connections/ConnectionClaims.js");
    const { trackSessionsPlaying } = require("../../dist/util/util/BadgeStats.js");
    const { publicActivity } = require("../../dist/util/util/Presence.js");
    await initDatabase();
    try {
        await Config.init();
        const [first, second, third] = await Promise.all(
            ["linkone", "linktwo", "linkthree"].map((username) => User.register({ username, password: "Scratch-pass-1", req: undefined })),
        );
        const account = (user, external_id, name) => ({ user_id: user.id, type: "github", external_id, name });
        const owners = async () => (await ConnectedAccount.find()).map((row) => `${row.user_id}:${row.external_id}`);

        const race = await Promise.allSettled([first, second, third].map((user) => claimNamedConnection(account(user, "octo_cat", "Octo_Cat"))));
        assert.equal(race.filter((result) => result.status === "fulfilled").length, 1);
        await claimNamedConnection(account(second, "octoxcat", "octoXcat"));

        await claimProvenConnection(account(third, "99", "octo_cat"));
        assert.deepEqual((await owners()).sort(), [`${second.id}:octoxcat`, `${third.id}:99`].sort());
        await assert.rejects(claimProvenConnection(account(first, "99", "renamed")), /already connected/);
        await assert.rejects(claimNamedConnection(account(first, "octo_cat", "OCTO_CAT")), /already connected/);

        const session = (session_id, name) =>
            Session.create({
                user_id: first.id,
                session_id,
                status: "online",
                client_status: { web: "online" },
                client_info: {},
                activities: name ? [{ name, type: 0, application_id: "1", metadata: { button_urls: ["https://example.com/secret"] } }] : [],
            }).save();
        const stats = () => UserBadgeStats.findOneByOrFail({ user_id: first.id });
        const playing = await session("playing", "Chess");
        await trackSessionsPlaying(first.id);
        await session("phone");
        await trackSessionsPlaying(first.id);
        assert.equal((await stats()).playing, "Chess");
        await session("laptop", "Halo");
        await trackSessionsPlaying(first.id);
        assert.deepEqual((await stats()).games.sort(), ["chess", "halo"]);

        const shown = publicActivity(playing, playing.activities[0]);
        assert.equal(JSON.stringify(shown).includes("secret"), false);
        assert.equal(JSON.stringify(shown).includes('"playing"'), false);
        assert.deepEqual(shown.content_classification, { loaded: true, data: null });
    } finally {
        await closeDatabase();
    }
});
