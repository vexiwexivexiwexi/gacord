const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const { loadModule } = require("./helpers/route-harness.cjs");

function fixture(max = 10) {
    const rows = new Map();
    let compared = 0;
    const attempts = loadModule("src/api/util/utility/passwordAttempts.ts", {
        bcrypt: {
            compare: async (password, hash) => {
                compared++;
                return password === hash;
            },
        },
        "@spacebar/database": {
            RateLimit: {
                reserve: async (id, executor_id, max_hits, window) => {
                    const row = rows.get(id) ?? { id, hits: 0, expires_at: new Date(Date.now() + window * 1000) };
                    const admitted = row.hits < max_hits;
                    if (admitted) row.hits += 1;
                    rows.set(id, row);
                    return { admitted, limit: row };
                },
                delete: async ({ id }) => rows.delete(id),
            },
        },
        "@spacebar/util": {
            Config: { get: () => ({ automod: { login: { maxFailedAttemptsPerAccount: max, lockoutMinutes: 15 } } }) },
            FieldErrors: (fields) => Object.assign(new Error("locked"), { fields }),
        },
    });
    const attempt = (user, password) => attempts.accountPasswordMatches(user, password, "right").catch((error) => error.fields.password.code);
    return { attempt, compared: () => compared };
}

test("ten wrong passwords on a signed in account lock the check, even for the right password", async () => {
    const { attempt, compared } = fixture();
    for (let i = 0; i < 10; i++) assert.equal(await attempt("a", `wrong${i}`), false);
    assert.equal(await attempt("a", "right"), "ACCOUNT_LOGIN_LOCKED");
    assert.equal(compared(), 10);
    assert.equal(await attempt("b", "right"), true);
});

test("guesses sent together are counted before any is checked", async () => {
    const { attempt, compared } = fixture();
    await Promise.all(Array.from({ length: 200 }, (_, i) => attempt("a", `wrong${i}`)));
    assert.equal(compared(), 10);
});

test("the right password clears the count and a missing one is never counted", async () => {
    const { attempt } = fixture();
    for (let i = 0; i < 9; i++) await attempt("a", "wrong");
    for (let i = 0; i < 20; i++) assert.equal(await attempt("a", undefined), false);
    assert.equal(await attempt("a", "right"), true);
    for (let i = 0; i < 9; i++) assert.equal(await attempt("a", "wrong"), false);
    assert.equal(await attempt("a", "right"), true);
});

test("no other file compares an account password on its own", () => {
    const allowed = ["src/api/routes/auth/login.ts", "src/api/routes/auth/appeal.ts", "src/api/util/utility/passwordAttempts.ts"];
    const found = fs
        .readdirSync("src/api", { recursive: true })
        .filter((file) => file.endsWith(".ts") && fs.readFileSync(`src/api/${file}`, "utf8").includes("bcrypt.compare("))
        .map((file) => `src/api/${file}`);
    assert.deepEqual(found.sort(), allowed.sort());
});
