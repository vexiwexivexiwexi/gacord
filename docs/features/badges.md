# Profile badges

Profiles show Discord's badges, and the **Badges** item in the account popout opens Discord's own badge directory. The directory lists every badge you have, the ones you can still earn, each badge's tiers and your progress to the next one.

## Badges and tiers

| Badge          | Tiers                                                                                                   | Earned by                                                          |
| -------------- | ------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------ |
| Nitro          | Bronze, Silver, Gold, Platinum, Diamond, Emerald, Ruby, Opal at 1, 3, 6, 12, 24, 36, 60 and 72 months    | Months of Nitro, sped up by `defaults.user.premiumTenureScale`     |
| Server Booster | Level 1 to 9 at 0, 2, 3, 6, 9, 12, 15, 18 and 24 months                                                  | Months of boosting, sped up the same way, or a level set by staff  |
| Account Age    | Seed, Sprout, Bud, Sapling, Blossom, Redwood, Sequoia, Bristlecone, Stromatolite, Primordial, one a year | Years since the account was made                                   |
| Game Time      | Casual to Eternal at 1, 5, 20, 75, 150, 300, 500, 1,000, 2,000 and 5,000 hours                           | Hours with a game shown as the Playing activity                    |
| Game Variety   | Sampler to Universalist at 2, 5, 10, 15, 20, 30, 40, 60, 80 and 100 games                                | Different games shown as the Playing activity                      |
| Streaming      | Newcomer to Phenomenon at 1, 5, 20, 75, 150, 300, 500, 1,000, 2,000 and 5,000 hours                      | Hours of Go Live that someone else watched                         |
| Quests         | One tier                                                                                                 | Finishing a Quest, see [quests.md](quests.md)                      |

The Last Meadow Online badge comes from [the game](last-meadow.md) and shows the player's level.

## HypeSquad

**HypeSquad** in User Settings has the house quiz. It asks 5 of the original 15 questions, each answer counts for a house or for a random one, and the house with the most answers wins. The house badge shows on the profile until the person takes the quiz again or leaves.

The 2018 to 2024 clients have Discord's own page, and from 2020 on it has different questions. The 2015 to 2017, 2025 and current clients didn't have it, so they load `assets/hypesquad/page.js` with the text and crests from the 2018 client. `bun run generate:hypesquad` downloads those into `assets/cache_eras/hypesquad`, and the server does it at startup when they're missing. A verified email isn't needed. `POST` and `DELETE /hypesquad/online` set and clear the house in the account's flags.

Staff badges and the badges staff give out from the admin panel are listed with the rest.

The browser cannot see games, so people turn on [Rich Presence](rich-presence.md) to have them counted. Every game shown at the same moment counts toward Game Variety, and time is counted across all of a person's connected clients.

Last Meadow Online has its own badge and doesn't count toward Game Time or Game Variety.

Game Time, Game Variety and Streaming only count while **Activity-based personalization** is on in Data & Privacy. It is on unless the person turns it off, as on Discord. A single play or stream session counts for at most 12 hours. The totals are kept in the `user_badge_stats` table.

## Custom badges paid in SOL

Anyone can buy a badge from **Custom Badge** in User Settings, in every client year. The Shop also has a **Custom Badge** tab, next to Orbs Shop. A badge costs $15. The buyer either makes their own, with a text (up to 64 characters) and an image (PNG, JPG, GIF or WebP, up to 1 MB), or picks one that already exists.

The window shows a Solana address and an amount to send. The last digits of the amount differ for each buyer, so nobody can claim someone else's payment. The buyer pays, pastes the transaction signature and presses **I've Paid**. The server then looks the transaction up on the Solana blockchain. It places an order only when the transaction is finalized, succeeded, sent exactly that amount to that address within an hour of the amount being made, and wasn't used for a badge before. Otherwise the buyer is told what is wrong and nothing is ordered. A payment of any other amount has to be sorted out with staff, who can give badges from the user drawer.

A badge that already exists goes onto the buyer's profile right away. A badge the buyer made waits for review: the reviewer gets a DM from the official account and opens **Badge orders** in the admin panel to approve or reject the text and image. The buyer gets a DM either way, with the reviewer's note if they wrote one. A buyer can have at most 3 orders waiting at once. Orders placed before payments were checked are marked **Not checked**.

The Badge orders page also sets the payment address, the price and which existing badges are for sale. It needs `OPERATOR`, and so do its routes. The staff badge, badges with staff, moderator, admin or operator in their text and badges people made for themselves are never for sale. A change of address is written to the server log with who made it.

| Setting                         | Default                                        | What it does                                                         |
| ------------------------------- | ---------------------------------------------- | -------------------------------------------------------------------- |
| `badgeStore.enabled`            | true                                           | Turns ordering on or off. Orders already made can still be reviewed. |
| `badgeStore.solAddress`         | `FcgfJdjmkc74b4SMPykv5yK34yqFCcUX7UUvHV2T9M5F` | The address buyers pay.                                              |
| `badgeStore.priceUsd`          | `15`                                           | The price in US dollars. The window converts it to SOL at the live price. |
| `badgeStore.fixedPriceSol`     | `null`                                         | A price in SOL to charge instead of converting `priceUsd`. |
| `badgeStore.notForSaleBadgeIds` | `[]`                                           | Existing badges that can't be bought. |
| `badgeStore.solanaRpcUrl`       | `https://api.mainnet-beta.solana.com`          | The Solana server payments are looked up on. |
| `badgeStore.reviewerUsername`   | `t`                                            | Who gets the order DMs. Nobody gets one when no account has this username. |

Orders are kept in the `badge_orders` table and the amounts shown to buyers in `badge_quotes`. An approved badge is an ordinary profile badge, so staff can edit or remove it under Profile badges like any other.

## Rarity

Every badge and tier has one of Discord's rarity labels: Common, Rare, Epic or Mythic. The client shows the label next to Rare and above. Ten-tier badges are Common for tiers 1 to 3, Rare for 4 to 6, Epic for 7 to 9 and Mythic for tier 10. Nitro goes Common, Common, Rare, Rare, Epic, Epic, Mythic, Mythic. Server Booster is Common for levels 1 to 3, Rare for 4 to 6, Epic for 7 and 8 and Mythic for 9. Staff is Mythic. Discord does not publish its own rarity for each tier, so these follow how rare each tier is to reach.

## Icons

The tier icons are from [mezotv/discord-badges](https://github.com/mezotv/discord-badges) (MIT) and live in `assets/badge-icons`, served at `/badge-icons/<name>.png`.

## Hiding and ordering

**Customize Your Badges** hides badges and changes their order. The settings are stored by directory badge id, so a badge keeps its place when it moves up a tier. Every badge can be hidden except Nitro. A staff badge shows first until it's moved.

### SOL price

The SOL price comes from CoinGecko. When CoinGecko doesn't answer, it comes from Coinbase, then from Kraken. The server keeps a price for a minute. When none of the three answer, it keeps using the last price it got. When it has never had a price, the window says the price couldn't be fetched, and no orders can be placed.

The amount is rounded up to 4 decimal places before the buyer's own digits are added. The same amount is shown for 15 minutes and can be paid for an hour. Each order records the SOL amount and the dollar price. The admin panel and the reviewer's DM show both.

Hovering a badge shows a line under its name: how long you've subscribed or boosted, the hours or games counted, or how the badge is earned. Badges made in the admin panel say "Custom badge".
