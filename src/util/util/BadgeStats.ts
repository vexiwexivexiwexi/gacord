import { Session, User, UserBadgeStats } from "@spacebar/database";
import { Not } from "typeorm";

const MAX_SPAN_SECONDS = 12 * 60 * 60;
const MAX_GAMES = 500;
const BUILT_IN_GAME = "last meadow online";

const isCountedGame = (name: string) => name.trim().toLowerCase() !== BUILT_IN_GAME;
export const countedGames = (games: string[]) => games.filter(isCountedGame);

const span = (since: Date | null, now: Date) => (since ? Math.min(MAX_SPAN_SECONDS, Math.max(0, Math.floor((now.getTime() - since.getTime()) / 1000))) : 0);

async function statsFor(user_id: string) {
    return (
        (await UserBadgeStats.findOne({ where: { user_id } })) ??
        UserBadgeStats.create({ user_id, game_seconds: 0, games: [], playing: null, playing_since: null, stream_seconds: 0, streaming_since: null, stream_watched: false })
    );
}

type PlayedActivity = { type?: number; name?: string };

const playedGames = (activities: PlayedActivity[] | undefined) => [
    ...new Set(
        (activities ?? [])
            .filter((activity) => activity?.type === 0 && typeof activity.name === "string" && isCountedGame(activity.name))
            .map((activity) => activity.name!.trim().slice(0, 128))
            .filter(Boolean),
    ),
];

const updates = new Map<string, Promise<unknown>>();

function inOrder<T>(user_id: string, task: () => Promise<T>): Promise<T> {
    const run = (updates.get(user_id) ?? Promise.resolve()).then(task, task);
    const settled = run.catch(() => undefined).finally(() => updates.get(user_id) === settled && updates.delete(user_id));
    updates.set(user_id, settled);
    return run;
}

const personalized = async (user_id: string) => {
    const user = await User.findOne({ where: { id: user_id }, select: { id: true, account_preferences: true } });
    return user?.account_preferences?.consents?.personalization !== false;
};

async function recordPlaying(user_id: string, activities: PlayedActivity[] | undefined) {
    const games = playedGames(activities);
    const current = await UserBadgeStats.findOne({ where: { user_id } });
    if (!games.length && !current?.playing) return;
    const counted = (await personalized(user_id)) ? games : [];
    const stats = current ?? (await statsFor(user_id));
    const playing = counted.find((game) => game === stats.playing) ?? counted[0] ?? null;
    const found = counted.map((game) => game.toLowerCase()).filter((game) => !stats.games.includes(game));
    const changed = stats.playing !== playing || (playing !== null && !stats.playing_since);
    if (!changed && !found.length) return;
    if (changed) {
        const now = new Date();
        if (stats.playing && isCountedGame(stats.playing)) stats.game_seconds += span(stats.playing_since, now);
        stats.playing = playing;
        stats.playing_since = playing ? now : null;
    }
    if (found.length) stats.games = [...stats.games, ...found].slice(0, MAX_GAMES);
    await stats.save();
}

export const trackPlaying = (user_id: string, activities: PlayedActivity[] | undefined) => inOrder(user_id, () => recordPlaying(user_id, activities));

export const trackSessionsPlaying = (user_id: string) =>
    inOrder(user_id, async () => {
        const sessions = await Session.find({ where: { user_id, is_admin_session: false, status: Not("offline") }, select: { session_id: true, activities: true } });
        await recordPlaying(
            user_id,
            sessions.flatMap((session) => session.activities ?? []),
        );
    });

export async function trackStreamStart(user_id: string) {
    if (!(await personalized(user_id))) return;
    const stats = await statsFor(user_id);
    const now = new Date();
    if (stats.streaming_since && stats.stream_watched) stats.stream_seconds += span(stats.streaming_since, now);
    stats.streaming_since = now;
    stats.stream_watched = false;
    await stats.save();
}

export async function trackStreamWatched(owner_id: string) {
    await UserBadgeStats.update({ user_id: owner_id, stream_watched: false }, { stream_watched: true });
}

export async function trackStreamEnd(user_id: string) {
    const stats = await UserBadgeStats.findOne({ where: { user_id } });
    if (!stats?.streaming_since) return;
    if (stats.stream_watched) stats.stream_seconds += span(stats.streaming_since, new Date());
    stats.streaming_since = null;
    stats.stream_watched = false;
    await stats.save();
}

export async function badgeStats(user_id: string) {
    const stats = await UserBadgeStats.findOne({ where: { user_id } });
    const now = new Date();
    return {
        game_seconds: (stats?.game_seconds ?? 0) + (stats?.playing && isCountedGame(stats.playing) ? span(stats.playing_since, now) : 0),
        games: countedGames(stats?.games ?? []).length,
        stream_seconds: (stats?.stream_seconds ?? 0) + (stats?.stream_watched ? span(stats.streaming_since, now) : 0),
    };
}
