import { HeaderBarButton } from "@api/HeaderBar";
import definePlugin from "@utils/types";
import { FluxDispatcher } from "@webpack/common";

import { FosscordAuthor } from "../fosscordCore/shared";

const SOCKET = "last-meadow";
const installed = (window as unknown as { GLOBAL_ENV?: { LAST_MEADOW?: boolean } }).GLOBAL_ENV?.LAST_MEADOW === true;

let frame: HTMLIFrameElement | null = null;

const setActivity = (activity: unknown) => FluxDispatcher.dispatch({ type: "LOCAL_ACTIVITY_UPDATE", socketId: SOCKET, pid: 0, activity } as never);

const close = () => {
    if (!frame) return;
    frame.remove();
    frame = null;
    setActivity(null);
};

const onMessage = (event: MessageEvent) => {
    if (!frame || event.source !== frame.contentWindow || event.origin !== location.origin || event.data?.source !== SOCKET) return;
    if (event.data.type === "close") close();
    if (event.data.type === "activity") setActivity(event.data.activity);
};

const open = () => {
    if (frame) return;
    frame = document.createElement("iframe");
    frame.src = "/last-meadow";
    frame.title = "Last Meadow Online";
    frame.allow = "autoplay";
    frame.style.cssText = "position:fixed;inset:0;z-index:10000;width:100%;height:100%;border:0;background:#fff";
    frame.onload = () => frame?.focus();
    document.body.append(frame);
};

function LeafIcon({ width = 20, height = 20 }: { width?: number; height?: number }) {
    return (
        <svg width={width} height={height} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
            <path d="M20.6 2.6c.5-.1.9.3.9.8.2 5.9-.8 10.2-3.4 12.9-2.5 2.6-6.1 3-9.2 1.5l-4.2 4.2a1.2 1.2 0 0 1-1.7-1.7l4.2-4.2C5.7 13 6.1 9.4 8.7 6.9c2.7-2.7 6.6-3.9 11.9-4.3Zm-4.5 5.3a1 1 0 0 0-1.4 0l-5.2 5.2a1 1 0 0 0 1.4 1.4l5.2-5.2a1 1 0 0 0 0-1.4Z" />
        </svg>
    );
}

export default definePlugin({
    name: "FosscordLastMeadow",
    description: "Adds the leaf button that opens Last Meadow Online, when the server has the game installed",
    authors: [FosscordAuthor],
    required: true,

    start() {
        if (installed) window.addEventListener("message", onMessage);
    },

    stop() {
        window.removeEventListener("message", onMessage);
        close();
    },

    headerBarButton: {
        icon: LeafIcon,
        priority: -1,
        render: () => (installed ? <HeaderBarButton icon={LeafIcon} tooltip="Last Meadow Online" aria-label="Last Meadow Online" onClick={open} /> : null),
    },
});
