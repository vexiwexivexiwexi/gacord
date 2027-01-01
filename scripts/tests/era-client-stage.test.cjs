const assert = require("node:assert/strict");
const test = require("node:test");
const start = require("./era-client-harness.cjs");

const plain = (value) => JSON.parse(JSON.stringify(value));
const join = { guild_id: "100", channel_id: "13", self_mute: false, self_deaf: false };
const connect = (year) => {
    const { ERA, gateway } = start(year);
    ERA.canVideo = () => true;
    const { client, server, sent } = gateway();
    server({ op: 10, d: { heartbeat_interval: 30000 } });
    client.send(JSON.stringify({ op: 2, d: { token: "t" } }));
    server({ op: 0, s: 1, t: "READY", d: { session_id: "s", user: { id: "1", username: "alice" }, private_channels: [], guilds: [], user_settings: {} } });
    const track = { stops: 0, stop: () => track.stops++ };
    ERA.openCamera = async () => ({ getVideoTracks: () => [track] });
    const state = (channel_id) => server({ op: 0, s: 2, t: "VOICE_STATE_UPDATE", d: { guild_id: "100", channel_id, user_id: "1", session_id: "s" } });
    return { ERA, client, server, sent, track, state };
};

for (const year of ["2015", "2016"]) {
    test(`turning the camera on and off in the ${year} client tells the server`, async () => {
        const { ERA, client, sent, track, state } = connect(year);
        client.send(JSON.stringify({ op: 4, d: join }));
        assert.equal(plain(sent.at(-1)).d.self_video, false);
        state("13");
        await ERA.toggleCamera();
        assert.deepEqual(plain(sent.at(-1)), { op: 4, d: { ...join, self_video: true } });
        client.send(JSON.stringify({ op: 4, d: { ...join, self_mute: true } }));
        assert.equal(plain(sent.at(-1)).d.self_video, true);
        await ERA.toggleCamera();
        assert.deepEqual(plain(sent.at(-1)), { op: 4, d: { ...join, self_mute: true, self_video: false } });
        assert.equal(track.stops, 1);
    });

    test(`leaving a call in the ${year} client turns the camera off`, async () => {
        const { ERA, client, track, state } = connect(year);
        client.send(JSON.stringify({ op: 4, d: join }));
        state("13");
        await ERA.toggleCamera();
        state(null);
        assert.equal(ERA.cameraTrack(), null);
        assert.equal(track.stops, 1);
    });
}

test("the 2015 client watches a screen shared in its voice channel", () => {
    const { client, server, sent, state } = connect("2015");
    client.send(JSON.stringify({ op: 4, d: join }));
    state("13");
    server({ op: 0, s: 3, t: "VOICE_STATE_UPDATE", d: { guild_id: "100", channel_id: "13", user_id: "2", session_id: "x", self_stream: true } });
    assert.deepEqual(plain(sent.at(-1)), { op: 20, d: { stream_key: "guild:100:13:2" } });
});

test("the camera isn't opened outside a call", async () => {
    const { ERA, track } = connect("2016");
    await ERA.toggleCamera();
    assert.equal(ERA.cameraTrack(), null);
    assert.equal(track.stops, 1);
});
