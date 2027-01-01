# Rich Presence

The [desktop app](desktop-app.md) finds games by itself, with nothing else to install. The steps below are for people who use a browser.

A browser cannot see which games run on a computer. [arRPC](https://github.com/OpenAsar/arrpc) is a free program that can. It detects running games and accepts Rich Presence from games and apps the way Discord's desktop app does.

1. Install Node.js.
2. Run `npx arrpc` and leave it open.
3. Turn on **User Settings > Activity Privacy > Show games and apps from this computer**. In the 2015 to 2025 clients it is **User Settings > Rich Presence > Turn On**. The choice is shared by every year.
4. If the browser asks whether the site may access apps on this device, allow it.

The client connects to arRPC at `ws://127.0.0.1:1337` and retries every 20 seconds. Friends then see the name, text, images, timer, party size and buttons. Quit Discord's own desktop app first, because games send their activity to whichever program started first.

App names and images come from Discord's public API and CDN when `externalRequests.discordGames` is on. Button addresses are only sent to friends and people who share a server.

This works in every client year. Friends always receive the whole activity. What a client draws depends on what Discord had in that year: 2015 to 2017 only show the name of the game, and later years show the text and images. Ask to Join is not supported.
