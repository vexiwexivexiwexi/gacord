const assert = require("node:assert/strict");
const { test } = require("node:test");
const start = require("./era-client-harness.cjs");
const cosmetics = require("../../client/eras/cosmetics.js");

const YEARS = ["2015", "2016", "2017", "2018", "2019", "2020", "2021", "2022", "2023", "2024", "2025"];
const user = { id: "10", username: "alice", discriminator: "0", avatar: null, avatar_decoration_data: { asset: "a_sparkle", sku_id: "5" } };
const elements = (ERA) => {
    ERA.createElement = (type, props, ...children) => ({ type, props, children });
    return ERA;
};
const drawn = (Component, props) => new Component(props).render();

test("every year has rules for decorations or frames", () => {
    assert.deepEqual(Object.keys(cosmetics), YEARS);
    for (const rules of Object.values(cosmetics)) assert.ok(rules.length);
});

for (const year of ["2016", "2019", "2021"]) {
    test(`the ${year} client learns decorations from requests and drops removed ones`, () => {
        const client = start(year);
        const ERA = elements(client.ERA);
        client.request("GET", `/v${year < 2020 ? 6 : 9}/channels/1/messages`, null, [
            { id: "1", channel_id: "1", content: "hi", author: user, mentions: [], attachments: [], embeds: [] },
        ]);
        assert.match(ERA.decoration({ id: "10" }).props.src, /\/avatar-decoration-presets\/a_sparkle\.png/);
        assert.equal(ERA.decoration("http://localhost/avatars/10/x.png#u=10").props.src, ERA.decoration({ id: "10" }).props.src);
        assert.equal(ERA.decoration({ id: "11" }).props.src, undefined);
        ERA.learnCosmetics({ user: { id: "10", username: "alice" } });
        assert.ok(ERA.decoration({ id: "10" }).props.src);
        ERA.learnCosmetics({ user: { ...user, avatar_decoration_data: null } });
        assert.equal(ERA.decoration({ id: "10" }).props.src, undefined);
    });
}

test("newer clients get the decoration under the name they read", () => {
    for (const year of ["2022", "2023"]) {
        const { received } = start(year).request("GET", "/v9/users/10", null, user);
        assert.equal(received.avatar_decoration, "a_sparkle");
    }
});

test("an avatar address keeps its owner without losing the image", () => {
    const { ERA } = start("2019");
    assert.equal(ERA.worn("http://localhost/a.png?size=128", "10"), "http://localhost/a.png?size=128#u=10");
    assert.equal(ERA.worn(null, "10"), null);
    assert.equal(elements(ERA).decoration("http://localhost/icons/1/a.png"), null);
});

test("a card keeps its own element, properties and ref inside the frame", () => {
    const ERA = elements(start("2021").ERA);
    const ref = () => {};
    const card = drawn(ERA.Framed, { eraType: "section", eraUser: { id: "10" }, eraRef: ref, className: "card", children: "text" });
    assert.equal(card.props.className, "era-framed");
    assert.equal(card.children[0].type, "section");
    assert.deepEqual({ ...card.children[0].props }, { className: "card", children: "text", key: "card", ref });
    assert.equal(card.children[1].props.className, "era-frame");
    assert.equal(drawn(ERA.Framed, { className: "userPanelOuter_1" }).props.className, "era-framed era-panel");
    assert.equal(drawn(ERA.Framed, {}).children[1], null);
});

test("frame layers scale with the card and skip the ones for small cards", () => {
    const { ERA } = start("2018");
    const layers = ERA.frameLayers({
        sku: "7",
        item: {
            inner_width: 800,
            overflow_horizontal: 100,
            overflow_top: 200,
            overflow_bottom: 50,
            layers: [
                { id: "a", type: "staple", order: "front", anchor: "top" },
                { id: "b", type: "staple", order: "back", anchor: "bottom" },
                { id: "c", type: "rail", order: "back", anchor: "center" },
                { id: "d", type: "border", order: "front" },
                { id: "e", type: "staple", order: "front", anchor: "top", responsive: true },
            ],
        },
    });
    assert.equal(layers.length, 4);
    assert.deepEqual({ ...layers[0].style }, { zIndex: "4", top: "0", marginTop: "-20%" });
    assert.deepEqual({ ...layers[1].style }, { zIndex: "-1", bottom: "0", marginBottom: "-5%" });
    assert.match(layers[2].style.background, /collectibles-shop\/7\/c\/static"\) center \/ 100% auto no-repeat/);
    assert.match(layers[3].style.background, /repeat-y/);
});
