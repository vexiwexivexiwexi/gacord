import bcrypt from "bcrypt";
import { RateLimit } from "@spacebar/database";
import { Config, FieldErrors } from "@spacebar/util";

const attemptKey = (user_id: string) => `automod-password:${user_id}`;

export async function accountPasswordMatches(user_id: string, password: unknown, hash?: string | null) {
    if (typeof password !== "string" || !password || !hash) return false;
    const { maxFailedAttemptsPerAccount: max, lockoutMinutes } = Config.get().automod.login;
    if (max) {
        const { admitted, limit } = await RateLimit.reserve(attemptKey(user_id), user_id, max, Math.max(1, lockoutMinutes) * 60);
        if (!admitted) {
            const minutes = Math.max(1, Math.ceil((limit.expires_at.getTime() - Date.now()) / 60000));
            throw FieldErrors({ password: { code: "ACCOUNT_LOGIN_LOCKED", message: `Too many wrong passwords. Try again in ${minutes} minute${minutes === 1 ? "" : "s"}.` } });
        }
    }
    if (!(await bcrypt.compare(password, hash))) return false;
    if (max) await RateLimit.delete({ id: attemptKey(user_id) }).catch(() => undefined);
    return true;
}
