const WINDOW_MS = 60_000;
const MAX_PER_WINDOW = 60;
const MAX_EVENTS = 5;
const FIELDS = { path: 200, message: 500, stack: 3000, component_stack: 1500, build: 40, user_agent: 200, recovery: 20 } as const;

let windowStart = 0;
let logged = 0;

const clean = (value: unknown, limit: number) => (typeof value === "string" ? value.slice(0, limit) : undefined);

export function readClientCrashes(body: unknown, userAgent?: string) {
    const events = (body as { events?: unknown } | null)?.events;
    if (!Array.isArray(events)) return [];
    return events
        .slice(0, 50)
        .filter((event) => event?.type === "client_crash" && event.properties && typeof event.properties === "object")
        .slice(0, MAX_EVENTS)
        .map(({ properties }) => {
            const values = { ...properties, path: clean(properties.path, FIELDS.path)?.split(/[?#]/)[0], user_agent: userAgent };
            return Object.fromEntries(Object.entries(FIELDS).flatMap(([field, limit]) => [[field, clean(values[field], limit)]].filter(([, value]) => value)));
        });
}

export function logClientCrashes(body: unknown, userAgent?: string, now = Date.now()) {
    const crashes = readClientCrashes(body, userAgent);
    if (now - windowStart >= WINDOW_MS) {
        windowStart = now;
        logged = 0;
    }
    for (const crash of crashes) {
        if (logged >= MAX_PER_WINDOW) return;
        logged++;
        console.error(`[ClientCrash] ${JSON.stringify(crash)}`);
    }
}
