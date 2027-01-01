import definePlugin from "@utils/types";
import { findByPropsLazy } from "@webpack";
import { RestAPI, useEffect, useRef } from "@webpack/common";

import { FosscordAuthor } from "../fosscordCore/shared";

type Layout = Record<string, unknown>;
type Factory = (key: string, options: Layout) => Layout;
type Method = "GET" | "POST" | "DELETE";
type QuizPage = { mount(root: HTMLElement, options: { request(method: Method, url: string, body?: unknown): Promise<unknown> }): Promise<void> };

const ShieldIcons = findByPropsLazy("ShieldUserIcon") as Record<string, unknown>;

let script: Promise<QuizPage> | undefined;

const loadPage = () => {
    script ??= new Promise<QuizPage>((resolve, reject) => {
        const tag = document.createElement("script");
        tag.src = "/hypesquad/page.js";
        tag.onload = () => resolve((window as unknown as { HYPESQUAD_PAGE: QuizPage }).HYPESQUAD_PAGE);
        tag.onerror = () => {
            script = undefined;
            tag.remove();
            reject(new Error("The HypeSquad page couldn't be loaded."));
        };
        document.head.append(tag);
    });
    return script;
};

const request = async (method: Method, url: string, body?: unknown) => {
    const call = { GET: RestAPI.get, POST: RestAPI.post, DELETE: RestAPI.del }[method];
    return (await call({ url, body })).body;
};

function HypeSquadPanel() {
    const root = useRef<HTMLDivElement>(null);
    useEffect(() => {
        const node = root.current;
        if (!node) return;
        loadPage()
            .then((page) => node.isConnected && page.mount(node, { request }))
            .catch((error: Error) => {
                node.textContent = error.message;
            });
    }, []);
    return <div ref={root} />;
}

export default definePlugin({
    name: "FosscordHypeSquad",
    description: "Brings back the HypeSquad page in settings with the original house quiz",
    authors: [FosscordAuthor],
    required: true,

    entry(sidebarItem: Factory, panel: Factory) {
        const title = () => "HypeSquad";
        const content = { key: "hypesquad_custom", type: 19, Component: HypeSquadPanel, useSearchTerms: () => ["HypeSquad", "house quiz"] };
        const category = { key: "hypesquad_category", type: 5, buildLayout: () => [content] };
        return sidebarItem("hypesquad_sidebar_item", {
            useTitle: title,
            icon: ShieldIcons.ShieldUserIcon,
            buildLayout: () => [panel("hypesquad_panel", { useTitle: title, buildLayout: () => [category] })],
        });
    },

    patches: [
        {
            find: ".CONNECTIONS_ADD_CONNECTIONS_SETTING,{Component:",
            replacement: [
                {
                    match: /(?<=\(0,(\i\.\i)\)\(\i\.\i\.CONNECTED_APPS_PANEL,\{.{0,200}?\}\)),(\i=\(0,(\i\.\i)\)\(\i\.\i\.CONNECTED_APPS_SIDEBAR_ITEM,)/,
                    replace: ",fcHypeSquad=$self.entry($3,$1),$2",
                },
                {
                    match: /(\.GAMES_AND_APPS_SECTION,\{.{0,120}?buildLayout:\(\)=>\[[^\]]+)\]/,
                    replace: "$1,fcHypeSquad]",
                },
            ],
        },
    ],
});
