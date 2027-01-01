import { Member, Relationship } from "@spacebar/database";
import { RelationshipType } from "@spacebar/schemas";
import { activitySessionId, DiscordApiErrors, getConnectedSessions } from "@spacebar/util";
import { In } from "typeorm";

async function canSeePresence(viewer: string, target: string) {
    if (viewer === target) return true;
    if (await Relationship.exists({ where: { from_id: target, to_id: viewer, type: RelationshipType.FRIEND } })) return true;
    const guilds = (await Member.find({ where: { id: viewer }, select: { guild_id: true } })).map((member) => member.guild_id);
    return guilds.length > 0 && (await Member.exists({ where: { id: target, guild_id: In(guilds) } }));
}

export async function activityMetadata(viewer: string, target: string, sessionId: string, applicationId: string) {
    if (!/^\d{1,20}$/.test(target) || !(await canSeePresence(viewer, target))) throw DiscordApiErrors.UNKNOWN_USER;
    const session = (await getConnectedSessions(target)).find(
        (candidate) => (candidate.status !== "invisible" || viewer === target) && [candidate.session_id, activitySessionId(candidate.session_id)].includes(sessionId),
    );
    const activity = session?.activities?.find((candidate) => (candidate.application_id ?? "0") === applicationId);
    if (!activity) throw DiscordApiErrors.UNKNOWN_SESSION;
    return { ...activity.metadata, button_urls: activity.metadata?.button_urls ?? [] };
}
