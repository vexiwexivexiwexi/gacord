import assert from "node:assert/strict";
import { afterEach, beforeEach, mock, test } from "node:test";
import { Request, Response } from "express";
import { EntityManager } from "typeorm";
import { AuditLog, Guild } from "@spacebar/database";
import { Config } from "@spacebar/util";
import router from "../../routes/guilds/#guild_id/profile";
import * as instanceAutomod from "./instanceAutomod";

const guildId = "100000000000000001";
const patch = router.stack.find((layer) => layer.route?.stack.some((handler) => handler.method === "patch"))!.route!.stack.at(-1)!.handle;

let guild: Guild;
let currentOwner: string;
let saved: Partial<Guild> | null;
let checkedNames: (string | null | undefined)[];

const update = async (body: object) => {
    await patch(
        { params: { guild_id: guildId }, body, user_id: "100000000000000002", headers: {} } as unknown as Request,
        { json: () => undefined } as unknown as Response,
        () => undefined,
    );
};

beforeEach(() => {
    currentOwner = "100000000000000002";
    saved = null;
    checkedNames = [];
    guild = Object.assign(new Guild(), {
        id: guildId,
        owner_id: "100000000000000002",
        name: "Original",
        description: "old text",
        icon: "icon_hash",
        features: [],
        profile: { custom_banner_hash: "banner_hash" },
    });
    mock.method(Config, "get", () => ({ cdn: {}, security: {} }));
    mock.method(Guild, "findOneOrFail", async () => guild);
    mock.method(Guild, "emitUpdate", async () => undefined);
    mock.method(guild, "withPresenceCount", async () => guild);
    mock.method(AuditLog, "log", async () => undefined);
    mock.method(instanceAutomod, "enforceNameAutomod", async ({ name }: { name: string }) => {
        checkedNames.push(name);
        if (name === "blocked") throw new Error("NAME_NOT_ALLOWED");
    });
    const manager = {
        findOneOrFail: async () => ({ id: guildId, owner_id: currentOwner }),
        save: async (entity: Guild) => {
            saved = { ...entity };
        },
    };
    mock.method(Guild, "getRepository", () => ({
        manager: { transaction: async (callback: (manager: EntityManager) => Promise<void>) => callback(manager as unknown as EntityManager) },
    }));
});

afterEach(() => mock.restoreAll());

test("keeps the icon and banner when the client sends their hashes back", async () => {
    await update({ name: "Renamed", icon: "icon_hash", custom_banner: "banner_hash" });
    assert.equal(saved?.name, "Renamed");
    assert.equal(saved?.icon, "icon_hash");
    assert.equal(saved?.profile?.custom_banner_hash, "banner_hash");
});

test("stores a cleared icon and description as null", async () => {
    await update({ icon: null, description: null });
    assert.equal(saved?.icon, null);
    assert.equal(saved?.description, null);
});

test("checks a new name against the word filter and leaves an unchanged one alone", async () => {
    await assert.rejects(update({ name: "blocked" }), /NAME_NOT_ALLOWED/);
    assert.equal(saved, null);
    await update({ name: "Original" });
    assert.deepEqual(checkedNames, ["blocked"]);
});

test("keeps an owner that changed while the profile was saving", async () => {
    currentOwner = "100000000000000003";
    await update({ name: "Renamed" });
    assert.equal(saved?.owner_id, "100000000000000003");
});
