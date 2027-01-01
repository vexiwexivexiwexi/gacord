import { Emoji, Member } from "@spacebar/database";
import { TypingIndicatorEmoji, TypingIndicatorStyle, TypingIndicatorStyleSchema } from "@spacebar/schemas";
import { FieldErrors } from "@spacebar/util";
import { isUnicodeEmoji } from "./reactionEmoji";

const invalidEmoji = () => FieldErrors({ typing_indicator_style: { code: "INVALID_EMOJI", message: "Pick emoji you can use." } });

async function resolveEmoji(emoji: NonNullable<TypingIndicatorStyleSchema["emojis"]>[number], user_id: string): Promise<TypingIndicatorEmoji> {
    if (emoji.custom_emoji_id) {
        if (!/^\d{1,20}$/.test(emoji.custom_emoji_id)) throw invalidEmoji();
        const found = await Emoji.findOne({ where: { id: emoji.custom_emoji_id }, select: { id: true, animated: true, available: true, guild_id: true } });
        if (!found?.available || !found.guild_id) throw invalidEmoji();
        if (!(await Member.findOne({ where: { id: user_id, guild_id: found.guild_id }, select: { id: true } }))) throw invalidEmoji();
        return { custom_emoji_id: found.id, animated: found.animated };
    }
    if (!emoji.unicode_emoji || !isUnicodeEmoji(emoji.unicode_emoji)) throw invalidEmoji();
    return { unicode_emoji: emoji.unicode_emoji };
}

export async function parseTypingIndicatorStyle(style: TypingIndicatorStyleSchema | null, user_id: string): Promise<TypingIndicatorStyle | null> {
    if (!style) return null;
    const emojis = await Promise.all((style.emojis ?? []).map((emoji) => resolveEmoji(emoji, user_id)));
    const animation = style.animation ?? 0;
    const typing_suggestion = style.typing_suggestion ?? 0;
    if (!emojis.length && !animation && !typing_suggestion) return null;
    return { emojis, animation, typing_suggestion };
}
