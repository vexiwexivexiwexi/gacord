import { Config } from "@spacebar/util";
import { DetectableGames } from "./games";

export type RemoteAsset = { id: string; type: number; name: string };
type RemoteApplication = {
    id: string;
    name: string;
    icon: string | null;
    description: string;
    summary: string;
    type: number | null;
    hook: boolean;
    flags: number;
    verify_key: string;
};

const TTL = 6 * 3_600_000;
const FAILURE_TTL = 60_000;
const MAX_ENTRIES = 2000;
const cache = new Map<string, { expires: number; value: Promise<unknown> }>();

async function fetchDiscord(path: string) {
    if (!Config.get().externalRequests.discordGames) return null;
    const response = await fetch(`https://discord.com/api/v10/${path}`, { signal: AbortSignal.timeout(8000), redirect: "error" }).catch(() => null);
    return response?.ok ? response.json().catch(() => null) : null;
}

function cached<T>(path: string, read: (body: unknown) => T | null): Promise<T | null> {
    const entry = cache.get(path);
    if (entry && entry.expires > Date.now()) return entry.value as Promise<T | null>;
    const value = fetchDiscord(path).then(read);
    const fresh = { expires: Date.now() + TTL, value };
    cache.delete(path);
    cache.set(path, fresh);
    if (cache.size > MAX_ENTRIES) cache.delete(cache.keys().next().value!);
    void value.then((result) => {
        if (result === null) fresh.expires = Date.now() + FAILURE_TTL;
    });
    return value;
}

const isApplicationId = (id: string) => /^\d{17,20}$/.test(id);
const text = (value: unknown, max: number) => (typeof value === "string" ? value.slice(0, max) : "");

export async function remoteApplication(id: string): Promise<RemoteApplication | null> {
    if (!isApplicationId(id)) return null;
    const fetched = await cached(`oauth2/applications/${id}/rpc`, (body) => {
        const app = body as Partial<RemoteApplication> | null;
        if (!app || app.id !== id || typeof app.name !== "string") return null;
        const icon = /^(a_)?[0-9a-f]{32}$/.test(app.icon ?? "") ? app.icon! : null;
        return {
            id,
            name: text(app.name, 128),
            icon,
            description: text(app.description, 1024),
            summary: "",
            type: app.type ?? null,
            hook: true,
            flags: 0,
            verify_key: text(app.verify_key, 128),
        };
    });
    if (fetched) return fetched;
    const [game] = await DetectableGames.byIds([id]);
    return game ? { id, name: game.name, icon: game.icon_hash ?? null, description: "", summary: "", type: 5, hook: false, flags: 0, verify_key: "" } : null;
}

export async function remoteAssets(id: string): Promise<RemoteAsset[]> {
    if (!isApplicationId(id)) return [];
    const assets = await cached(`oauth2/applications/${id}/assets`, (body) =>
        Array.isArray(body)
            ? body
                  .filter((asset) => /^\d{17,20}$/.test(asset?.id) && typeof asset.name === "string")
                  .slice(0, 1000)
                  .map((asset) => ({ id: asset.id as string, type: asset.type === 2 ? 2 : 1, name: text(asset.name, 256) }))
            : null,
    );
    return assets ?? [];
}
