import definePlugin from "@utils/types";
import { closeAllModals, ExpressionPickerStore, FluxDispatcher, NavigationRouter } from "@webpack/common";

import { FosscordAuthor } from "../fosscordCore/shared";
import { isStaleClientError, planRecovery, type Recovery } from "./recovery";

interface Boundary {
    setState(state: { error: Error | null; info: unknown }): void;
}

const RELOADED_AT = "fosscordCrashReloadedAt";

const storage = (() => {
    try {
        return window.sessionStorage;
    } catch {
        return undefined;
    }
})();

const crashes: number[] = [];
const recovering = new WeakSet<Boundary>();

const attempt = (action: () => unknown) => {
    try {
        action();
    } catch (error) {
        console.error("[crash-guard]", error);
    }
};

const lastReload = () => (storage ? Number(storage.getItem(RELOADED_AT)) || 0 : Date.now());

const report = (error: unknown, info: unknown, recovery: Recovery) => {
    const details = error as Partial<Error> | null;
    const component = (info as { componentStack?: string } | null)?.componentStack;
    const properties = {
        path: location.pathname,
        message: String(details?.message ?? error),
        stack: String(details?.stack ?? ""),
        component_stack: String(component ?? ""),
        build: String((window as { GLOBAL_ENV?: { SENTRY_TAGS?: { buildId?: string } } }).GLOBAL_ENV?.SENTRY_TAGS?.buildId ?? ""),
        recovery,
    };
    fetch("/api/v9/science", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ events: [{ type: "client_crash", properties }] }),
        keepalive: true,
    }).catch(() => undefined);
};

const closeOverlays = () => {
    attempt(() => ExpressionPickerStore.closeExpressionPicker());
    attempt(() => closeAllModals());
    for (const type of ["CONTEXT_MENU_CLOSE", "USER_PROFILE_MODAL_CLOSE", "LAYER_POP_ALL"] as const) attempt(() => FluxDispatcher.dispatch({ type } as never));
};

export default definePlugin({
    name: "FosscordCrashGuard",
    description: "Brings the app back after a crash instead of leaving people on the crash screen, and reports the crash to this instance's log.",
    authors: [FosscordAuthor],
    required: true,

    handleCrash(boundary: Boundary, error: unknown, info: unknown) {
        boundary.setState({ error: (error as Error | null) ?? new Error("Unknown crash"), info });
        if (recovering.has(boundary)) return;
        const now = Date.now();
        while (crashes.length && now - crashes[0] > 60_000) crashes.shift();
        crashes.push(now);
        const recovery = planRecovery({ crashes: crashes.length, stale: isStaleClientError(error), sinceReload: now - lastReload() });
        attempt(() => report(error, info, recovery));
        if (recovery === "none") return;
        recovering.add(boundary);
        setTimeout(() => {
            recovering.delete(boundary);
            if (recovery === "reload") {
                attempt(() => storage?.setItem(RELOADED_AT, String(Date.now())));
                return location.reload();
            }
            closeOverlays();
            if (recovery === "home") attempt(() => NavigationRouter.transitionTo("/channels/@me"));
            boundary.setState({ error: null, info: null });
        }, 1);
    },

    patches: [
        {
            find: "window.DiscordErrors={softCrash:",
            replacement: {
                match: /(triggerSoftCrash\((\i),(\i)\)\{.{0,80}?)this\.setState\(\{error:\2,info:\3\}\)/,
                replace: "$1$self.handleCrash(this,$2,$3)",
            },
        },
    ],
});
