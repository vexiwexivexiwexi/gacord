# Client year

User Settings > Appearance > Client year switches the browser to Discord's real client from an earlier year. The choice is kept in the `client_era` cookie, so it applies to one browser. Years that aren't installed are greyed out.

| Year | Build            | State                                    |
| ---- | ---------------- | ---------------------------------------- |
| 2015 | 23 December 2015 | Works, see the limits below              |
| 2016 | 22 December 2016 | Works, see the limits below              |
| 2017 | 17 May 2017      | Works, see the limits below              |
| 2018 | 31 December 2018 | Works, see the limits below              |
| 2019 | 29 December 2019 | Works, see the limits below              |
| 2020 | 24 December 2020 | Works, see the limits below              |
| 2021 | 16 December 2021 | Works, see the limits below              |
| 2022 | 20 December 2022 | Works, see the limits below              |
| 2023 | 24 March 2023    | Works, see the limits below              |
| 2024 | 19 May 2024      | Works, see the limits below              |
| 2025 | 14 June 2025     | Works, see the limits below              |
| 2026 | current          | The normal client from `generate:client` |

## Installing a year

```sh
bun run generate:era 2015 2016 2017 2018 2019 2020 2021 2022 2023 2024 2025
```

This downloads each client into `assets/cache_eras/<year>`. 2015 to 2018 come from Oldcord's CDN, which is also the last place later years look for images, and later years from Discord's own CDN, which still serves the files of old builds. Later builds are split into many small pieces. The downloader reads their names from the build's own loader and checks all of them against one hash, `pieces` in `client/eras.json`. Images that are missing or corrupted there come from Discord's CDN, or from the same picture in a later build listed under `replacements` in `client/eras.json`. Scripts that are missing there come from Discord's CDN too. Scripts and stylesheets must match the hashes in `client/eras.json`. The emoji come from the `twemoji` npm package. The command also downloads the call encryption library of Discord's current client into `assets/cache_eras/voice`, pinned by hash in `client/era-voice.json`. Never commit or redistribute the downloaded files. No restart is needed.

In Docker, run `docker compose exec server bun scripts/era-client.js 2015 2016 2017 2018 2019 2020 2021 2022 2023 2024 2025`. The files are kept in the `/data/client` volume. On a native install, run it in the source checkout and copy `assets/cache_eras` to `/opt/gacord/assets/cache_eras`.

### Updates

A new version of Gacord can change how the old clients are built. When the server starts, it rebuilds every installed year that was made by another version, in the background, and logs `[era-client] updating ...`. The old files stay in use until each year is done. It never installs a year that isn't there yet. To run the same update by hand, use `bun run generate:era --outdated`. Set `ERA_AUTO_UPDATE=false` to turn the automatic update off.

## Switching back

Open User Settings > Appearance in the old client (**Client Year** in 2020 and later) and pick 2026. If the old client doesn't load, open `/channels/@me?client=current` to use the current client for that page load, then pick a year in its settings or clear the site's cookies.

## How it works

- `src/bundle/EraClient.ts` serves the old client on `/app`, `/login`, `/register` and `/channels`. Every other page, including invites, uses the current client. A sign-up link that carries a token or an invite also uses the current client.
- `client/eras/<year>.js` holds the text rewrites applied while downloading: hosts, asset paths, the instance name and the year picker.
- `assets/era_clients/core.js` and `assets/era_clients/<year>.js` run before the old client. `core.js` has the parts every year shares and `modern.js` the parts 2016 to 2019 share. `late.js` has the parts 2020 to 2025 share. Those clients already speak a format close to the current one, so it translates much less. Together they translate the old REST and gateway formats to API v9 in the browser. The server's API is unchanged.
- `assets/era_clients/signup.js` makes the old sign-up forms work. It solves the built-in sign-up check in the background and removes fields the server doesn't know. It opens the current sign-up page instead when the instance uses Turnstile or asks for something the old form can't show, such as an instance invite or a reason to join.
- `assets/era_clients/voice.js` replaces the old client's WebRTC connection, which modern browsers no longer support, and translates its voice gateway messages. `assets/era_clients/voice-worker.js` encrypts and decrypts the audio and video. `assets/era_clients/video.js` sends and watches shared screens in 2015 to 2019. `assets/era_clients/stage.js` adds the camera and screen buttons and the video area to 2015, 2016 and the server channels of 2017, which never had them. The clients from 2020 on keep their own WebRTC code, and `assets/era_clients/secure.js` adds the call encryption around it.

Voice needs the media server from the normal setup. Calls are end-to-end encrypted like in the current client, and people on both clients can be in the same call. The old client refuses to join an unencrypted call. The microphone needs HTTPS or localhost. If it's blocked for the site, missing or in use by another app, unmuting shows a message that says so.

Theme and status changes made in the current client show up in an open old client right away. The clients up to 2021 only have light and dark, so the darker themes show as dark. The server and channel lists stay dark in light mode from 2015 to 2018, because Discord had no light version of them yet, and in 2015 and 2016 settings windows stay white in dark mode, as in the original clients.

The old clients expect every server to have a main channel. They get the first text channel that isn't hidden from everyone.

Role and channel permission edits only change the permissions the old client knows. Newer permissions keep their value.

## Names and accounts

The clients up to 2023 expect every username to have a four digit tag. Gacord's usernames don't, so the clients get made-up tags up to `#0005` that are never shown, and **Add Friend** takes a plain username. Real tags still show.

Accounts without an email count as claimed in every year, so the clients don't ask people to claim them. `client/eras/tags.js` and `client/eras/claimed.js` hold these rewrites.

## Avatar decorations and profile frames

Both show in every year, on the client's own avatars and profile cards. Discord added decorations in 2023 and frames later.

- **Decorations** show in chat, the member list, the friends and DM lists and on profiles. The clients from 2022 on have their own code for them, which was still switched off in 2022 and 2023. `assets/era_clients/cosmetics.js` draws them up to 2021. A change shows right away.
- **Frames** show around the small profile card and the full profile, and in the side panel of DMs in 2024 and 2025. 2015 only has the small card. The old clients don't know about frames, so `cosmetics.js` asks the server for the person's frame when a card opens.

`client/eras/cosmetics.js` holds the rewrites that put both inside the old client's own components. Decorations and frames can only be picked in the current client. Nameplates and profile effects don't show in the years that didn't have them.

## Video and screen sharing in 2015 to 2017

Discord added video calls in 2017 and video in servers in 2020, so these clients have no buttons for it or keep them switched off.

- **Camera and screen buttons** are in the voice panel at the bottom left, next to the disconnect button.
- **The video area** opens above the messages when someone in the call has a camera or screen on. Click a picture to see only that one, and again to see all. Each picture has a full screen button, and **Hide video** closes the area.
- **2017 DM calls** use the client's own video call screen, which Discord shipped switched off in that version.

A shared screen is sent as its own stream with sound, next to the camera. Sound needs a browser that can capture it. Video needs a browser that can encode H.264.

## Replies, threads and forums

Discord added replies in 2020, threads in 2021 and forums in 2022. `assets/era_clients/conversations.js` adds what a year is missing: all three up to 2019, threads and forums in 2020, and forums in 2021. From 2022 on the client's own versions are used.

- **Replies** show the quoted message above the text. Click it to jump there. To reply, open a message's menu and pick **Reply**. The bar above the text box turns the mention on or off.
- **Threads** you joined or opened are listed under their channel as text channels that start with an arrow. A message with a thread has a box that opens it. **Create Thread** is in the message menu. The bar above the text box joins or leaves the thread.
- **Forums and media channels** open as a text channel where each message is a post. Click its title to open the post. Writing in the channel starts a new post, and the first line is the title. Pick tags in the bar above the text box.

Private threads can only be started from the current client. Archived threads leave the channel list, and their box still opens them. Sorting and filtering forum posts isn't available.

## Limits of 2015

- Voice, video and screen sharing work in server voice channels only. There are no DM calls. They weren't released yet.
- An install from before voice was added shows a message when joining a voice channel. Run `generate:era 2015` again.
- Group DMs and categories aren't shown. Channels keep their category order.
- Clicking a reply only jumps to a message that is already loaded.
- Reactions, stickers and embeds from newer clients are shown as plain text or left out.
- The member list loads the first 100 members of a server.
- Accounts with two-factor authentication or a login captcha are sent to the current login page.
- 16 of the 1074 original images and sounds aren't available, mostly winter login artwork.
- Encrypted DMs can't be read.

## Limits of 2016

- Voice works in server channels, DMs and group DMs. Calling someone needs them to be a friend. Video and screen sharing work in all of them.
- Categories aren't shown. Channels keep their category order.
- Stickers show as text.
- There is no message search. It wasn't released yet.
- The member list loads the first 100 members of a server.
- 18 of the 2179 original images aren't available, mostly icons.
- Encrypted DMs can't be read.

## Limits of 2017

- Voice works in server channels, DMs and group DMs. Calling someone needs them to be a friend. Video and screen sharing work in all of them.
- Categories aren't shown. Discord added categories later in 2017. Channels keep their category order.
- Stickers show as text.
- The audit log leaves out kinds of changes that didn't exist yet.
- The member list loads the first 100 members of a server.
- 14 small icon files are missing from the source. 4 come from Discord builds of late 2017 and early 2018, pinned in `client/eras.json`, and 10 are redrawn in `assets/era_clients/2017.js`.
- 17 of the 2628 original images aren't available, mostly icons.
- The paid subscription page and the download buttons of the desktop app are left out.
- Encrypted DMs can't be read.

## Limits of 2018

- Voice works in server channels, DMs and group DMs. Calling someone needs them to be a friend. Video and screen sharing work, and screens shared from the current client open in a floating window.
- A shared screen is sent as its own stream with sound, next to the camera. Sound needs a browser that can capture it.
- Video and screen sharing need a browser that can encode H.264.
- The GIF picker and spoiler tags were still being tested on some accounts in December 2018. They are turned on for everyone here. GIFs come from the provider set in the instance's config.
- Stickers show as text.
- The member list loads as you scroll, in servers of any size.
- The audit log leaves out kinds of changes that didn't exist yet.
- The store, library, activity feed, Nitro, billing and download pages are left out.
- Encrypted DMs can't be read.

## Limits of 2019

- A shared screen is sent as its own stream with sound, like in 2018.
- Stickers show as text.
- Encrypted DMs can't be read.

## Limits of 2020 to 2025

- The "How'd the call go?" question after some calls is the original's. The answer isn't stored.
- Nitro, billing, gift and download pages are left out. The shop has no button in the sidebar, but it opens from the decoration picker in 2024 and 2025. The 2024 client doesn't know Orbs, so it only gets the normal prices.
- Features newer than the year don't show, or show as plain text.

Saving server settings works in every year from 2019 to 2025. The server accepts the empty `home_header` and `clan` fields the 2022 to 2024 clients always send. `client/eras/2025.js` keeps the server profile banner separate from the discovery splash, which `FosscordServerProfile` does in the current client.

The GIF picker first appears in 2018.

## Saved data

The old clients keep their saved browser data under an `era-<year>:` prefix, because their formats differ from the current client's and would overwrite its keybinds and settings. Only `token` is shared, so signing in or out counts for every year. `assets/era_clients/core.js` does this before the old client starts.

## The instance's own pages

`assets/era_clients/extras.js` adds **Handles** and **Custom Badge** to User Settings in every old client, and **Admin Panel** for people who can open it. They are drawn without React components of their own, so one file serves all years. Custom badges don't show on profiles in the old clients. The old "Get the desktop app" notice stays hidden.

**HypeSquad** has the house quiz in every year. See [badges.md](badges.md#hypesquad).
