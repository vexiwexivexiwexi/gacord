import fs from "node:fs";
import path from "node:path";

const ASSETS = path.join(__dirname, "..", "..", "..", "assets");

export const APP_FOLDERS = { built: path.join(ASSETS, "desktop"), published: path.join(ASSETS, "apps") };

export type AppPlatform = "win" | "android" | "ios";

interface WindowsRelease {
    version: string;
    file: string;
    sha256: string;
}

interface MobileRelease {
    file?: string;
    url?: string;
}

type Folders = typeof APP_FOLDERS;

const readJson = <T>(file: string) => {
    try {
        return JSON.parse(fs.readFileSync(file, "utf8")) as T;
    } catch {
        return undefined;
    }
};

const isNewer = (version: string, other: string) => version.localeCompare(other, "en", { numeric: true }) > 0;

export const windowsRelease = (folders: Folders = APP_FOLDERS) => {
    const [built, published] = [folders.built, folders.published].map((folder) => {
        const release = readJson<WindowsRelease>(path.join(folder, "latest.json"));
        return release?.file && fs.existsSync(path.join(folder, release.file)) ? { folder, release } : undefined;
    });
    if (!built || !published) return published ?? built;
    return isNewer(built.release.version, published.release.version) ? built : published;
};

export const appDownload = (platform: string, folders: Folders = APP_FOLDERS) => {
    if (platform === "win") {
        const found = windowsRelease(folders);
        return found && `/desktop/${encodeURIComponent(found.release.file)}`;
    }
    if (platform !== "android" && platform !== "ios") return undefined;
    const release = readJson<Partial<Record<AppPlatform, MobileRelease>>>(path.join(folders.published, "mobile.json"))?.[platform];
    if (release?.url) return release.url;
    return release?.file && fs.existsSync(path.join(folders.published, release.file)) ? `/desktop/${encodeURIComponent(release.file)}` : undefined;
};

export const publishedApps = (folders: Folders = APP_FOLDERS) => (["win", "android", "ios"] as const).filter((platform) => appDownload(platform, folders));

export const platformOf = (userAgent = ""): AppPlatform => {
    if (/android/i.test(userAgent)) return "android";
    return /iphone|ipad|ipod/i.test(userAgent) ? "ios" : "win";
};
