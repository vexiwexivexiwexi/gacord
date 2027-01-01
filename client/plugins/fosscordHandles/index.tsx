import definePlugin from "@utils/types";
import type { ComponentType } from "react";

import { FosscordAuthor } from "../fosscordCore/shared";
import { HandlesPanel, WalletButtons } from "./HandlesPanel";

export default definePlugin({
    name: "FosscordHandles",
    description: "Adds Handles to Connections: attach crypto wallets, then claim, buy, sell, swap and switch handles",
    authors: [FosscordAuthor],
    required: true,

    walletButtons(innerClassName?: string) {
        return <WalletButtons innerClassName={innerClassName} />;
    },

    withHandles(setting: { Component: ComponentType }) {
        const Accounts = setting.Component;
        return {
            ...setting,
            Component: () => (
                <>
                    <Accounts />
                    <HandlesPanel />
                </>
            ),
        };
    },

    patches: [
        {
            find: ".CONNECTIONS_ADD_CONNECTIONS_SETTING,{Component:",
            replacement: [
                {
                    match: /(className:\i\.\i,children:\[)(?=\i\.map\(\i=>null!=\i&&\(0,\i\.jsx\)\(\i\.\i,\{application:\i,innerClassName:(\i\.\i)\},\i\.id\)\),\i\.map\(.{0,200}?USER_SETTINGS_CONNECTIONS\},\i\.type\)\)\])/,
                    replace: "$1$self.walletButtons($2),",
                },
                {
                    match: /(\(0,\i\.\i\))\((\i\.\i\.CONNECTIONS_CONNECTED_ACCOUNTS_SETTING),\{/,
                    replace: "((key,setting)=>$1(key,$self.withHandles(setting)))($2,{",
                },
                {
                    match: /(let\{verified:(\i)\}=\i,\i=\+!!(\i);if\()\3&&!\2\)/g,
                    replace: "$1!1)",
                },
                {
                    match: /(CONNECTIONS_CATEGORY,\{useTitle:\(\)=>)\i\.intl\.string\(\i\.t\["3fe7U5"\]\),useSubtitle:\(\)=>\i\.intl\.string\(\i\.t\.U22vw6\)/,
                    replace:
                        '$1"Connections & Handles",useSubtitle:()=>"Add your accounts from other sites, or add a crypto wallet to claim, buy, sell and swap handles. The handle you use is your username."',
                },
                {
                    match: /(CONNECTED_APPS_PANEL,\{useTitle:\(\)=>)\i\.intl\.string\(\i\.t\.lrVuZO\)/,
                    replace: '$1"Connections & Handles"',
                },
                {
                    match: /(CONNECTED_APPS_SIDEBAR_ITEM,\{useTitle:\(\)=>)\i\.intl\.string\(\i\.t\.lrVuZO\)/,
                    replace: '$1"Connections & Handles"',
                },
            ],
        },
        {
            find: 'location:"Integration Settings"',
            replacement: {
                match: /showTwitchCard:(\i)>0\|\|!\i&&\i,showYoutubeCard:(\i)>0\|\|!\i&&\i/,
                replace: "showTwitchCard:$1>0,showYoutubeCard:$2>0",
            },
        },
    ],
});
