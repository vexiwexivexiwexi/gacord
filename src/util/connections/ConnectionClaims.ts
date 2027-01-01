import { Not, Raw } from "typeorm";
import { ConnectedAccount } from "../../database/entities";
import { ConnectedAccountSchema } from "@spacebar/schemas";
import { DiscordApiErrors } from "../util/Constants";
import { emitEvent } from "../util/ipc/Event";

const UNIQUE_NAME_PLATFORMS = new Set(["battlenet", "epicgames", "github", "reddit", "roblox", "twitch", "twitter", "xbox"]);
export const MAX_CONNECTIONS = 50;

const idKey = (type: string, id: string) => `${type}:id:${id}`;
const nameKey = (type: string, name: string) => `${type}:name:${name.trim().toLowerCase()}`;

const isUniqueViolation = (error: unknown) => {
    const { code, message } = (error ?? {}) as { code?: string; message?: string };
    return code === "23505" || /unique constraint/i.test(message ?? "");
};

const announce = (account: ConnectedAccount) =>
    emitEvent({ event: "USER_CONNECTIONS_UPDATE", data: { ...account, token_data: undefined, claim_key: undefined } as ConnectedAccount, user_id: account.user_id });

async function store(data: ConnectedAccountSchema, claim_key: string) {
    if ((await ConnectedAccount.count({ where: { user_id: data.user_id } })) >= MAX_CONNECTIONS) throw DiscordApiErrors.MAXIMUM_CONNECTIONS.withParams(MAX_CONNECTIONS);
    const account = ConnectedAccount.create({ ...data, claim_key });
    try {
        await account.save();
    } catch (error) {
        if (isUniqueViolation(error)) throw DiscordApiErrors.CONNECTION_ALREADY_LINKED;
        throw error;
    }
    account.claim_key = undefined;
    return account;
}

async function releaseUnproven(type: string, names: string[]) {
    for (const name of new Set(names)) {
        const unproven = await ConnectedAccount.findOne({ where: { claim_key: nameKey(type, name), verified: false } });
        if (!unproven) continue;
        await ConnectedAccount.delete({ id: unproven.id });
        await announce(unproven);
    }
}

export async function claimProvenConnection(data: ConnectedAccountSchema): Promise<ConnectedAccount> {
    const { type, external_id, user_id, name } = data;
    if (await ConnectedAccount.exists({ where: { type, external_id, user_id: Not(user_id) } })) throw DiscordApiErrors.CONNECTION_ALREADY_LINKED;
    const account = await store(data, idKey(type, external_id));
    await releaseUnproven(type, UNIQUE_NAME_PLATFORMS.has(type) ? [name, external_id] : [external_id]);
    return account;
}

export async function claimNamedConnection(data: ConnectedAccountSchema): Promise<ConnectedAccount> {
    const { type, external_id, name } = data;
    const sameName = { type, name: Raw((column) => `LOWER(${column}) = :claimed_name`, { claimed_name: name.toLowerCase() }) };
    if (await ConnectedAccount.exists({ where: [{ type, external_id }, ...(UNIQUE_NAME_PLATFORMS.has(type) ? [sameName] : [])] })) throw DiscordApiErrors.CONNECTION_ALREADY_LINKED;
    const account = await store({ ...data, verified: false }, nameKey(type, external_id));
    await announce(account);
    return account;
}
