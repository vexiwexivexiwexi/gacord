# Crash recovery

When something in the client throws while rendering, Discord replaces the whole app with a crash screen and asks for a refresh. `client/plugins/fosscordCrashGuard` brings the app back instead.

| Crashes within 60 seconds | What happens                                                          |
| ------------------------- | --------------------------------------------------------------------- |
| 1                         | Closes menus, dialogs and settings and shows the same channel again.  |
| 2                         | Does the same and opens the friends page.                             |
| 3 or more                 | Reloads the page, at most once every 5 minutes. Then the crash screen. |

A part of the client that fails to download, for example after an update while a tab was open, reloads the page right away under the same 5 minute limit.

Each crash is posted to `/api/v9/science` and the server writes it to its log as one `[ClientCrash]` line with the page, message, stack, React component stack, client build and browser. The query string of the page is dropped, fields are cut to a fixed length and the server logs at most 60 crashes a minute.
