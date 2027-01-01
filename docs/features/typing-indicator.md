# Typing indicator

People with Nitro can change what others see while they type: three emoji instead of the dots, a pulse, ring or wave motion, and text such as "is yapping..." or "is meowing...". It is Discord's own feature, set in User Settings > Appearance > Typing Indicator, and it saves by itself. Without Nitro the settings are a preview.

The style shows when one person is typing. When several people type at once, everyone sees the normal text. Clicking someone's indicator opens a card with a button to make your own. Emoji from other servers fall back to the dots in servers where the person can't use external emoji. Older client years show the normal indicator.

## What the server does

Discord's client has the feature behind three experiments, which `ApexExperiments.ts` turns on for everyone: `2026-12-custom-typing-indicator-desktop`, `2026-11-cti-desktop-viewer` and `2026-11-cti-new-presets`.

`PATCH /users/@me` takes `typing_indicator_style` with up to three `emojis` (`custom_emoji_id` or `unicode_emoji`), an `animation` from 0 to 3 and a `typing_suggestion` from 0 to 12. `null` or an all-default style clears it. Custom emoji must be available and from a server the person is in, and anything that isn't a single emoji fails with `INVALID_EMOJI`.

A save of only this field has its own limit of 30 a minute, so the shuffle button doesn't use up the profile limit.

The style is stored in `users.typing_indicator_style`, added by the `1795100000000-TypingIndicatorStyle` migrations. Only the owner's user object includes it. Others get it in `TYPING_START`, and only while the person has Nitro.
