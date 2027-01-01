# Last Meadow Online

Last Meadow Online is the game Discord added to its client for April Fools 2026. The leaf button at the top right of the current client opens it over the app. It runs Discord's own game code and art against this server.

## Installing

```sh
bun run generate:last-meadow
```

This downloads the 167 files pinned in `client/last-meadow.json` from Discord's servers, checks each hash and writes them to `assets/cache_eras/last-meadow`, about 32 MB. The server also runs it at startup when the files are missing or outdated, unless `ERA_AUTO_UPDATE` is `false`. The leaf button is hidden until the game is installed. Nothing downloaded is committed.

`scripts/last-meadow.js` patches the entry file so it starts the game instead of the whole client, and `assets/last_meadow/boot.js` puts the game on the page. `/last-meadow` serves the page and `client/plugins/fosscordLastMeadow` opens it in a frame. Only the English text is included.

## Playing

A player picks a combat class and a crafting class, and can change each once an hour. Adventuring gives materials, crafting turns them into items and battles use those items to hurt the dragon or help the others.

| Activity   | Cooldown  | XP  | Reward                                                              |
| ---------- | --------- | --- | ------------------------------------------------------------------- |
| Adventure  | None      | 20  | 1 to 3 of each material                                             |
| Crafting   | 2 minutes | 80  | 3 to 5 items                                                        |
| Battle     | 3 minutes | 120 | 500 to 1,500 damage as a Ranger, 2 to 4 healers or tanks otherwise  |

Level N needs 100 x N^1.5 XP and the highest level is 100. The level curve, cooldowns and recipes come from the game's own code. The XP and reward amounts are this server's, because Discord decided them on its servers. Supplies are shared by everyone and topped up to at least 25 every hour, so a small instance can't run out. A new dragon comes every week.

Progress is in `gorilla_players` and the shared supplies in `gorilla_counters`. The routes are in `src/api/routes/gorilla`.

## Badge

Finishing any activity gives the Last Meadow Online badge. Hovering it shows the player's level.
