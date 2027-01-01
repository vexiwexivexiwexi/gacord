import definePlugin from "@utils/types";

import { FosscordAuthor } from "../fosscordCore/shared";

export default definePlugin({
    name: "FosscordServerProfile",
    description: "Keeps a server's profile banner separate from its discovery splash, so the unsaved changes bar closes after saving.",
    authors: [FosscordAuthor],
    required: true,
    patches: [
        {
            find: 'displayName="GuildProfileStore"',
            replacement: {
                match: /(description:\i\.description\?\?""),customBanner:\i\.discovery_splash\?\?null/,
                replace: "$1",
            },
        },
    ],
});
