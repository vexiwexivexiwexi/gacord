import { User } from "@spacebar/database";
import { broadcastUserUpdate, emitEvent, UserUpdateEvent } from "@spacebar/util";
import { PrivateUserProjection, UserFlags } from "@spacebar/schemas";

const HOUSES = [
    { id: 1, flag: UserFlags.FLAGS.HOUSE_BRAVERY, badge: "hypesquad_house_1", description: "HypeSquad Bravery", icon: "8a88d63823d8a71cd5e390baa45efa02" },
    { id: 2, flag: UserFlags.FLAGS.HOUSE_BRILLIANCE, badge: "hypesquad_house_2", description: "HypeSquad Brilliance", icon: "011940fd013da3f7fb926e4a1cd2e618" },
    { id: 3, flag: UserFlags.FLAGS.HOUSE_BALANCE, badge: "hypesquad_house_3", description: "HypeSquad Balance", icon: "3aa41de486fa12454c3761e8e223442e" },
];
const HOUSE_FLAGS = HOUSES.reduce((all, house) => all | house.flag, 0n);

export const isHouse = (id: unknown): id is number => HOUSES.some((house) => house.id === id);

export function houseBadge(publicFlags: number | string | null | undefined) {
    const house = HOUSES.find((entry) => (BigInt(publicFlags ?? 0) & entry.flag) !== 0n);
    return house ? { id: house.badge, description: house.description, icon: house.icon } : null;
}

export async function setHouse(userId: string, houseId: number | null) {
    const flag = HOUSES.find((house) => house.id === houseId)?.flag ?? 0n;
    const user = await User.findOneOrFail({ where: { id: userId }, select: { id: true, flags: true, public_flags: true } });
    const next = (value: number) => Number((BigInt(value ?? 0) & ~HOUSE_FLAGS) | flag);
    await User.update({ id: userId }, { flags: next(user.flags), public_flags: next(user.public_flags) });
    const updated = await User.findOneOrFail({
        where: { id: userId },
        select: Object.fromEntries(PrivateUserProjection.map((field) => [field, true])),
        relations: { avatar_decoration: true },
    });
    await emitEvent({ event: "USER_UPDATE", user_id: userId, data: updated.toPrivateUser() } as unknown as UserUpdateEvent);
    await broadcastUserUpdate(userId);
}
