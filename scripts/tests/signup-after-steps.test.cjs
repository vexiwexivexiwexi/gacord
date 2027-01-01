const assert = require("node:assert/strict");
const { test } = require("node:test");
const { mkdtempSync, rmSync, writeFileSync } = require("node:fs");
const { createServer } = require("node:net");
const { tmpdir } = require("node:os");
const path = require("node:path");
const { spawn } = require("node:child_process");

const freePort = () =>
    new Promise((resolve) => {
        const probe = createServer().listen(0, "127.0.0.1", () => {
            const { port } = probe.address();
            probe.close(() => resolve(port));
        });
    });

test("a signup with an invite that no longer works still signs the new account in", { timeout: 60_000 }, async () => {
    const directory = mkdtempSync(path.join(tmpdir(), "gacord-signup-test-"));
    const port = await freePort();
    const origin = `http://127.0.0.1:${port}`;
    writeFileSync(
        path.join(directory, "config.json"),
        JSON.stringify({
            general: { serverName: origin },
            api: { endpointPublic: `${origin}/api/v9` },
            cdn: { endpointPublic: origin, endpointPrivate: origin },
            gateway: { endpointPublic: origin.replace("http", "ws") },
            register: { requireCaptcha: false },
        }),
    );
    const server = spawn(process.execPath, ["dist/bundle/start.js"], {
        env: {
            ...process.env,
            PORT: String(port),
            DATABASE: `sqlite:${path.join(directory, "database.sqlite")}`,
            CONFIG_PATH: path.join(directory, "config.json"),
            PION_SFU_BIN: "",
        },
        stdio: "ignore",
    });
    try {
        for (let tries = 0; tries < 200; tries++) {
            if (
                await fetch(`${origin}/api/ping`).then(
                    (x) => x.ok,
                    () => false,
                )
            )
                break;
            await new Promise((resolve) => setTimeout(resolve, 200));
        }
        const response = await fetch(`${origin}/api/v9/auth/register`, {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ username: "late_invite", password: "Scratch-pass-9182", consent: true, date_of_birth: "2000-01-01", invite: "expired-invite" }),
        });
        const body = await response.json();
        assert.equal(response.status, 200, JSON.stringify(body));
        assert.equal(typeof body.token, "string");
    } finally {
        server.kill();
        await new Promise((resolve) => server.once("exit", resolve));
        rmSync(directory, { recursive: true, force: true });
    }
});
