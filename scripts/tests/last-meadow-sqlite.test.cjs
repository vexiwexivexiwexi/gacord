const assert = require("node:assert/strict");
const { test } = require("node:test");
const { mkdtempSync, rmSync, writeFileSync } = require("node:fs");
const { tmpdir } = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

test("last meadow levels players up and hypesquad houses show as badges", { timeout: 90_000 }, async () => {
    if (process.env.MEADOW_TEST_CHILD !== "1") {
        const directory = mkdtempSync(path.join(tmpdir(), "gacord-meadow-test-"));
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
                    MEADOW_TEST_CHILD: "1",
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
    const { User, GorillaPlayer, GorillaCounter } = require("../../dist/database/entities");
    const { Config } = require("../../dist/util/util/Config.js");
    const meadow = require("../../dist/api/util/utility/lastMeadow.js");
    const { setHouse } = require("../../dist/api/util/utility/hypesquad.js");
    const { ownedProfileBadges } = require("../../dist/api/util/utility/profileBadges.js");
    await initDatabase();
    try {
        await Config.init();
        const user = await User.register({ username: "meadowplayer", password: "Scratch-pass-1", req: undefined });
        const badges = async () => (await ownedProfileBadges(await User.findOneByOrFail({ id: user.id }), "http://localhost:3001")).badges;
        const badge = async (id) => (await badges()).find((entry) => entry.id === id);
        const backdate = (field) => GorillaPlayer.update({ user_id: user.id }, { [field]: new Date(Date.now() - 3_600_000) });

        assert.equal(meadow.levelFromXp(0), 0);
        assert.equal(meadow.levelFromXp(100), 1);
        assert.equal(meadow.levelFromXp(281), 1);
        assert.equal(meadow.levelFromXp(282), 2);
        assert.equal(meadow.levelFromXp(10_000_000), 100);
        assert.equal(await badge("april_fools_2026"), undefined);

        await assert.rejects(meadow.startActivity(user.id, "combat"));
        await assert.rejects(meadow.selectClasses(user.id, { crafting_class: "magic_crafter", combat_class: "healer" }));
        await assert.rejects(meadow.selectClasses(user.id, { combat_class: "wizard" }));
        await meadow.selectClasses(user.id, { combat_class: "healer" });
        const picked = await meadow.selectClasses(user.id, { crafting_class: "armor_crafter" });
        assert.ok(picked.class_selected_at);
        await assert.rejects(meadow.selectClasses(user.id, { combat_class: "dps" }));

        await meadow.startActivity(user.id, "gathering");
        await assert.rejects(meadow.completeActivity(user.id, "gathering"));
        await backdate("gathering_started_at");
        const [first, second] = await Promise.allSettled([meadow.completeActivity(user.id, "gathering"), meadow.completeActivity(user.id, "gathering")]);
        assert.equal([first, second].filter((result) => result.status === "fulfilled").length, 1);
        assert.equal((await meadow.userData(user.id)).xp, 20);

        const stock = async (id) => (await GorillaCounter.findOneByOrFail({ id })).count;
        const magic = await stock("magic");
        await meadow.startActivity(user.id, "combat");
        await meadow.startActivity(user.id, "combat");
        assert.equal(await stock("magic"), magic - 1);
        await backdate("combat_started_at");
        const healed = await meadow.completeActivity(user.id, "combat");
        assert.ok(healed.changes.healers >= 2);
        assert.equal(healed.user_data.level, 1);
        await assert.rejects(meadow.startActivity(user.id, "combat"));
        assert.equal((await badge("april_fools_2026")).description, "Level 1");

        await GorillaCounter.update({ id: "metal" }, { count: 0 });
        const leather = await stock("leather");
        await assert.rejects(meadow.startActivity(user.id, "crafting"));
        assert.equal(await stock("leather"), leather);
        assert.equal((await meadow.userData(user.id)).has_started_crafting, false);

        const { trackPlaying, badgeStats } = require("../../dist/util/util/BadgeStats.js");
        const { UserBadgeStats } = require("../../dist/database/entities");
        await trackPlaying(user.id, [{ type: 0, name: "Chess" }]);
        await trackPlaying(user.id, [{ type: 0, name: "Last Meadow ONLINE" }]);
        assert.equal((await badgeStats(user.id)).games, 1);
        await UserBadgeStats.update(
            { user_id: user.id },
            { games: ["chess", "last meadow online"], playing: "Last Meadow ONLINE", playing_since: new Date(Date.now() - 7_200_000) },
        );
        assert.equal((await badgeStats(user.id)).games, 1);
        assert.ok((await badgeStats(user.id)).game_seconds < 60);
        assert.equal(await badge("game_variety"), undefined);

        await setHouse(user.id, 1);
        await setHouse(user.id, 3);
        assert.deepEqual(
            (await badges()).filter((entry) => entry.id.startsWith("hypesquad")).map((entry) => entry.id),
            ["hypesquad_house_3"],
        );
        assert.equal(Number((await User.findOneByOrFail({ id: user.id })).public_flags), 256);
        await setHouse(user.id, null);
        assert.equal(await badge("hypesquad_house_3"), undefined);
    } finally {
        await closeDatabase();
    }
});
