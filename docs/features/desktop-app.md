# Desktop app

`desktop/` is a Windows app written in Rust. It opens the instance in its own window with the browser engine that is part of Windows (WebView2), so the installer is about 2 MB. Nothing in it comes from Discord's app.

## What it does

- Installs for the current user in one step, without administrator rights, and opens by itself.
- Asks which client year to use when it finishes installing. **Latest** is the current client. The list comes from `/era/years.json`, so it only offers years the instance has, and the question is skipped when there are none. The choice is the same one as **Client Year** in the settings and can be changed there. Updates don't ask.
- Shows a small loading window while it checks for updates, then opens `/app`. People who are signed out get the usual login page.
- Has its own minimize, maximize and close buttons. The current client shows them in its top bar. The 2015 to 2025 clients get a thin bar above the page.
- Loads every client year from the instance, so old years add nothing to the download.
- Shows the person as online on desktop instead of web, in every client year.
- Finds running games every 5 seconds and accepts Rich Presence from games and apps through `discord-ipc`. This is on unless someone turns it off in the Rich Presence settings.
- Keeps running in the tray when the window is closed. The tray menu has **Open on Startup**, **Start Minimized**, **Close Button Minimizes to Tray**, **Check for Updates** and **Quit**.
- Opens invite and channel links that start with the protocol in `app.json`, and sends every link to another site to the normal browser.

The microphone, camera and notifications are allowed for the instance's own address only.

## Settings and logo

`desktop/app.json` holds the name, address, link protocol and publisher. The logo is an option of the publish command below.

## Publishing

One command builds the app and offers it for download:

```bash
bun run publish:apps --icon path/to/logo.png
```

The logo is a square PNG or SVG. It is kept in `desktop/custom`, so later runs don't need `--icon`. Each run raises the version by one, which makes installed apps update themselves the next time they start.

Phone apps are published with the same command. Each option takes a file or an `https` link, such as a store or TestFlight page:

```bash
bun run publish:apps --apk path/to/app.apk
```

```bash
bun run publish:apps --ipa path/to/app.ipa
```

Everything goes to `assets/apps`, which Git ignores, so publishing on a server never gets in the way of `git pull`. A server running from the same folder offers the files right away. With Docker, rebuild the server image. When the live server runs from another folder, add `--to /path/to/that/folder`. Until something is published, the server offers the installer in `assets/desktop`.

An iPhone doesn't install an `.ipa` from a normal download. People need a sideloading tool, or a TestFlight or App Store link in its place.

## Download buttons

The download button in the current client and in every client year opens the client's own download window. It lists only what is published, and each button downloads from `/api/download?platform=win`, `android` or `ios`. `/download` picks the platform by itself. The button is hidden inside the desktop app and when nothing is published. There are no other prompts to download an app.

## Building

It builds on Linux with Rust, the `x86_64-pc-windows-gnu` target and `gcc-mingw-w64-x86-64`. `bun run publish:apps --check` names what is missing and how to install it.

`bun run build:desktop` updates the installer that is part of the repository, in `assets/desktop`. The server offers whichever of that and the published one has the higher version.

## Releasing an update

`publish:apps` does this. For the installer in the repository, raise `version` in both `desktop/Cargo.toml` and `desktop/setup/Cargo.toml` and build. The app compares its version with `/desktop/latest.json` each time it starts, downloads the new installer and checks its SHA-256 before running it. Whoever controls the instance's server can therefore update everyone's app.

The installer is not signed, so Windows warns about an unknown publisher until it is signed with a certificate.

## Tests

`cargo test --lib` in `desktop/` covers game matching, the Rich Presence protocol and update checks. `scripts/tests/desktop-app.test.cjs` covers the download address and the old clients.
