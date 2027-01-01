const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const test = require("node:test");
process.env.DATABASE ??= "postgres://test:test@127.0.0.1:1/test";
const { DaveSession } = require("../../dist/webrtc/dave/DaveSession.js");
const { TlsReader, tls } = require("../../dist/webrtc/dave/Tls.js");

const CHANNEL = "1584774896867688001";
const PROPOSALS = 27;
const ANNOUNCE = 29;
const WELCOME = 30;

const empty = tls.opaque(Buffer.alloc(0));
const keyPackage = (userId) =>
    Buffer.concat([
        tls.u16(1),
        tls.u16(2),
        empty,
        empty,
        empty,
        tls.u16(1),
        tls.opaque(tls.u64(BigInt(userId))),
        empty,
        empty,
        empty,
        empty,
        empty,
        tls.u8(2),
        empty,
        empty,
        empty,
        empty,
    ]);
const refOf = (message) =>
    crypto
        .createHash("sha256")
        .update(Buffer.concat([tls.opaque("MLS 1.0 Proposal Reference"), tls.opaque(message.subarray(2))]))
        .digest();
const commit = (epoch, sender, refs) =>
    Buffer.concat([
        tls.u16(1),
        tls.u16(1),
        tls.opaque(tls.u64(BigInt(CHANNEL))),
        tls.u64(BigInt(epoch)),
        tls.u8(1),
        tls.u32(sender),
        empty,
        tls.u8(3),
        tls.vector(refs.map((ref) => Buffer.concat([tls.u8(2), tls.opaque(ref)]))),
        tls.u8(0),
        empty,
        empty,
        empty,
        Buffer.from("welcome"),
    ]);

const readProposals = (body) => {
    const reader = new TlsReader(body.subarray(1));
    return reader.vector((list) => {
        const start = list.offset;
        list.bytes(4);
        list.opaque();
        list.bytes(8 + 1 + 4);
        list.opaque();
        list.u8();
        if (list.u16() === 3) list.u32();
        else {
            list.bytes(4);
            for (let i = 0; i < 3; i++) list.opaque();
            list.u16();
            for (let i = 0; i < 6; i++) list.opaque();
            list.u8();
            for (let i = 0; i < 4; i++) list.opaque();
        }
        list.opaque();
        return refOf(Buffer.from(list.since(start)));
    });
};

let rooms = 0;
const call = () => {
    const room = `membership-${rooms++}`;
    const session = DaveSession.get(room, CHANNEL);
    const join = async (userId) => {
        const user = { inbox: [], proposals: [] };
        user.socket = {
            user_id: userId,
            readyState: 1,
            encoding: "json",
            version: 7,
            send: (data, done) => {
                if (Buffer.isBuffer(data)) {
                    user.inbox.push(data[0]);
                    if (data[0] === PROPOSALS && data[1] === 0) user.proposals.push(...readProposals(data.subarray(1)));
                    if (data[0] === ANNOUNCE || data[0] === WELCOME) user.proposals = [];
                }
                done?.();
            },
        };
        await session.join(user.socket);
        await session.onKeyPackage(user.socket, keyPackage(userId));
        user.commit = (epoch, leaf, refs = user.proposals) => session.onCommitWelcome(user.socket, commit(epoch, leaf, [...refs]));
        user.leave = () => session.leave(userId, user.socket);
        return user;
    };
    return { session, join };
};
const four = async () => {
    const { session, join } = call();
    const users = [await join("1001"), await join("1002")];
    await users[0].commit(0, 0);
    for (const [epoch, id] of [
        [1, "1003"],
        [2, "1004"],
    ]) {
        users.push(await join(id));
        await users[0].commit(epoch, 0);
    }
    for (const user of users) user.inbox.length = 0;
    return { session, join, users };
};

test("a commit that misses a later departure isn't announced", async (t) => {
    const { users } = await four();
    t.after(() => Promise.all(users.map((x) => x.leave())));
    const [first, second, third, fourth] = users;
    await second.leave();
    const early = [...first.proposals];
    await third.leave();
    assert.equal(early.length, 1);
    assert.equal(first.proposals.length, 2);

    await first.commit(3, 0, early);
    assert.ok(!first.inbox.includes(ANNOUNCE) && !fourth.inbox.includes(ANNOUNCE));
    await first.commit(3, 0);
    assert.equal(first.inbox.filter((op) => op === ANNOUNCE).length, 1);
    assert.equal(fourth.inbox.filter((op) => op === ANNOUNCE).length, 1);
});

test("a commit that misses a later arrival isn't announced", async (t) => {
    const { join } = call();
    const users = [await join("1001"), await join("1002")];
    t.after(() => Promise.all(users.map((x) => x.leave())));
    const early = [...users[0].proposals];
    users.push(await join("1003"));
    await users[0].commit(0, 0, early);
    assert.ok(!users[1].inbox.includes(WELCOME));
    await users[0].commit(0, 0);
    assert.ok(users[1].inbox.includes(WELCOME) && users[2].inbox.includes(WELCOME));
});

test("someone who reconnects gets a welcome and none of the old group's changes", async (t) => {
    const { users, join } = await four();
    const again = await join("1002");
    t.after(() => Promise.all([users[0], again, users[2], users[3]].map((x) => x.leave())));
    assert.ok(!again.inbox.includes(PROPOSALS));
    await users[0].commit(3, 0);
    assert.ok(again.inbox.includes(WELCOME) && !again.inbox.includes(ANNOUNCE));
    assert.ok(users[3].inbox.includes(ANNOUNCE));
});

test("someone who reconnects before being let in doesn't get the old invitation", async (t) => {
    const { join } = call();
    const first = await join("1001");
    await join("1002");
    const early = [...first.proposals];
    const again = await join("1002");
    t.after(() => Promise.all([first, again].map((x) => x.leave())));
    await first.commit(0, 0, early);
    assert.ok(!again.inbox.includes(WELCOME));
    await first.commit(0, 0, first.proposals.slice(-1));
    assert.ok(again.inbox.includes(WELCOME));
});
