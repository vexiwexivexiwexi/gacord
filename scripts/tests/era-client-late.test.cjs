const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { test } = require("node:test");
const start = require("./era-client-harness.cjs");

const plain = (value) => JSON.parse(JSON.stringify(value));
const alice = { id: "1", username: "alice", discriminator: "0", avatar: null };
const thread = { id: "50", type: 11, name: "Party", parent_id: "10", guild_id: "100", owner_id: "1", thread_metadata: { archived: false } };

const connect = (year) => {
    const era = start(year);
    const gateway = era.gateway();
    gateway.server({ op: 10, d: { heartbeat_interval: 30000 } });
    gateway.client.send(JSON.stringify({ op: 2, d: { token: "t", capabilities: 0, compress: true } }));
    const event = (t, d) => {
        gateway.received.length = 0;
        gateway.server({ op: 0, s: 2, t, d });
        return plain(gateway.received).map((x) => [x.t, x.d]);
    };
    const [[, ready]] = event("READY", {
        session_id: "s",
        user: alice,
        private_channels: [],
        guilds: [
            {
                id: "100",
                properties: { name: "Server" },
                roles: [],
                channels: [
                    { id: "10", type: 0, name: "general", position: 0 },
                    { id: "12", type: 15, name: "forum", position: 1 },
                ],
                threads: [thread],
            },
        ],
        read_state: { entries: [{ id: "10" }] },
        user_guild_settings: { entries: [] },
    });
    return { ...era, ...gateway, event, ready };
};

for (const year of ["2020", "2021", "2022", "2023", "2024", "2025"]) {
    test(`the ${year} client signs in with the lists it understands`, () => {
        const { ready, sent } = connect(year);
        assert.deepEqual(ready.read_state, [{ id: "10" }]);
        assert.deepEqual(ready.user_guild_settings, []);
        assert.equal(sent.find((x) => x.op === 2).d.compress, false);
    });

    test(`the ${year} client talks to the instance's current API`, () => {
        assert.match(start(year).request("GET", "/v9/users/@me", null, alice).sent.url, /\/api\/v9\/users\/@me$/);
    });

    test(`the ${year} client shows a name tag only where it still had one`, () => {
        assert.equal(connect(year).ready.user.discriminator === "0", Number(year) >= 2024);
    });
}

test("2020 lists threads and forums as text channels and 2021 only forums", () => {
    const list = (year) => connect(year).ready.guilds[0].channels.map((x) => [x.id, x.type]);
    assert.deepEqual(list("2020"), [
        ["10", 0],
        ["12", 0],
        ["50", 0],
    ]);
    assert.deepEqual(list("2021"), [
        ["10", 0],
        ["12", 0],
    ]);
});

for (const year of ["2020", "2021"])
    test(`the ${year} client follows a theme change made in the current client`, () => {
        const events = connect(year).event("USER_SETTINGS_PROTO_UPDATE", {
            partial: false,
            json_settings: { type: "user_settings", proto: { appearance: { theme: "THEME_LIGHT" } } },
        });
        assert.deepEqual(
            events.find(([name]) => name === "USER_SETTINGS_UPDATE"),
            ["USER_SETTINGS_UPDATE", { theme: "light" }],
        );
    });

test("every year in the list has its rules and its own script", () => {
    const root = path.join(__dirname, "../..");
    for (const year of Object.keys(require("../../client/eras.json"))) {
        assert.ok(require(`../../client/eras/${year}.js`).rules.length, year);
        assert.ok(fs.existsSync(path.join(root, "assets/era_clients", `${year}.js`)), year);
    }
});

test("the 2024 shop only gets prices in currencies it knows", () => {
    const prices = [
        { amount: 0, currency: "usd", exponent: 2 },
        { amount: 0, currency: "discord_orb", exponent: 0 },
    ];
    const product = { sku_id: "1", prices: { 0: { country_prices: { country_code: "US", prices } } } };
    const shown = (year, url, value) => JSON.stringify(start(year).request("GET", url, null, value).received);
    for (const [url, value] of [
        ["/v9/collectibles-categories", [{ sku_id: "9", products: [product] }]],
        ["/v9/collectibles-products/1", product],
    ]) {
        assert.doesNotMatch(shown("2024", url, value), /discord_orb/);
        assert.match(shown("2024", url, value), /"currency":"usd"/);
        assert.match(shown("2025", url, value), /discord_orb/);
    }
});

test("the 2025 client keeps the server profile banner when a server update carries a discovery splash", () => {
    const rule = require("../../client/eras/2025.js").rules.find(({ name }) => name === "server profile banner separate from the discovery splash");
    const update = 'let o=d(c({},a.profile),{name:i.name,description:null!=(n=i.description)?n:"",customBanner:null!=(r=i.discovery_splash)?r:null});f.set(i.id,o)';
    assert.equal(update.replace(rule.match, rule.replace), 'let o=d(c({},a.profile),{name:i.name,description:null!=(n=i.description)?n:""});f.set(i.id,o)');
});
