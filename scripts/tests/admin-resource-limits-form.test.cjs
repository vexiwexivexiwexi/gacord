const assert = require("node:assert/strict");
const fs = require("node:fs");
const test = require("node:test");
const vm = require("node:vm");

test("every limit on the settings page is one the server sends and accepts", () => {
    const source = fs.readFileSync("assets/public/admin/admin.js", "utf8");
    const start = source.indexOf("const RESOURCE_LIMITS = {");
    const limits = vm.runInNewContext(`(${source.slice(source.indexOf("{", start), source.indexOf("\n};", start) + 2)})`);
    const schemas = JSON.parse(fs.readFileSync("assets/schemas.json", "utf8"));
    const accepted = schemas.AdminResourceLimitsSchema.properties;
    const settings = fs.readFileSync("src/api/routes/admin/settings.ts", "utf8");
    for (const [group, [, fields]] of Object.entries(limits)) {
        assert.ok(settings.includes(`${group}: { ...limits.${group} }`), `${group} is sent`);
        for (const [key] of fields) assert.ok(accepted[group]?.properties[key], `${group}.${key} is accepted`);
    }
});
