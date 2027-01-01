const assert = require("node:assert/strict");
const { test } = require("node:test");
const { mkdtempSync, rmSync, writeFileSync } = require("node:fs");
const { tmpdir } = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAACAAAAAgCAYAAABzenr0AAAALUlEQVR4nO3OIQEAAAwCMPrneT8eAzMxv/TSpQgICAgICAgICAgICAgICKwDDxBdyJdXyn87AAAAAElFTkSuQmCC";
const SIGNATURE = "5VERv8NMvzbJMEkV8xnrLkEaWRtSz9CosKDYjCJjBRnbJLgp8uirBgmQpjKhoR4tjF3ZpRzrFmBV6UjKdiSZkQUW";

test("custom badge orders notify the reviewer and give the badge only once approved", { timeout: 90_000 }, async () => {
    if (process.env.BADGE_ORDERS_TEST_CHILD !== "1") {
        const directory = mkdtempSync(path.join(tmpdir(), "gacord-badge-orders-test-"));
        try {
            writeFileSync(
                path.join(directory, "config.json"),
                JSON.stringify({
                    general: { serverName: "http://localhost:3001" },
                    api: { endpointPublic: "http://localhost:3001/api/v9" },
                    cdn: { endpointPublic: "http://localhost:3001", endpointPrivate: "http://localhost:3001" },
                    gateway: { endpointPublic: "ws://localhost:3001" },
                    badgeStore: { reviewerUsername: "badge_reviewer", priceUsd: "15" },
                }),
            );
            const result = spawnSync(process.execPath, ["test", __filename], {
                env: {
                    ...process.env,
                    BADGE_ORDERS_TEST_CHILD: "1",
                    APPLY_DB_MIGRATIONS: "true",
                    DB_LOGGING: "",
                    DATABASE: `sqlite:${path.join(directory, "database.sqlite")}`,
                    DB_SYNC: "",
                    CONFIG_PATH: path.join(directory, "config.json"),
                },
                encoding: "utf8",
                timeout: 85_000,
            });
            assert.equal(result.status, 0, result.stdout + result.stderr);
        } finally {
            rmSync(directory, { recursive: true, force: true });
        }
        return;
    }
    const { initDatabase, closeDatabase } = require("../../dist/database");
    const { User, BadgeOrder, Badge, Message } = require("../../dist/database/entities");
    const { Config } = require("../../dist/util/util/Config.js");
    const cdn = require("../../dist/util/util/cdn.js");
    const uploads = [];
    cdn.handleFile = async (where, body) => {
        if (!body?.startsWith("data:")) return undefined;
        uploads.push(where);
        return "0123456789abcdef0123456789abcdef";
    };
    let solRate = 50;
    const chain = new Map();
    const realFetch = global.fetch;
    global.fetch = async (url, init) => {
        if (String(url).includes("solana.com")) {
            if (chain === null || chain.offline) throw new Error("offline");
            const [signature] = JSON.parse(init.body).params;
            return Response.json({ jsonrpc: "2.0", id: 1, result: chain.get(signature) ?? null });
        }
        if (solRate === null) throw new Error("offline");
        if (!String(url).includes("coingecko")) return new Response("{}", { status: 500 });
        return Response.json({ solana: { usd: solRate } });
    };
    let paymentNumber = 0;
    const pay = (address, lamports, { err = null, at = Date.now() } = {}) => {
        const signature = `${SIGNATURE.slice(0, -2)}${"123456789"[Math.floor(paymentNumber / 9)]}${"123456789"[paymentNumber++ % 9]}`;
        chain.set(signature, {
            blockTime: Math.floor(at / 1000),
            meta: { err, preBalances: [9_000_000_000, 1_000], postBalances: [9_000_000_000 - Number(lamports), 1_000 + Number(lamports)] },
            transaction: { message: { accountKeys: [{ pubkey: "11111111111111111111111111111111" }, { pubkey: address }] } },
        });
        return signature;
    };
    const store = require("../../dist/api/util/utility/badgeStore.js");
    const solPrice = require("../../dist/api/util/utility/solPrice.js");
    solPrice.resetSolPrice();
    try {
        await initDatabase();
        await Config.init();
        store.paymentWait.timeoutMs = 0;
        const buyer = await User.register({ username: "badge_buyer", password: "badge-test-only" });
        const other = await User.register({ username: "badge_other", password: "badge-test-only" });
        const reviewer = await User.register({ username: "badge_reviewer", password: "badge-test-only" });
        const { toLamports } = require("../../dist/api/util/utility/solanaPayments.js");
        const ORIGIN = "https://chat.example";
        const ADDRESS = "FcgfJdjmkc74b4SMPykv5yK34yqFCcUX7UUvHV2T9M5F";
        const OTHER_ADDRESS = "7WcsYahvsTVy7oQ4aYuuN8gxsgsbRhGpMoPT9o2FtYfq";
        const place = (user, body) => {
            store.resetPaymentChecks();
            return store.createBadgeOrder(user.id, body, ORIGIN);
        };
        const quoteLamports = async (user) => toLamports((await store.badgeStoreInfo(user.id)).amount_sol);
        const custom = (description, tx_signature) => ({ description, icon_data: PNG, tx_signature });

        const info = await store.badgeStoreInfo(buyer.id);
        assert.equal(info.enabled, true);
        assert.equal(info.address, ADDRESS);
        assert.equal(info.amount_usd, "15.00");
        assert.equal(info.sol_usd, "50.00");
        assert.match(info.amount_sol, /^0\.3000\d{1,4}$/);
        assert.equal((await store.badgeStoreInfo(buyer.id)).amount_sol, info.amount_sol);
        const seeded = info.badges.map((x) => x.description);
        assert.ok(seeded.includes("HypeSquad Brilliance"));
        assert.ok(!seeded.some((text) => /staff|moderator/i.test(text)));
        await Badge.clear();

        await assert.rejects(place(buyer, custom(" ", SIGNATURE)), /description/);
        await assert.rejects(place(buyer, { description: "Hi", icon_data: "nope", tx_signature: SIGNATURE }), /icon_data/);
        await assert.rejects(place(buyer, custom("Hi", undefined)), /signature/);
        await assert.rejects(place(buyer, custom("Hi", "not a signature")), /signature/);
        await assert.rejects(place(buyer, custom("Hi", SIGNATURE)), /isn't on the Solana blockchain/);
        await assert.rejects(store.createBadgeOrder(buyer.id, custom("Hi", SIGNATURE), ORIGIN), (err) => err.code === 429);
        const due = await quoteLamports(buyer);
        await assert.rejects(place(buyer, custom("Hi", pay(ADDRESS, due, { err: { InstructionError: [0, "Custom"] } }))), /failed/);
        await assert.rejects(place(buyer, custom("Hi", pay(ADDRESS, 1n))), /exact amount/);
        await assert.rejects(place(buyer, custom("Hi", pay(OTHER_ADDRESS, due))), /exact amount/);
        await assert.rejects(place(buyer, custom("Hi", pay(ADDRESS, due, { at: Date.now() + 2 * 60 * 60_000 }))), /after the price ran out/);
        await assert.rejects(place(buyer, custom("Hi", pay(ADDRESS, due, { at: Date.now() - 60 * 60_000 }))), /after the price ran out/);
        chain.offline = true;
        await assert.rejects(place(buyer, custom("Hi", SIGNATURE)), (err) => err.code === 503);
        chain.offline = false;
        assert.equal(await BadgeOrder.count(), 0);
        assert.deepEqual(uploads, []);

        const late = pay(ADDRESS, 1n);
        const landing = chain.get(late);
        chain.delete(late);
        Object.assign(store.paymentWait, { timeoutMs: 5_000, intervalMs: 50 });
        setTimeout(() => chain.set(late, landing), 200);
        await assert.rejects(place(buyer, custom("Hi", late)), /exact amount/);
        store.paymentWait.timeoutMs = 0;

        const paid = pay(ADDRESS, due);
        assert.notEqual(await quoteLamports(other), due);
        await assert.rejects(place(other, custom("Stolen", paid)), /exact amount/);
        const order = await place(buyer, custom("  Early   Supporter ", `https://solscan.io/tx/${paid}`));
        assert.equal(order.description, "Early Supporter");
        assert.equal(order.status, "pending");
        assert.equal(toLamports(order.amount_sol), due);
        assert.equal(order.amount_usd, "15.00");
        assert.equal(order.tx_signature, paid);
        assert.ok(order.payment_verified_at);
        assert.deepEqual(uploads, ["/badge-icons"]);
        await assert.rejects(place(buyer, custom("Again", paid)), /already used/);
        assert.notEqual(await quoteLamports(buyer), due);

        const notice = await Message.findOneOrFail({ where: { content: require("typeorm").Like("%New custom badge order%") } });
        assert.match(notice.content, new RegExp(`solscan\\.io/tx/${paid}`));
        assert.match(notice.content, /https:\/\/chat\.example\/admin\/#\/badge-orders/);
        const channelUsers = await require("../../dist/database/entities").Recipient.find({ where: { channel_id: notice.channel_id } });
        assert.ok(channelUsers.some((r) => r.user_id === reviewer.id));

        assert.deepEqual((await User.findOneByOrFail({ id: buyer.id })).badge_ids ?? [], []);
        const approved = await store.reviewBadgeOrder(order.id, reviewer.id, "approve", "enjoy");
        assert.equal(approved.status, "approved");
        assert.equal(approved.reviewed_by, reviewer.id);
        const badge = await Badge.findOneByOrFail({ id: approved.badge_id });
        assert.equal(badge.description, "Early Supporter");
        assert.deepEqual((await User.findOneByOrFail({ id: buyer.id })).badge_ids, [badge.id]);
        await assert.rejects(store.reviewBadgeOrder(order.id, reviewer.id, "approve"), /already approved/);

        const second = await place(buyer, custom("Second", pay(ADDRESS, await quoteLamports(buyer))));
        const rejected = await store.reviewBadgeOrder(second.id, reviewer.id, "reject");
        assert.equal(rejected.status, "rejected");
        assert.equal(rejected.badge_id, null);
        assert.equal((await User.findOneByOrFail({ id: buyer.id })).badge_ids.length, 1);

        await Badge.create({ id: "1", description: "Staff", icon: "staff" }).save();
        await Badge.create({ id: "500", description: "Bug Hunter", icon: "bug" }).save();
        await Badge.create({ id: "501", description: "Partner", icon: "partner" }).save();
        await Badge.create({ id: "502", description: "Gacord Moderator", icon: "mod" }).save();
        const forSale = async () => (await store.badgeStoreInfo(buyer.id)).badges.map((x) => x.id);
        assert.deepEqual(await forSale(), ["500", "501"]);
        await store.updateBadgeStore({ not_for_sale: ["501"] });
        assert.deepEqual(await forSale(), ["500"]);
        for (const badge_id of ["1", "502", "501", badge.id, "999", 500]) await assert.rejects(place(buyer, { badge_id, tx_signature: SIGNATURE }), /isn't for sale/);
        await assert.rejects(place(buyer, { badge_id: "500", tx_signature: SIGNATURE }), /isn't on the Solana blockchain/);
        const bought = await place(buyer, { badge_id: "500", tx_signature: pay(ADDRESS, await quoteLamports(buyer)) });
        assert.equal(bought.status, "approved");
        assert.equal(bought.badge_id, "500");
        assert.deepEqual((await User.findOneByOrFail({ id: buyer.id })).badge_ids, [badge.id, "500"]);
        assert.equal(await Badge.count({ where: { description: "Bug Hunter" } }), 1);
        await assert.rejects(place(buyer, { badge_id: "500", tx_signature: SIGNATURE }), /already have/);
        assert.deepEqual(await forSale(), ["500"]);

        for (const name of ["a", "b", "c"]) await place(buyer, custom(name, pay(ADDRESS, await quoteLamports(buyer))));
        await assert.rejects(place(buyer, custom("d", SIGNATURE)), /waiting for review/);

        const [described] = await store.describeBadgeOrders([approved]);
        assert.equal(described.user.username, "badge_buyer");
        assert.equal(described.reviewed_by.username, "badge_reviewer");
        assert.ok(described.payment_verified_at);

        for (const sol_address of ["", "nope", `${ADDRESS}F`, ADDRESS.slice(0, -4), "0x52908400098527886E0F7030069857D2E4169EE7"])
            await assert.rejects(store.updateBadgeStore({ sol_address }), /valid Solana address/);
        for (const price_usd of ["", "0", "-1", "abc", "1.234"]) await assert.rejects(store.updateBadgeStore({ price_usd }), /price_usd/);
        await store.updateBadgeStore({ sol_address: OTHER_ADDRESS, fixed_price_sol: "0.25" });
        await Config.refresh();
        solPrice.resetSolPrice();
        solRate = null;
        const fixed = await store.badgeStoreInfo(other.id);
        assert.equal(fixed.address, OTHER_ADDRESS);
        assert.match(fixed.amount_sol, /^0\.2500\d{1,4}$/);
        assert.equal(fixed.amount_usd, null);
        const moved = await place(other, custom("Moved", pay(OTHER_ADDRESS, toLamports(fixed.amount_sol))));
        assert.equal(moved.address, OTHER_ADDRESS);

        await store.updateBadgeStore({ fixed_price_sol: null });
        const offline = await store.badgeStoreInfo(other.id);
        assert.equal(offline.enabled, false);
        assert.equal(offline.amount_sol, null);
        await store.updateBadgeStore({ enabled: false });
        await assert.rejects(place(other, custom("e", SIGNATURE)), (err) => err.code === 403);

        const { setBoosterLevel, boosterLevel, boosterBadges } = require("../../dist/api/util/utility/premium.js");
        const { boosterSince } = require("../../dist/api/util/utility/guildBoosts.js");
        assert.equal(await boosterSince(other.id), null);
        for (let level = 1; level <= 9; level++) {
            await setBoosterLevel(other.id, level);
            const since = await boosterSince(other.id);
            assert.equal(boosterLevel(since), level);
            assert.match(boosterBadges(since, "")[0].icon, new RegExp(`guild_booster_lvl${level}_v2`));
        }
        await setBoosterLevel(other.id, null);
        assert.equal(await boosterSince(other.id), null);
    } finally {
        global.fetch = realFetch;
        await closeDatabase();
    }
});

test("sol quotes round up and fall back to the next price source", async () => {
    const solPrice = require("../../dist/api/util/utility/solPrice.js");
    assert.equal(solPrice.solForUsd(15, 50), "0.3");
    assert.equal(solPrice.solForUsd(15, 55.29), "0.2713");
    assert.equal(solPrice.solForUsd(15, 15), "1");
    solPrice.resetSolPrice();
    const seen = [];
    const fetcher = async (url) => {
        seen.push(new URL(url).hostname);
        if (url.includes("coingecko")) throw new Error("down");
        if (url.includes("coinbase")) return Response.json({ data: { amount: "60" } });
        return Response.json({});
    };
    assert.deepEqual(await solPrice.quoteSol(15, fetcher, 1_000), { amount_sol: "0.25", sol_usd: "60.00" });
    assert.deepEqual(seen, ["api.coingecko.com", "api.coinbase.com"]);
    assert.equal(solPrice.isRecentQuote("0.25", 1_000), true);
    assert.equal(await solPrice.solUsdRate(async () => assert.fail("cached"), 30_000), 60);
    assert.equal(await solPrice.solUsdRate(async () => new Response("", { status: 500 }), 120_000), 60);
    assert.equal(solPrice.isRecentQuote("0.25", 1_000 + 31 * 60_000), false);
    solPrice.resetSolPrice();
});
