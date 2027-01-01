const assert = require("node:assert/strict");
const { test } = require("node:test");
const start = require("./era-client-harness.cjs");

const boot = (...voice) => start("2015", ...voice);
const GUILD = "100";
const ROLE = "200";

const editRole = (permissions, change) => {
    const { request } = boot();
    const [shown] = request("GET", `/guilds/${GUILD}/roles`, undefined, [{ id: ROLE, permissions }]).received;
    return request("PATCH", `/guilds/${GUILD}/roles/${ROLE}`, { permissions: change(shown.permissions) }, { id: ROLE, permissions }).sent.body.permissions;
};

test("the 2015 client keeps permissions it doesn't know when a role is edited", () => {
    const before = 2248473465835073n;
    assert.equal(
        editRole(String(before), (x) => x | 2),
        String(before | 2n),
    );
    assert.equal(
        editRole(String(before), (x) => x),
        String(before),
    );
});

test("the 2015 client never turns a legacy permission into administrator", () => {
    assert.equal(
        editRole("1024", (x) => x | 8),
        String(1024n | (1n << 28n)),
    );
    assert.equal(
        editRole("8", (x) => x),
        "8",
    );
    assert.equal(BigInt(editRole("8", (x) => x & ~2)) & 8n, 0n);
});

test("the 2015 client logs in and hides server channels it can't show", () => {
    const { request, gateway } = boot();
    const login = request("POST", "/auth/login", { email: "alice", password: "secret" }, { token: "t" });
    assert.deepEqual(login.sent, { method: "POST", url: "http://localhost/api/v9/auth/login", body: { login: "alice", password: "secret" } });

    const { client, received, server, sent } = gateway();
    server({ op: 10, d: { heartbeat_interval: 30000 } });
    client.send(JSON.stringify({ op: 2, d: { token: "t", v: 3 } }));
    assert.equal(sent[0].d.token, "t");
    const user = { id: "1", username: "alice", discriminator: "0", avatar: null };
    server({
        op: 0,
        s: 1,
        t: "READY",
        d: {
            session_id: "s",
            user,
            user_settings: { status: "online", theme: "darker" },
            private_channels: [{ id: "5", type: 1, recipients: [{ ...user, id: "2" }] }],
            guilds: [
                {
                    id: GUILD,
                    roles: [],
                    channels: [
                        { id: "10", type: 0, name: "general" },
                        { id: "11", type: 4, name: "category" },
                        { id: "12", type: 14, name: "directory" },
                        { id: "13", type: 2, name: "voice" },
                    ],
                },
            ],
            merged_members: [[{ user, roles: [] }]],
            read_state: { entries: [] },
            user_guild_settings: { entries: [] },
        },
    });
    const { d } = received[0];
    assert.deepEqual(
        d.guilds[0].channels.map((x) => [x.name, x.type]),
        [
            ["general", "text"],
            ["voice", "voice"],
        ],
    );
    assert.equal(d.private_channels[0].recipient.id, "2");
    assert.equal(d.user_settings.theme, "dark");
    assert.ok(d.heartbeat_interval);
});

test("joining a voice channel in the 2015 client reaches the server", () => {
    const join = { op: 4, d: { guild_id: GUILD, channel_id: "300", self_mute: false, self_deaf: false } };
    const { gateway, alerts } = boot();
    const { client, sent } = gateway();
    client.send(JSON.stringify(join));
    assert.deepEqual(sent.at(-1), { op: 4, d: { ...join.d, self_video: false } });
    assert.deepEqual(alerts, []);

    const missing = boot(null);
    const other = missing.gateway();
    other.client.send(JSON.stringify(join));
    assert.equal(other.sent.length, 0);
    assert.match(missing.alerts[0], /generate:era 2015/);
});

test("the 2015 voice connection speaks the current voice protocol", () => {
    const { client, received, server, socket, worker } = boot().voiceSocket();
    assert.equal(socket.url, "ws://voice.example.com/voice?v=4");
    client.send(JSON.stringify({ op: 0, d: { server_id: GUILD, user_id: "1", session_id: "s", token: "t" } }));
    assert.equal(socket.sent.at(-1).d.max_dave_protocol_version, 1);
    server({ op: 8, d: { heartbeat_interval: 5000 } });
    server({ op: 2, d: { ssrc: 7, port: 1, modes: [] } });
    assert.equal(received.at(-1).d.heartbeat_interval, 5000);
    server({ op: 6, d: 123 });
    assert.deepEqual(received.at(-1), { op: 3, d: 123 });
    server({ op: 5, d: { user_id: "2", ssrc: 9, speaking: 1 } });
    assert.deepEqual(received.at(-1), { op: 5, d: { user_id: "2", ssrc: 9, speaking: true } });
    server({ op: 12, d: { user_id: "2", audio_ssrc: 9 } });
    assert.equal(JSON.stringify(worker.messages.at(-1)), JSON.stringify({ type: "remote", value: { userId: "2", ssrc: 9, kind: "audio" } }));
});

test("the 2015 client refuses an unencrypted call", () => {
    const joined = boot().voiceSocket();
    joined.server({ op: 4, d: { sdp: "x", dave_protocol_version: 0 } });
    assert.equal(joined.socket.closed, 4004);
    assert.equal(joined.received.length, 0);

    const downgraded = boot().voiceSocket();
    downgraded.server({ op: 21, d: { protocol_version: 0, transition_id: 1 } });
    assert.equal(downgraded.socket.closed, 4004);
});
