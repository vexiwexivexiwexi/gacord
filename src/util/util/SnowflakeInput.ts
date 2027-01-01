const MAX_ID = 9223372036854775807n;
const ID_KEY = /(?:^|_)ids?$|^(?:roles|users|recipients|members|channels|guilds)$/;
const FREE_TEXT_KEYS = new Set(["custom_id"]);
const MAX_DEPTH = 32;

export function isSnowflake(value: unknown): boolean {
    return typeof value === "string" && /^(?:0|[1-9]\d{0,18})$/.test(value) && BigInt(value) <= MAX_ID;
}

export function isDisguisedSnowflake(value: unknown) {
    if (typeof value !== "string" || value.length < 15 || isSnowflake(value)) return false;
    if (/^\s*[+-]?0[xob][0-9a-f_]+\s*$/i.test(value)) return true;
    return /^\s*[+-]?[\d_]+(?:\.0*)?\s*$/.test(value) && value.replace(/\D/g, "").replace(/^0+/, "").length >= 15;
}

export function findDisguisedSnowflake(value: unknown, key = "", depth = 0): string | undefined {
    if (typeof value === "string") {
        const field = key.slice(key.lastIndexOf(".") + 1);
        return ID_KEY.test(field) && !FREE_TEXT_KEYS.has(field) && isDisguisedSnowflake(value) ? key : undefined;
    }
    if (!value || typeof value !== "object" || depth > MAX_DEPTH) return undefined;
    if (Array.isArray(value)) {
        for (const entry of value) {
            const found = findDisguisedSnowflake(entry, key, depth + 1);
            if (found) return found;
        }
        return undefined;
    }
    for (const [name, entry] of Object.entries(value)) {
        const found = findDisguisedSnowflake(entry, key ? `${key}.${name}` : name, depth + 1);
        if (found) return found;
    }
    return undefined;
}
