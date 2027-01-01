const assert = require("node:assert/strict");
const { test } = require("node:test");
const { setTimeout: wait } = require("node:timers/promises");
const load = require("./era-client-harness.cjs");

const user = { id: "1", username: "alice", discriminator: "0", avatar: null };
const ready = {
    op: 0,
    t: "READY",
    s: 1,
    d: {
        v: 9,
        session_id: "session",
        user,
        guilds: [],
        private_channels: [],
        relationships: [],
        presences: [],
        user_settings: { status: "online" },
        read_state: [],
        user_guild_settings: [],
    },
};
const activity = { type: 0, application_id: "42", details: "Level 3", assets: { large_image: "Cover" } };
const replies = {
    "/oauth2/applications/42/rpc": { name: "Chess" },
    "/oauth2/applications/42/assets": [{ id: "777", name: "cover" }],
};
const fetch = async (url) => {
    const found = replies[String(url).split("/api/v9")[1]];
    return { ok: !!found, status: found ? 200 : 404, json: async () => found };
};

const start = (year, saved) => {
    const page = load(year, undefined, undefined, saved, fetch);
    const actions = [];
    page.ERA.dispatcher = { dispatch: (action) => actions.push(action) };
    const gateway = page.gateway();
    gateway.client.send(JSON.stringify({ op: 2, d: { token: "token" } }));
    gateway.server(ready);
    const arrpc = () => page.sockets.find((x) => x.url === "ws://127.0.0.1:1337");
    return { ...page, ...gateway, actions, arrpc };
};
const report = async (socket, value) => {
    socket.onmessage({ data: JSON.stringify({ socketId: "7", pid: 12, activity: value }) });
    await wait(5);
};

test("old clients only look for games on this computer once it's switched on", () => {
    for (const year of ["2015", "2017", "2018"]) {
        const page = start(year);
        assert.equal(page.arrpc(), undefined);
        page.ERA.games.setEnabled(true);
        assert.ok(page.arrpc());
        assert.equal(page.nativeStorage.getItem("FosscordRichPresence"), "on");
        page.ERA.games.setEnabled(false);
        assert.equal(page.ERA.games.status(), "off");
    }
});

test("clients from 2018 on put the finished activity in their own store and take it out again", async () => {
    const page = start("2018", { FosscordRichPresence: "on" });
    page.arrpc().onopen();
    await report(page.arrpc(), activity);
    const shown = JSON.parse(JSON.stringify(page.actions.at(-1)));
    assert.deepEqual([shown.type, shown.socketId, shown.pid], ["LOCAL_ACTIVITY_UPDATE", "7", 12]);
    assert.deepEqual([shown.activity.name, shown.activity.details, shown.activity.assets.large_image], ["Chess", "Level 3", "777"]);
    const count = page.actions.length;
    await report(page.arrpc(), activity);
    assert.equal(page.actions.length, count);
    page.server(ready);
    assert.equal(page.actions.at(-1).activity.name, "Chess");
    await report(page.arrpc(), null);
    assert.equal(page.actions.at(-1).activity, null);
});

test("clients before 2018 show the game's name and still send friends the whole activity", async () => {
    for (const [year, presence] of [
        ["2015", { idle_since: null, game: { name: "Chess" } }],
        ["2016", { status: "online", since: 0, afk: false, game: { name: "Chess" } }],
        ["2017", { status: "online", since: 0, afk: false, game: { name: "Chess" } }],
    ]) {
        const page = start(year, { FosscordRichPresence: "on" });
        page.arrpc().onopen();
        await report(page.arrpc(), activity);
        const running = page.actions.at(-1);
        assert.equal(running.type, "RUNNING_GAMES_CHANGE");
        assert.equal(running.games[0].gameName, "Chess");
        page.client.send(JSON.stringify({ op: 3, d: presence }));
        const sent = page.sent.at(-1);
        assert.equal(sent.op, 3);
        assert.deepEqual([sent.d.activities[0].name, sent.d.activities[0].details, sent.d.activities[0].assets.large_image], ["Chess", "Level 3", "777"]);
        page.client.send(JSON.stringify({ op: 3, d: { ...presence, game: null } }));
        assert.deepEqual(page.sent.at(-1).d.activities, []);
        await report(page.arrpc(), null);
        assert.equal(page.actions.at(-1).games.length, 0);
    }
});
