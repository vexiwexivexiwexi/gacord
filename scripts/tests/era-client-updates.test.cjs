const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const test = require("node:test");

const cache = fs.mkdtempSync(path.join(os.tmpdir(), "era-updates-"));
process.env.ERA_CACHE_PATH = cache;
const { versionOf, outdatedYears } = require("../era-client.js");
const pins = require("../../client/eras.json");

test("only installed years from another version are outdated", async (t) => {
    t.after(() => fs.rmSync(cache, { recursive: true, force: true }));
    for (const year of ["2016", "2018", "2024"]) fs.mkdirSync(path.join(cache, year));
    fs.writeFileSync(path.join(cache, "2018", ".version"), versionOf("2018", pins["2018"]));
    fs.writeFileSync(path.join(cache, "2024", ".version"), "older");
    assert.deepEqual(await outdatedYears(pins), ["2016", "2024"]);
});

test("every year has its own version and a changed pin changes it", () => {
    const versions = Object.entries(pins).map(([year, pin]) => versionOf(year, pin));
    assert.equal(new Set(versions).size, versions.length);
    assert.notEqual(versionOf("2018", { ...pins["2018"], source: "https://example.com" }), versionOf("2018", pins["2018"]));
});
