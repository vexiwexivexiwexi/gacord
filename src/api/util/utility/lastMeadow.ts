import { randomInt } from "node:crypto";
import { In, IsNull, LessThan, Not } from "typeorm";
import { GorillaCounter, GorillaPlayer, GorillaStats } from "@spacebar/database";
import { FieldErrors } from "@spacebar/util";
import { HTTPError } from "lambert-server/HTTPError";

export const ACTIVITIES = ["gathering", "crafting", "combat"] as const;
export type Activity = (typeof ACTIVITIES)[number];

type Role = { consumes: string[]; produces: string; amount: [number, number] };

const CRAFTERS: Record<string, Role & { conflicts: string }> = {
    magic_crafter: { consumes: ["leather", "wood"], produces: "magic", amount: [3, 5], conflicts: "healer" },
    armor_crafter: { consumes: ["leather", "metal"], produces: "armor", amount: [3, 5], conflicts: "tank" },
    weapon_crafter: { consumes: ["wood", "metal"], produces: "weapon", amount: [3, 5], conflicts: "dps" },
};
const FIGHTERS: Record<string, Role> = {
    healer: { consumes: ["magic"], produces: "healers", amount: [2, 4] },
    tank: { consumes: ["armor", "healers"], produces: "tanks", amount: [2, 4] },
    dps: { consumes: ["weapon", "tanks"], produces: "enemy_damage", amount: [500, 1500] },
};
const MATERIALS = ["leather", "wood", "metal"];
const RESOURCES = [...MATERIALS, "magic", "armor", "weapon", "healers", "tanks", "enemy_damage"];
const STOCKED = RESOURCES.filter((id) => id !== "enemy_damage");

const COOLDOWN_MS: Record<Activity, number> = { gathering: 0, crafting: 2 * 60_000, combat: 3 * 60_000 };
const MIN_DURATION_MS: Record<Activity, number> = { gathering: 1000, crafting: 3000, combat: 3000 };
const XP: Record<Activity, number> = { gathering: 20, crafting: 80, combat: 120 };
const CLASS_COOLDOWN_MS = 60 * 60_000;
const COOLDOWN_GRACE_MS = 2000;
const STOCK_FLOOR = 25;
const RESTOCK_MS = 60 * 60_000;
const SNAPSHOT_MS = 60_000;
export const MAX_LEVEL = 100;

const xpForLevel = (level: number) => Math.floor(100 * level ** 1.5);

export function levelFromXp(xp: number) {
    let level = Math.min(MAX_LEVEL, Math.floor((Math.max(0, xp) / 100) ** (2 / 3)));
    while (level < MAX_LEVEL && xpForLevel(level + 1) <= xp) level++;
    while (level > 0 && xpForLevel(level) > xp) level--;
    return level;
}

const emptyStats = (): GorillaStats => ({ resource_contribution: {}, resource_consumption: {}, activity_completion: {}, profession_completion: {} });

async function player(userId: string) {
    const existing = await GorillaPlayer.findOne({ where: { user_id: userId } });
    if (existing) return existing;
    await GorillaPlayer.createQueryBuilder().insert().values({ user_id: userId, xp: 0, stats: emptyStats() }).orIgnore().execute();
    return GorillaPlayer.findOneOrFail({ where: { user_id: userId } });
}

const at = (date: Date | null) => (date ? new Date(date).toISOString() : null);

const serialize = (row: GorillaPlayer) => ({
    user_id: row.user_id,
    crafting_class: row.crafting_class ?? null,
    combat_class: row.combat_class ?? null,
    has_started_gathering: !!row.gathering_started_at,
    has_started_crafting: !!row.crafting_started_at,
    has_started_combat: !!row.combat_started_at,
    gathering_ended_at: at(row.gathering_ended_at),
    crafting_ended_at: at(row.crafting_ended_at),
    combat_ended_at: at(row.combat_ended_at),
    stats: row.stats,
    level: levelFromXp(row.xp),
    xp: row.xp,
    class_selected_at: at(row.class_selected_at),
});

export const userData = async (userId: string) => serialize(await player(userId));

export async function selectClasses(userId: string, body: { crafting_class?: unknown; combat_class?: unknown }) {
    const row = await player(userId);
    const crafting = body.crafting_class === undefined ? row.crafting_class : body.crafting_class;
    const combat = body.combat_class === undefined ? row.combat_class : body.combat_class;
    const invalid = (field: string) => FieldErrors({ [field]: { code: "BASE_TYPE_CHOICES", message: "This isn't a class you can pick" } });
    if (crafting != null && (typeof crafting !== "string" || !Object.hasOwn(CRAFTERS, crafting))) throw invalid("crafting_class");
    if (combat != null && (typeof combat !== "string" || !Object.hasOwn(FIGHTERS, combat))) throw invalid("combat_class");
    if (typeof crafting === "string" && CRAFTERS[crafting].conflicts === combat) throw invalid("crafting_class");
    if (crafting === row.crafting_class && combat === row.combat_class) return serialize(row);

    const settled = row.crafting_class && row.combat_class;
    if (settled && row.class_selected_at && Date.now() - new Date(row.class_selected_at).getTime() < CLASS_COOLDOWN_MS - COOLDOWN_GRACE_MS)
        throw new HTTPError("You can only change class once an hour", 429);
    await GorillaPlayer.update(
        { user_id: userId },
        {
            crafting_class: crafting as string | null,
            combat_class: combat as string | null,
            class_selected_at: crafting && combat ? new Date() : null,
            crafting_started_at: null,
            combat_started_at: null,
        },
    );
    return userData(userId);
}

let restockedAt = 0;
let snapshot: { at: number; previous: Map<string, number>; current: Map<string, number> } | null = null;

async function restock() {
    if (Date.now() - restockedAt < RESTOCK_MS) return;
    restockedAt = Date.now();
    await GorillaCounter.createQueryBuilder()
        .insert()
        .values(RESOURCES.map((id) => ({ id, count: id === "enemy_damage" ? 0 : STOCK_FLOOR })))
        .orIgnore()
        .execute();
    await GorillaCounter.update({ id: In(STOCKED), count: LessThan(STOCK_FLOOR) }, { count: STOCK_FLOOR });
}

const professionCount = (field: "crafting_class" | "combat_class", id: string) => GorillaPlayer.count({ where: { [field]: id } });

export async function counters() {
    await restock();
    if (!snapshot || Date.now() - snapshot.at >= SNAPSHOT_MS) {
        const current = new Map((await GorillaCounter.find()).map((row) => [row.id, row.count]));
        for (const id of Object.keys(CRAFTERS)) current.set(id, await professionCount("crafting_class", id));
        for (const id of Object.keys(FIGHTERS)) current.set(id, await professionCount("combat_class", id));
        snapshot = { at: Date.now(), previous: snapshot?.current ?? current, current };
    }
    const { previous, current } = snapshot;
    const entry = (id: string) => ({ id, previous_count: previous.get(id) ?? 0, current_count: current.get(id) ?? 0 });
    return { resource_counters: RESOURCES.map(entry), profession_counters: [...Object.keys(CRAFTERS), ...Object.keys(FIGHTERS)].map(entry) };
}

const roleFor = (row: GorillaPlayer, activity: Activity) => {
    if (activity === "crafting") return row.crafting_class ? CRAFTERS[row.crafting_class] : null;
    if (activity === "combat") return row.combat_class ? FIGHTERS[row.combat_class] : null;
    return null;
};

const add = (counts: Record<string, number>, id: string, amount: number) => {
    counts[id] = (counts[id] ?? 0) + amount;
};

const tooEarly = () => new HTTPError("You can't do that right now", 400);

export async function startActivity(userId: string, activity: Activity) {
    await restock();
    const row = await player(userId);
    const role = roleFor(row, activity);
    if (activity !== "gathering" && !role) throw tooEarly();
    if (row[`${activity}_started_at`]) return { user_data: serialize(row) };
    const ended = row[`${activity}_ended_at`];
    if (ended && Date.now() - new Date(ended).getTime() < COOLDOWN_MS[activity] - COOLDOWN_GRACE_MS) throw tooEarly();

    const consumes = role?.consumes ?? [];
    await GorillaPlayer.getRepository().manager.transaction(async (manager) => {
        const claimed = await manager.update(GorillaPlayer, { user_id: userId, [`${activity}_started_at`]: IsNull() }, { [`${activity}_started_at`]: new Date() });
        if (!claimed.affected) return;
        for (const id of [...consumes].sort()) {
            const taken = await manager
                .createQueryBuilder()
                .update(GorillaCounter)
                .set({ count: () => `"count" - 1` })
                .where("id = :id AND count > 0", { id })
                .execute();
            if (!taken.affected) throw tooEarly();
        }
        if (!consumes.length) return;
        const fresh = await manager.findOneOrFail(GorillaPlayer, { where: { user_id: userId } });
        for (const id of consumes) add(fresh.stats.resource_consumption, id, 1);
        await manager.update(GorillaPlayer, { user_id: userId }, { stats: fresh.stats });
    });
    return { user_data: await userData(userId) };
}

export async function completeActivity(userId: string, activity: Activity) {
    const row = await player(userId);
    const role = roleFor(row, activity);
    const started = row[`${activity}_started_at`];
    if (!started || (activity !== "gathering" && !role) || Date.now() - new Date(started).getTime() < MIN_DURATION_MS[activity]) throw tooEarly();

    const changes: Record<string, number> = role
        ? { [role.produces]: randomInt(role.amount[0], role.amount[1] + 1) }
        : Object.fromEntries(MATERIALS.map((id) => [id, randomInt(1, 4)]));
    await GorillaPlayer.getRepository().manager.transaction(async (manager) => {
        const finished = await manager.update(
            GorillaPlayer,
            { user_id: userId, [`${activity}_started_at`]: Not(IsNull()) },
            { [`${activity}_started_at`]: null, [`${activity}_ended_at`]: new Date() },
        );
        if (!finished.affected) throw tooEarly();
        for (const [id, amount] of Object.entries(changes).sort()) await manager.increment(GorillaCounter, { id }, "count", amount);
        const fresh = await manager.findOneOrFail(GorillaPlayer, { where: { user_id: userId } });
        for (const [id, amount] of Object.entries(changes)) add(fresh.stats.resource_contribution, id, amount);
        add(fresh.stats.activity_completion, activity, 1);
        const profession = activity === "crafting" ? fresh.crafting_class : activity === "combat" ? fresh.combat_class : null;
        if (profession) add(fresh.stats.profession_completion, profession, 1);
        await manager.update(GorillaPlayer, { user_id: userId }, { stats: fresh.stats, xp: Math.min(xpForLevel(MAX_LEVEL), fresh.xp + XP[activity]) });
    });
    return { user_data: await userData(userId), changes };
}

export async function lastMeadowLevel(userId: string) {
    const row = await GorillaPlayer.findOne({ where: { user_id: userId } });
    return row && Object.keys(row.stats.activity_completion).length ? levelFromXp(row.xp) : null;
}
