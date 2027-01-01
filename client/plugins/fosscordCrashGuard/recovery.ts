export type Recovery = "retry" | "home" | "reload" | "none";

const RELOAD_COOLDOWN = 5 * 60_000;

export const isStaleClientError = (error: unknown) => {
    const { name, message } = (error ?? {}) as Partial<Error>;
    return name === "ChunkLoadError" || /Loading (?:CSS )?chunk .+ failed|dynamically imported module/i.test(String(message ?? ""));
};

export const planRecovery = ({ crashes, stale, sinceReload }: { crashes: number; stale: boolean; sinceReload: number }): Recovery => {
    const reload: Recovery = sinceReload > RELOAD_COOLDOWN ? "reload" : "none";
    if (stale) return reload;
    if (crashes <= 1) return "retry";
    if (crashes === 2) return "home";
    return reload;
};
