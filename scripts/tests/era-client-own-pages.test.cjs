const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const path = require("node:path");
const { test } = require("node:test");
const vm = require("node:vm");

const source = readFileSync(path.join(__dirname, "../../assets/era_clients/extras.js"), "utf8");

const load = (year, admin) => {
    const opened = [];
    const requests = [];
    const window = { ERA: { year }, GLOBAL_ENV: { INSTANCE_NAME: "Owned" }, open: (url) => opened.push(url) };
    const document = { createElement: () => ({ append() {}, setAttribute() {}, addEventListener() {}, style: {} }), head: { append() {} } };
    const location = { origin: "https://chat.example", protocol: "https:", host: "chat.example" };
    const fetch = async (url, options) => {
        requests.push([url, options.headers.authorization]);
        return { ok: true, status: 200, json: async () => ({ admin }) };
    };
    vm.runInNewContext(source, { window, document, location, fetch, console });
    window.ERA.createElement = (type, props) => ({ type, props });
    return { ERA: window.ERA, opened, requests };
};

test("old clients list the instance's pages and show the admin panel only to staff", async () => {
    for (const year of ["2015", "2016", "2017", "2018"]) {
        const pages = ["HANDLES", "CUSTOM_BADGE", "RICH_PRESENCE", ...(year === "2018" ? [] : ["HYPESQUAD"])];
        const member = load(year, false);
        await member.ERA.signedIn("member-token");
        assert.deepEqual(
            [...member.ERA.tabs()].map((tab) => tab.section),
            pages,
        );
        const staff = load(year, true);
        assert.equal(staff.ERA.tabs().length, pages.length);
        await staff.ERA.signedIn("staff-token");
        assert.deepEqual(staff.requests, [["https://chat.example/api/v9/users/@me/admin-access", "staff-token"]]);
        assert.deepEqual(
            [...staff.ERA.tabs()].map((tab) => tab.section),
            [...pages, "ADMIN_PANEL"],
        );
        const picked = [];
        const select = staff.ERA.selectTab((section) => picked.push(section));
        select("ADMIN_PANEL");
        select("HANDLES");
        assert.deepEqual(staff.opened, ["https://admin.chat.example/"]);
        assert.deepEqual(picked, ["HANDLES"]);
    }
});

test("2015 gets a class with a render method and later years get a function", () => {
    const Old = load("2015", false).ERA.page("HANDLES");
    assert.equal(new Old().render().props.className, "era-page windowed");
    assert.equal(load("2016", false).ERA.page("HANDLES")().props.className, "era-page windowed");
    assert.equal(load("2018", false).ERA.page("CUSTOM_BADGE")().props.className, "era-page");
});
