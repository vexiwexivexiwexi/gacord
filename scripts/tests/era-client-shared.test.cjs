const assert = require("node:assert/strict");
const { test } = require("node:test");
const boot = require("./era-client-harness.cjs");

const plain = (value) => JSON.parse(JSON.stringify(value));
const refuse = (name, message = "") => {
    throw Object.assign(new Error(message), { name });
};
const unmute = (year, microphone) => {
    const client = boot(year, undefined, microphone);
    return new Promise((resolve) =>
        client.navigator.getUserMedia(
            { audio: { optional: [{ sourceId: "usb" }] } },
            (stream) => setImmediate(() => resolve({ stream, alerts: client.alerts })),
            ({ name }) => setImmediate(() => resolve({ name, alerts: client.alerts })),
        ),
    );
};

for (const year of ["2015", "2016", "2017", "2018", "2019"]) {
    test(`the ${year} client keeps its saved data apart from the current client's`, () => {
        const saved = { token: '"abc"', keybinds: '{"_state":{}}' };
        const { storage, nativeStorage } = boot(year, undefined, undefined, saved);
        assert.equal(storage.getItem("token"), '"abc"');
        assert.equal(storage.getItem("keybinds"), null);
        storage.setItem("keybinds", "[]");
        storage.superProperties = "{}";
        assert.equal(storage.keybinds, "[]");
        assert.equal(nativeStorage.keybinds, saved.keybinds);
        assert.equal(nativeStorage[`era-${year}:superProperties`], "{}");
        storage.clear();
        assert.deepEqual(
            Object.keys(nativeStorage).filter((x) => !x.includes(":hide")),
            ["keybinds"],
        );
    });

    test(`the ${year} client follows a theme or status change made in the current client`, () => {
        const { gateway } = boot(year);
        const { received, server } = gateway();
        const change = (type, proto) => server({ op: 0, s: 2, t: "USER_SETTINGS_PROTO_UPDATE", d: { partial: false, json_settings: { type, proto } } });
        change("user_settings", { appearance: { theme: "THEME_LIGHT" }, status: { status: "dnd" } });
        assert.equal(received.at(-1).t, "USER_SETTINGS_UPDATE");
        assert.deepEqual(plain(received.at(-1).d), { theme: "light", status: "dnd" });
        change("user_settings", { appearance: { theme: "THEME_MIDNIGHT" } });
        assert.deepEqual(plain(received.at(-1).d), { theme: "dark" });
        const count = received.length;
        change("frecency_settings", {});
        assert.equal(received.length, count);
    });

    test(`the ${year} client loads the widget settings from their current address`, () => {
        assert.match(boot(year).request("GET", "/guilds/1/embed").sent.url, /\/api\/v9\/guilds\/1\/widget$/);
    });

    test(`the ${year} client explains why the microphone can't be used`, async () => {
        assert.deepEqual(await unmute(year, async () => refuse("NotAllowedError", "Permission denied")), { name: "PermissionDeniedError", alerts: [] });
        assert.deepEqual(await unmute(year, async () => refuse("NotAllowedError", "Permission dismissed")), { name: "PermissionDismissedError", alerts: [] });
        assert.deepEqual(await unmute(year, async () => refuse("NotFoundError")), { name: "DevicesNotFoundError", alerts: [] });
        const busy = await unmute(year, async () => refuse("NotReadableError"));
        assert.equal(busy.name, "NotReadableError");
        assert.match(busy.alerts[0], /couldn't start the microphone/);
    });

    test(`the ${year} client falls back to the plain microphone`, async () => {
        const microphone = async ({ audio }) => (audio === true ? "plain" : refuse("OverconstrainedError"));
        assert.deepEqual(await unmute(year, microphone), { stream: "plain", alerts: [] });
    });

    test(`the ${year} client opens a connection's page without its login token in the address`, async () => {
        const asked = [];
        const answer = (reply) => async (url, options) => {
            asked.push([url, options.headers.authorization]);
            return { json: async () => reply };
        };
        const address = "http://localhost/api/connections/twitch/authorize?token=secret";
        const settle = () => new Promise((resolve) => setImmediate(resolve));

        const connected = boot(year, undefined, undefined, undefined, answer({ url: "http://localhost/link-account?state=1" }));
        connected.ERA.token = "secret";
        connected.open(address, "authorize");
        assert.equal(connected.popups[0].location, "about:blank");
        await settle();
        assert.equal(connected.popups[0].location, "http://localhost/link-account?state=1");
        assert.deepEqual(asked, [["http://localhost/api/v9/connections/twitch/authorize", "secret"]]);

        const refused = boot(year, undefined, undefined, undefined, answer({ message: "Turned off" }));
        refused.open(address);
        await settle();
        assert.equal(refused.popups[0].closed, true);
        assert.deepEqual(refused.alerts, ["Turned off"]);

        refused.open("https://example.com/");
        assert.equal(refused.popups[1].location, "https://example.com/");
    });
}
