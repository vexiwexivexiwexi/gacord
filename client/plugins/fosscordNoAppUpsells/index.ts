import definePlugin from "@utils/types";

import { appsOffered, hasMobileApps, offered } from "./apps";
import { FosscordAuthor, hideNotices, hideSetting, redirectHome } from "../fosscordCore/shared";

export default definePlugin({
    name: "FosscordNoAppUpsells",
    description: "Keeps the download button for apps the instance publishes, and removes every other app prompt and the game library that only the desktop app fills.",
    authors: [FosscordAuthor],
    required: true,

    redirectHome,
    appsOffered,
    hasMobileApps,
    offered,

    patches: [
        hideNotices(["DOWNLOAD_NAG"]),
        {
            find: '"app-download-button"',
            replacement: {
                match: /return(?=.{0,50}id:"app-download-button")/,
                replace: "if(!$self.appsOffered)return null;return",
            },
        },
        {
            find: '"linux",!1,"tar.gz"',
            replacement: [
                {
                    match: /(\i)\.map\((?=\i=>\(0,\i\.jsx\)\(\i,\{isActive:)/g,
                    replace: "$self.offered($1).map(",
                },
                {
                    match: /(?<!=>)\(0,\i\.jsx\)\(\i,\{isActive:\i===(\i)\.platformKey,platform:\1,[^}]*\},\1\.platformKey\)/,
                    replace: "null",
                },
                {
                    match: /\(0,\i\.jsxs\)\("div",\{className:\i\.\i,children:\[!\i\.\i&&\(0,\i\.jsx\)\(\i\.\i,\{variant:"heading-sm\/medium"/,
                    replace: "$self.hasMobileApps&&$&",
                },
                {
                    match: /children:\(0,\i\.jsx\)\(\i\.\i,\{variant:"body-sm\/normal",children:\i\.intl\.format\(\i\.t[^)]*\)\}\)/,
                    replace: "children:null",
                },
            ],
        },
        {
            find: 'key:"download",iconUrl:',
            replacement: {
                match: /\(0,\i\.isWeb\)\(\)(?=&&\i\.push\(\{key:"download")/,
                replace: "!1",
            },
        },
        {
            find: '"Help Text Output Devices"',
            replacement: {
                match: /null!=\i\?(?=\(0,\i\.jsx\)\(\i\.\i,\{(?:messageType:\i\.\i\.WARNING,children|type:"warning",message):\i\(\i\)\.getWarningMessage\(\)[,}])/,
                replace: "!1?",
            },
        },
        {
            find: ".SYSTEM_CUSTOM_KEYBINDS_CATEGORY,{",
            replacement: hideSetting("SYSTEM_CUSTOM_KEYBINDS_CATEGORY"),
        },
        {
            find: "QUEST_HOME_DEPRECATED,render:",
            replacement: {
                match: /(path:\i\.\i\.APPLICATION_LIBRARY,render:)\i/,
                replace: "$1$self.redirectHome",
            },
        },
    ],
});
