import { ApplicationAssetUtils, fetchApplicationsRPC, FluxDispatcher } from "@webpack/common";

type Activity = { application_id?: string; name?: string; assets?: { large_image?: string; small_image?: string } };
type Message = { socketId?: string; pid?: number; activity: Activity | null };
export type BridgeStatus = "off" | "searching" | "connected";

const ADDRESS = "ws://127.0.0.1:1337";
const STORAGE_KEY = "FosscordRichPresence";
const RETRY_MS = 20_000;

type GameLink = Pick<WebSocket, "onopen" | "onmessage" | "onclose" | "close">;
const desktop = (window as Window & { InstanceDesktop?: { games(): GameLink } }).InstanceDesktop;
export const isBuiltIn = !!desktop;

const listeners = new Set<() => void>();
const names = new Map<string, Promise<string | undefined>>();
const latest = new Map<string, number>();
const shown = new Map<string, { raw: string; message: Message }>();

let socket: GameLink | null = null;
let retry: ReturnType<typeof setTimeout> | undefined;
let status: BridgeStatus = "off";

const setStatus = (value: BridgeStatus) => {
    status = value;
    listeners.forEach((listener) => listener());
};

const applicationName = (id: string) => {
    if (!names.has(id)) {
        const target: { application?: { name?: string } } = {};
        names.set(
            id,
            Promise.resolve(fetchApplicationsRPC(target, id))
                .then(() => target.application?.name)
                .catch(() => {
                    names.delete(id);
                    return undefined;
                }),
        );
    }
    return names.get(id)!;
};

const dispatch = (socketId: string, message: Message) => FluxDispatcher.dispatch({ type: "LOCAL_ACTIVITY_UPDATE", ...message, socketId });

const clearAll = () => {
    for (const socketId of shown.keys()) dispatch(socketId, { activity: null });
    shown.clear();
    latest.clear();
};

const restore = () => setTimeout(() => shown.forEach(({ message }, socketId) => dispatch(socketId, message)), 0);

async function complete(activity: Activity): Promise<Activity | null> {
    const id = activity.application_id;
    if (!id) return activity.name ? activity : null;
    const { large_image, small_image } = activity.assets ?? {};
    const wanted = [large_image, small_image];
    const [name, images] = await Promise.all([
        activity.name || applicationName(id),
        wanted.some(Boolean) ? ApplicationAssetUtils.fetchAssetIds(id, wanted as string[]).catch(() => []) : [],
    ]);
    if (!name) return null;
    const assets = activity.assets && { ...activity.assets, large_image: images[0] ?? undefined, small_image: images[1] ?? undefined };
    return { ...activity, name, ...(assets && { assets }) };
}

async function receive(raw: string) {
    const message = JSON.parse(raw) as Message;
    const socketId = String(message.socketId ?? "0");
    const turn = (latest.get(socketId) ?? 0) + 1;
    latest.set(socketId, turn);
    if (!message.activity) {
        if (shown.delete(socketId)) dispatch(socketId, { ...message, activity: null });
        return;
    }
    if (shown.get(socketId)?.raw === raw) return;
    const activity = await complete(message.activity);
    if (!activity || latest.get(socketId) !== turn || status !== "connected") return;
    shown.set(socketId, { raw, message: { ...message, activity } });
    dispatch(socketId, { ...message, activity });
}

function connect() {
    clearTimeout(retry);
    if (!isEnabled() || socket) return;
    setStatus("searching");
    const current: GameLink = desktop ? desktop.games() : new WebSocket(ADDRESS);
    socket = current;
    current.onopen = () => setStatus("connected");
    current.onmessage = (event) => void receive(String(event.data)).catch(() => undefined);
    current.onclose = () => {
        if (socket !== current) return;
        socket = null;
        clearAll();
        setStatus(isEnabled() ? "searching" : "off");
        if (isEnabled()) retry = setTimeout(connect, RETRY_MS);
    };
}

export const isEnabled = () => (localStorage.getItem(STORAGE_KEY) ?? (isBuiltIn ? "on" : "off")) === "on";
export const bridgeStatus = () => status;

export function startBridge() {
    FluxDispatcher.subscribe("CONNECTION_OPEN", restore);
    connect();
}

export function stopBridge() {
    FluxDispatcher.unsubscribe("CONNECTION_OPEN", restore);
    disconnect();
}

function disconnect() {
    clearTimeout(retry);
    const current = socket;
    socket = null;
    current?.close();
    clearAll();
    setStatus("off");
}

export function setEnabled(enabled: boolean) {
    localStorage.setItem(STORAGE_KEY, enabled ? "on" : "off");
    if (enabled) connect();
    else disconnect();
}

export const subscribe = (listener: () => void) => {
    listeners.add(listener);
    return () => void listeners.delete(listener);
};
