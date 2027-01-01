interface PlatformEntry {
    platformKey: number;
}

const { GLOBAL_ENV, InstanceDesktop } = window as Window & { GLOBAL_ENV?: { INSTANCE_APPS?: string[] }; InstanceDesktop?: unknown };
const PLATFORMS: Record<number, string> = { 1: "win", 3: "ios", 4: "android" };
const apps = InstanceDesktop ? [] : (GLOBAL_ENV?.INSTANCE_APPS ?? []);
const onPhone = /android|iphone|ipad|ipod/i.test(navigator.userAgent);

export const hasMobileApps = apps.includes("ios") || apps.includes("android");
export const appsOffered = onPhone ? hasMobileApps : apps.length > 0;

export const offered = <T extends PlatformEntry>(entries: T[]) =>
    entries
        .filter(({ platformKey }) => apps.includes(PLATFORMS[platformKey]))
        .map((entry) => ({ ...entry, url: () => `${location.origin}/api/download?platform=${PLATFORMS[entry.platformKey]}` }));
