import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";

const folder = path.join(import.meta.dirname, "..", "desktop", "icons");
const sizes = [16, 20, 24, 32, 40, 48, 64, 256];

export const writeIcons = async (source, output = folder) => {
    const draw = (size) =>
        sharp(source, { density: 300 })
            .resize(size, size, { fit: "contain", background: { r: 0, g: 0, b: 0, alpha: 0 } })
            .png()
            .toBuffer();
    const images = await Promise.all(sizes.map(draw));
    const head = Buffer.alloc(6 + 16 * sizes.length);
    head.writeUInt16LE(1, 2);
    head.writeUInt16LE(sizes.length, 4);
    let offset = head.length;
    sizes.forEach((size, at) => {
        const entry = 6 + 16 * at;
        head[entry] = head[entry + 1] = size % 256;
        head.writeUInt16LE(1, entry + 4);
        head.writeUInt16LE(32, entry + 6);
        head.writeUInt32LE(images[at].length, entry + 8);
        head.writeUInt32LE(offset, entry + 12);
        offset += images[at].length;
    });
    const loadingIcon = await draw(192);
    fs.mkdirSync(output, { recursive: true });
    fs.writeFileSync(path.join(output, "app.ico"), Buffer.concat([head, ...images]));
    fs.writeFileSync(path.join(output, "icon.png"), loadingIcon);
};

if (import.meta.main) {
    const source = process.argv[2] ?? path.join(folder, "icon.svg");
    await writeIcons(source);
    console.log(`[desktop-icon] wrote app.ico and icon.png from ${path.basename(source)}`);
}
