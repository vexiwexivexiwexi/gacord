import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { Response } from "express";
import { Config } from "./Config";
import { ASSETS_FOLDER } from "./Constants";
import { DEFAULT_AVATAR_COLORS } from "./DefaultAvatars";
import { BrandAssetCache } from "./BrandAssetCache";
import { fetchBrandAsset, readBrandAssetFile, withinBrandImageLimits } from "./BrandAssetRequest";
import { DEFAULT_INSTANCE_NAME } from "../config/types/ClientConfiguration";
import { APP_THEME_COLOR, brandPageMarkup, iconTileMarkup, wordmarkMarkup } from "./BrandMarkup";

export {
    APP_THEME_COLOR,
    BRAND_COLOR,
    placeholderAvatarSvg,
    qrLogoSvg,
} from "./BrandMarkup";

export const DEFAULT_FAVICON_FILE = path.join(ASSETS_FOLDER, "public", "branding", "favicon.svg");

export const DEFAULT_ICON_FILE = path.join(ASSETS_FOLDER, "icon.png");

export type BrandImage = { url: string } | { file: string };

export const resolveBrandImage = (value?: string | null): BrandImage | null => {
    const trimmed = value?.trim();
    if (!trimmed) return null;
    if (/^https?:\/\//i.test(trimmed)) return { url: trimmed };
    const file = path.resolve(ASSETS_FOLDER, "..", trimmed);
    return fs.statSync(file, { throwIfNoEntry: false })?.isFile() ? { file } : null;
};

export const instanceIcon = () => resolveBrandImage(Config.get().client.icon) ?? resolveBrandImage(Config.get().general.image);

export const instanceLogo = () => resolveBrandImage(Config.get().client.logo);

export const instanceName = () => Config.get().client.instanceName || Config.get().general.instanceName || DEFAULT_INSTANCE_NAME;

export const helpUrl = () => {
    const url = Config.get().client.helpUrl?.trim();
    return url && /^https?:\/\//i.test(url) ? url : null;
};

const fileVersion = (file: string) => {
    const stat = fs.statSync(file, { throwIfNoEntry: false, bigint: true });
    return stat?.isFile() ? `${file}:${stat.dev}:${stat.ino}:${stat.mtimeNs}:${stat.ctimeNs}:${stat.size}` : null;
};

const version = (image: BrandImage) =>
    createHash("sha1")
        .update("file" in image ? (fileVersion(image.file) ?? JSON.stringify(image)) : JSON.stringify(image))
        .digest("hex")
        .slice(0, 8);

export const brandImageUrls = () => {
    const icon = instanceIcon();
    const logo = instanceLogo();
    return {
        icon: icon ? `/static/logo.png?v=${version(icon)}` : null,
        logo: logo ? `/static/wordmark?v=${version(logo)}` : null,
    };
};

export const instanceIconTile = () => iconTileMarkup(brandImageUrls().icon ?? "/favicon.ico");

export const brandPage = (html: string) => brandPageMarkup(html, instanceName(), brandImageUrls().icon ?? "/favicon.ico");

export const sendBrandImage = (res: Response, image: BrandImage, cacheControl = "public, max-age=21600") => {
    res.set("Cache-Control", cacheControl);
    if ("url" in image) return res.redirect(302, image.url);
    return res.sendFile(image.file, { cacheControl: false, dotfiles: "allow" });
};

const iconDataUris = new BrandAssetCache<string>();

const MIME_TYPES: Record<string, string> = {
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".gif": "image/gif",
    ".webp": "image/webp",
    ".svg": "image/svg+xml",
};

const fetchDataUri = async (url: string) => {
    const asset = await fetchBrandAsset(url, true);
    return asset ? `data:${asset.type};base64,${asset.data.toString("base64")}` : null;
};

export const instanceIconDataUri = async () => {
    const icon = instanceIcon();
    if (!icon) return null;
    if ("file" in icon) {
        const fingerprint = fileVersion(icon.file);
        if (!fingerprint) return null;
        return iconDataUris.get(`file:${fingerprint}`, async () => {
            const data = await readBrandAssetFile(icon.file);
            return data ? `data:${MIME_TYPES[path.extname(icon.file).toLowerCase()] ?? "image/png"};base64,${data.toString("base64")}` : null;
        });
    }
    return iconDataUris.get(`url:${icon.url}`, () => fetchDataUri(icon.url));
};

export const wordmarkSvg = (box?: [number, number], iconUri: string | null = null) => wordmarkMarkup(instanceName(), box, iconUri);

const appIcons = new BrandAssetCache<Buffer>();

const renderAppIcon = async (image: BrandImage, size: number) => {
    const { Jimp } = await import("jimp");
    const source = "file" in image ? await readBrandAssetFile(image.file) : (await fetchBrandAsset(image.url))?.data;
    if (!source || !withinBrandImageLimits(source)) return null;
    const icon = await Jimp.read(source);
    if ("file" in image && image.file === DEFAULT_ICON_FILE) return icon.resize({ w: size, h: size }).getBuffer("image/png");
    const inner = Math.round(size * 0.62);
    icon.scaleToFit({ w: inner, h: inner });
    const canvas = new Jimp({
        width: size,
        height: size,
        color: parseInt(`${APP_THEME_COLOR.slice(1)}ff`, 16),
    });
    canvas.composite(icon, Math.round((size - icon.bitmap.width) / 2), Math.round((size - icon.bitmap.height) / 2));
    return canvas.getBuffer("image/png");
};

export const appIconPng = (size: number) => {
    if (![180, 192, 512].includes(size)) return Promise.resolve(null);
    const image = instanceIcon() ?? { file: DEFAULT_ICON_FILE };
    const key = `${version(image)}:${size}`;
    return appIcons.get(key, () => renderAppIcon(image, size)).then((png) => png ?? appIcons.get(`default:${size}`, () => renderAppIcon({ file: DEFAULT_ICON_FILE }, size)));
};

export const appIconUrl = (size: number) => `/assets/pwa/icon-${size}.png?v=${version(instanceIcon() ?? { file: DEFAULT_ICON_FILE })}`;

const EMAIL_IMAGE_SIDES = { icon: 144, wordmark: 800 };

export type EmailImage = keyof typeof EMAIL_IMAGE_SIDES;

const PNG_SIGNATURE = Buffer.from("89504e470d0a1a0a", "hex");

const emailImages = new BrandAssetCache<Buffer>();

export const emailImageSource = (kind: EmailImage) => (kind === "icon" ? (instanceIcon() ?? { file: DEFAULT_ICON_FILE }) : instanceLogo());

const renderEmailPng = async (image: BrandImage, side: number) => {
    const source = "file" in image ? await readBrandAssetFile(image.file) : (await fetchBrandAsset(image.url))?.data;
    if (!source) return null;
    if (source.subarray(0, PNG_SIGNATURE.length).equals(PNG_SIGNATURE)) return source;
    const sharp = (await import("sharp")).default;
    const input = { limitInputPixels: 16777216, animated: false };
    const { format } = await sharp(source, input).metadata();
    return sharp(source, input)
        .resize({ width: side, height: side, fit: "inside", withoutEnlargement: format !== "svg" })
        .png()
        .timeout({ seconds: 5 })
        .toBuffer();
};

export const emailImagePng = (kind: EmailImage) => {
    const image = emailImageSource(kind);
    return image ? emailImages.get(`${kind}:${version(image)}`, () => renderEmailPng(image, EMAIL_IMAGE_SIDES[kind])) : Promise.resolve(null);
};

export const emailImageUrls = () => {
    const logo = instanceLogo();
    return {
        icon: `/static/email/icon.png?v=${version(instanceIcon() ?? { file: DEFAULT_ICON_FILE })}`,
        logo: logo ? `/static/email/wordmark.png?v=${version(logo)}` : null,
    };
};

export const appManifest = () => {
    const name = instanceName();
    return {
        id: "/app",
        name,
        short_name: name,
        start_url: "/app",
        scope: "/",
        display: "standalone",
        background_color: APP_THEME_COLOR,
        theme_color: APP_THEME_COLOR,
        icons: [192, 512].flatMap((size) =>
            ["any", "maskable"].map((purpose) => ({
                src: appIconUrl(size),
                sizes: `${size}x${size}`,
                type: "image/png",
                purpose,
            })),
        ),
    };
};

export const DISCORD_LOGO_PATH =
    "M20.317 4.3698a19.7913 19.7913 0 00-4.8851-1.5152.0741.0741 0 00-.0785.0371c-.211.3753-.4447.8648-.6083 1.2495-1.8447-.2762-3.68-.2762-5.4868 0-.1636-.3933-.4058-.8742-.6177-1.2495a.077.077 0 00-.0785-.037 19.7363 19.7363 0 00-4.8852 1.515.0699.0699 0 00-.0321.0277C.5334 9.0458-.319 13.5799.0992 18.0578a.0824.0824 0 00.0312.0561c2.0528 1.5076 4.0413 2.4228 5.9929 3.0294a.0777.0777 0 00.0842-.0276c.4616-.6304.8731-1.2952 1.226-1.9942a.076.076 0 00-.0416-.1057c-.6528-.2476-1.2743-.5495-1.8722-.8923a.077.077 0 01-.0076-.1277c.1258-.0943.2517-.1923.3718-.2914a.0743.0743 0 01.0776-.0105c3.9278 1.7933 8.18 1.7933 12.0614 0a.0739.0739 0 01.0785.0095c.1202.099.246.1981.3728.2924a.077.077 0 01-.0066.1276 12.2986 12.2986 0 01-1.873.8914.0766.0766 0 00-.0407.1067c.3604.698.7719 1.3628 1.225 1.9932a.076.076 0 00.0842.0286c1.961-.6067 3.9495-1.5219 6.0023-3.0294a.077.077 0 00.0313-.0552c.5004-5.177-.8382-9.6739-3.5485-13.6604a.061.061 0 00-.0312-.0286zM8.02 15.3312c-1.1825 0-2.1569-1.0857-2.1569-2.419 0-1.3332.9555-2.4189 2.157-2.4189 1.2108 0 2.1757 1.0952 2.1568 2.419 0 1.3332-.9555 2.4189-2.1569 2.4189zm7.9748 0c-1.1825 0-2.1569-1.0857-2.1569-2.419 0-1.3332.9554-2.4189 2.1569-2.4189 1.2108 0 2.1757 1.0952 2.1568 2.419 0 1.3332-.946 2.4189-2.1568 2.4189Z";

export const defaultAvatarSvg = (index: number) =>
    `<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256" viewBox="0 0 256 256"><rect width="256" height="256" fill="${DEFAULT_AVATAR_COLORS[index % DEFAULT_AVATAR_COLORS.length]}"/><g fill="#fff" transform="translate(53 54) scale(6.25)"><path d="${DISCORD_LOGO_PATH}"/></g></svg>`;
