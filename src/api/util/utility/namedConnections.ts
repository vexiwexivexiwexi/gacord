import { claimNamedConnection, Config, DiscordApiErrors, FieldErrors } from "@spacebar/util";
import { fetchPublicUrl } from "@spacebar/util/util/networking";
import { readTicket, signTicket } from "./mfa";

type Account = { id: string; name: string };
type Platform = { name: string; label: string; example: string; pattern: RegExp; lookup?: (name: string) => Promise<Account | null> };

const TICKET = "named_connection";
const TICKET_SECONDS = 15 * 60;
const LOOKUP = { maxBytes: 256 * 1024, timeoutMs: 5000 };
const HANDLE = /^[\w.-]{1,64}$/;
const ANYTHING = /^[^\p{Cc}<>]{1,64}$/u;

async function lookupText(url: string, init: RequestInit = {}) {
    if (!Config.get().externalRequests.thirdParty) return null;
    const response = await fetchPublicUrl(url, init, 0, LOOKUP).catch(() => null);
    return response?.ok ? response.text() : null;
}

async function steamAccount(name: string): Promise<Account | null> {
    const isId = /^\d{17}$/.test(name);
    const xml = await lookupText(`https://steamcommunity.com/${isId ? "profiles" : "id"}/${encodeURIComponent(name)}/?xml=1`);
    const id = xml?.match(/<steamID64>(\d{17})<\/steamID64>/)?.[1];
    if (id) return { id, name: xml?.match(/<steamID><!\[CDATA\[(.{1,64}?)\]\]><\/steamID>/)?.[1] ?? name };
    return isId ? { id: name, name } : null;
}

async function robloxAccount(name: string): Promise<Account | null> {
    const body = JSON.stringify({ usernames: [name], excludeBannedUsers: true });
    const text = await lookupText("https://users.roblox.com/v1/usernames/users", { method: "POST", headers: { "content-type": "application/json" }, body });
    try {
        const [user] = JSON.parse(text ?? "{}").data ?? [];
        return user ? { id: String(user.id), name: String(user.name) } : null;
    } catch {
        return null;
    }
}

const platform = (name: string, label = "Username", example = "username", pattern = HANDLE, lookup?: Platform["lookup"]): Platform => ({ name, label, example, pattern, lookup });

const PLATFORMS: Record<string, Platform> = {
    "amazon-music": platform("Amazon Music", "Profile name", "Your name", ANYTHING),
    battlenet: platform("Battle.net", "BattleTag", "Player#1234", /^[\p{L}\p{N}]{2,12}#\d{3,8}$/u),
    bluesky: platform("Bluesky", "Handle", "name.bsky.social"),
    bungie: platform("Bungie.net", "Bungie Name", "Guardian#1234", ANYTHING),
    crunchyroll: platform("Crunchyroll", "Profile name", "Your name", ANYTHING),
    ebay: platform("eBay"),
    epicgames: platform("Epic Games", "Display name", "Your name", ANYTHING),
    facebook: platform("Facebook", "Profile name", "Your name", ANYTHING),
    github: platform("GitHub"),
    instagram: platform("Instagram"),
    leagueoflegends: platform("League of Legends", "Riot ID", "Player#NA1", ANYTHING),
    letterboxd: platform("Letterboxd"),
    paypal: platform("PayPal", "PayPal.Me name"),
    playstation: platform("PlayStation Network", "Online ID", "Your_ID"),
    reddit: platform("Reddit"),
    riotgames: platform("Riot Games", "Riot ID", "Player#NA1", /^.{3,16}#[\p{L}\p{N}]{2,5}$/u),
    roblox: platform("Roblox", "Username", "username", HANDLE, robloxAccount),
    skype: platform("Skype", "Skype name"),
    spotify: platform("Spotify", "Username or profile link", "open.spotify.com/user/..."),
    steam: platform("Steam", "Profile link or SteamID64", "steamcommunity.com/id/...", HANDLE, steamAccount),
    tiktok: platform("TikTok"),
    twitch: platform("Twitch"),
    twitter: platform("X"),
    xbox: platform("Xbox", "Gamertag", "Your gamertag", ANYTHING),
    youtube: platform("YouTube", "Channel link or handle", "youtube.com/@channel", /^@?[\w.-]{1,64}$/),
};

const REQUIRES_LOOKUP = new Set(["steam"]);

export const namedPlatforms = () => Object.keys(PLATFORMS);
export const isNamedPlatform = (type: string) => Object.hasOwn(PLATFORMS, type);

export const namedConnectionUrl = (origin: string, type: string, user_id: string) =>
    `${origin}/link-account?state=${encodeURIComponent(signTicket({ typ: TICKET, uid: user_id, platform: type }, TICKET_SECONDS))}`;

export function readNamedConnectionState(state: unknown) {
    const ticket = readTicket(state, TICKET);
    const type = String(ticket?.platform ?? "");
    if (!ticket?.uid || !isNamedPlatform(type)) return null;
    return { user_id: ticket.uid, type, platform: PLATFORMS[type] };
}

function accountName(input: string) {
    const text = input.trim();
    if (!/^(?:https?:\/\/)?(?:[\w-]+\.)+[a-z]{2,}\/\S/i.test(text)) return text;
    const url = URL.parse(/^https?:/i.test(text) ? text : `https://${text}`);
    const parts = url?.pathname.split("/").filter(Boolean) ?? [];
    if (parts.at(-1) === "profile") parts.pop();
    try {
        return decodeURIComponent(parts.at(-1) ?? "");
    } catch {
        return "";
    }
}

export async function connectByName(state: string, input: string) {
    const request = readNamedConnectionState(state);
    if (!request) throw DiscordApiErrors.INVALID_OAUTH_STATE;
    const { user_id, type, platform: info } = request;
    let name = accountName(input);
    if (type !== "youtube") name = name.replace(/^@/, "");
    const invalid = () => FieldErrors({ name: { code: "CONNECTION_NAME_INVALID", message: `Enter a valid ${info.name} ${info.label}, like ${info.example}` } });
    if (!info.pattern.test(name)) throw invalid();
    const found = info.lookup ? await info.lookup(name) : null;
    if (!found && REQUIRES_LOOKUP.has(type)) throw invalid();
    const account = found ?? { id: name.toLowerCase(), name };
    return claimNamedConnection({ user_id, type, external_id: account.id, name: account.name, verified: false, visibility: 1, metadata_visibility: 0 });
}
