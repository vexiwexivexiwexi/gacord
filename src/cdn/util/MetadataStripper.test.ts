import assert from "node:assert/strict";
import { Readable } from "node:stream";
import { test } from "node:test";
import { MetadataStripper } from "./MetadataStripper";

const strip = async (data: Buffer, chunkSize = data.length) => {
    const chunks: Buffer[] = [];
    for (let offset = 0; offset < data.length; offset += chunkSize) chunks.push(data.subarray(offset, offset + chunkSize));
    const output: Buffer[] = [];
    for await (const chunk of Readable.from(chunks).pipe(new MetadataStripper())) output.push(chunk);
    return Buffer.concat(output);
};

const pngChunk = (type: string, data: Buffer = Buffer.alloc(0)) => {
    const size = Buffer.alloc(4);
    size.writeUInt32BE(data.length);
    return Buffer.concat([size, Buffer.from(type), data, Buffer.alloc(4, 7)]);
};
const webpChunk = (type: string, data: Buffer) => {
    const size = Buffer.alloc(4);
    size.writeUInt32LE(data.length);
    return Buffer.concat([Buffer.from(type), size, data, Buffer.alloc(data.length % 2)]);
};
const app1 = (content: Buffer) => {
    const size = Buffer.alloc(2);
    size.writeUInt16BE(content.length + 2);
    return Buffer.concat([Buffer.from([0xff, 0xe1]), size, content]);
};
const PNG = Buffer.from("89504e470d0a1a0a", "hex");
const secret = Buffer.from("52.5200 N 13.4050 E home address");
const webp = (exif: Buffer) =>
    Buffer.concat([
        Buffer.from("RIFF"),
        Buffer.from([90, 0, 0, 0]),
        Buffer.from("WEBP"),
        webpChunk("VP8X", Buffer.alloc(10, 1)),
        webpChunk("VP8 ", Buffer.alloc(9, 2)),
        webpChunk("EXIF", exif),
    ]);
const samples: [string, Buffer, Buffer][] = [
    [
        "png",
        Buffer.concat([PNG, pngChunk("IHDR", Buffer.alloc(13, 1)), pngChunk("eXIf", secret), pngChunk("IDAT", Buffer.alloc(50, 2)), pngChunk("tEXt", secret), pngChunk("IEND")]),
        Buffer.concat([PNG, pngChunk("IHDR", Buffer.alloc(13, 1)), pngChunk("IDAT", Buffer.alloc(50, 2)), pngChunk("IEND")]),
    ],
    ["webp", webp(secret), webp(Buffer.alloc(secret.length))],
    [
        "jpeg",
        Buffer.concat([
            Buffer.from([0xff, 0xd8]),
            app1(Buffer.concat([Buffer.from("Exif\0\0"), secret])),
            app1(Buffer.concat([Buffer.from("http://ns.adobe.com/xap/1.0/\0"), secret])),
            Buffer.alloc(40, 3),
            Buffer.from([0xff, 0xd9]),
        ]),
        Buffer.concat([Buffer.from([0xff, 0xd8]), Buffer.alloc(40, 3), Buffer.from([0xff, 0xd9])]),
    ],
];

test("removes metadata from images whatever size the chunks arrive in", async () => {
    for (const [name, input, expected] of samples)
        for (const size of [1, 2, 3, 7, 8, 13, 64, input.length]) assert.deepEqual(await strip(input, size), expected, `${name} in ${size} byte chunks`);
});

test("passes everything else through unchanged", async () => {
    const files = [
        Buffer.from("x"),
        Buffer.from([0xff]),
        Buffer.from([0xff, 0xe1]),
        Buffer.concat([Buffer.alloc(30, 0xff), Buffer.from([0xff, 0xe1, 0, 5]), Buffer.alloc(60, 9), Buffer.from([0xff])]),
        PNG,
        Buffer.concat([PNG, Buffer.from([0, 0, 1])]),
    ];
    for (const file of files) for (const size of [1, 5, file.length]) assert.deepEqual(await strip(file, size), file);
});

test("reads images made of many tiny pieces without freezing the server", async () => {
    const megabytes = 4 * 1024 * 1024;
    const tiny = [
        Buffer.concat([PNG, Buffer.alloc(megabytes)]),
        Buffer.concat([Buffer.from("RIFF\0\0\0\0WEBP"), Buffer.alloc(megabytes)]),
        Buffer.concat(Array.from({ length: 60000 }, () => app1(Buffer.concat([Buffer.from("Exif\0\0"), Buffer.alloc(20)])))),
        Buffer.concat(Array.from({ length: 1000000 }, () => Buffer.from([0xff, 0xe1]))),
    ];
    for (const image of tiny) {
        const started = performance.now();
        await strip(image);
        assert.ok(performance.now() - started < 2000);
    }
});
