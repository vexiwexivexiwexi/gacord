import definePlugin from "@utils/types";
import { findByPropsLazy } from "@webpack";
import { React, RestAPI, UserStore, useEffect, useState } from "@webpack/common";

import { FosscordAuthor } from "../fosscordCore/shared";
import { BadgeStorePanel, openBadgeStore } from "./badgeStore";

type Jsx = (type: unknown, props: Record<string, unknown>) => React.ReactElement;
type Icons = Record<string, unknown>;
type Layout = Record<string, unknown>;
type Factory = (key: string, options: Layout) => Layout;

const ShieldIcons = findByPropsLazy("ShieldUserIcon") as Icons;
const StarIcons = findByPropsLazy("StarIcon") as Icons;

const access = new Map<string, Promise<boolean>>();

const isAdmin = () => {
    const id = UserStore.getCurrentUser()?.id;
    if (!id) return Promise.resolve(false);
    if (!access.has(id))
        access.set(
            id,
            RestAPI.get({ url: "/users/@me/admin-access" })
                .then((res: { body?: { admin?: boolean } }) => !!res.body?.admin)
                .catch(() => {
                    access.delete(id);
                    return false;
                }),
        );
    return access.get(id)!;
};

const adminUrl = () => `${location.protocol}//admin.${location.host.replace(/^(?:admin|www)\./, "")}/`;

function AdminItem({ jsx, item, icons, close }: { jsx: Jsx; item: unknown; icons: Icons; close: () => void }) {
    const [admin, setAdmin] = useState(false);
    useEffect(() => {
        let live = true;
        isAdmin().then((value) => live && setAdmin(value));
        return () => {
            live = false;
        };
    }, []);
    if (!admin) return null;
    return jsx(item, {
        action: "OPEN_ADMIN_PANEL",
        icon: ShieldIcons.ShieldUserIcon ?? icons.UserCircleIcon,
        label: "Admin Panel",
        onClick: () => {
            close();
            window.open(adminUrl(), "_blank", "noopener");
        },
    });
}

export default definePlugin({
    name: "FosscordAdminButton",
    description: "Adds Custom Badge to settings and the Shop and, for accounts that can open the admin panel, Admin Panel above Switch Accounts in your account menu.",
    authors: [FosscordAuthor],
    required: true,

    withAdmin(jsx: Jsx, item: unknown, icons: Icons, close: () => void, original: React.ReactElement) {
        return jsx(React.Fragment, {
            children: [jsx(AdminItem, { key: "admin", jsx, item, icons, close }), React.cloneElement(original, { key: "switch-accounts" })],
        });
    },

    badgeTab() {
        return { type: "page", key: "fosscord_custom_badge", text: "Custom Badge", onClick: () => openBadgeStore() };
    },

    badgeSettings(sidebarItem: Factory, panel: Factory) {
        const useTitle = () => "Custom Badge";
        const content = { key: "custom_badge_custom", type: 19, Component: BadgeStorePanel, useSearchTerms: () => ["Custom Badge", "buy a badge"] };
        const category = { key: "custom_badge_category", type: 5, buildLayout: () => [content] };
        return sidebarItem("custom_badge_sidebar_item", {
            useTitle,
            icon: StarIcons.StarIcon,
            buildLayout: () => [panel("custom_badge_panel", { useTitle, buildLayout: () => [category] })],
        });
    },

    patches: [
        {
            find: ".CONNECTIONS_ADD_CONNECTIONS_SETTING,{Component:",
            replacement: [
                {
                    match: /(\i)=\(0,(\i\.\i)\)\(\i\.\i\.CONNECTED_APPS_PANEL,\{.{0,200}?\}\),\i=\(0,(\i\.\i)\)\(\i\.\i\.CONNECTED_APPS_SIDEBAR_ITEM,\{.{0,200}?buildLayout:\(\)=>\[\1\]\}\)/,
                    replace: "$&,customBadgeItem=$self.badgeSettings($3,$2)",
                },
                {
                    match: /(\.GAMES_AND_APPS_SECTION,\{.{0,120}?buildLayout:\(\)=>\[[^\]]+)\]/,
                    replace: "$1,customBadgeItem]",
                },
            ],
        },
        {
            find: ".GAME_SERVERS),onClick:",
            replacement: {
                match: /(\{type:"page",key:\i\.\i\.ORBS,text:[^{}]+?onClick:\(\)=>\i\(\i\.\i\.ORBS\)\})\]/,
                replace: "$1,$self.badgeTab()]",
            },
        },
        {
            find: 'action:"PRESS_SWITCH_ACCOUNTS"',
            replacement: {
                match: /(\i)=(\(0,(\i)\.jsx\)\((\i),\{action:"PRESS_SWITCH_ACCOUNTS",icon:(\i)\.\i,label:[^{}]{0,80}?,onClick:\(\)=>\{(\i)\(\),[\s\S]{0,300}?children:\i\}\)\}\}\))(?=,\i=)/,
                replace: "$1=$self.withAdmin($3.jsx,$4,$5,$6,$2)",
            },
        },
    ],
});
