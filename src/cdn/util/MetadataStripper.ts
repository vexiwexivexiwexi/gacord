import { Transform, TransformCallback } from "node:stream";

const PNG_SIGNATURE = Buffer.from("89504e470d0a1a0a", "hex");
const PNG_METADATA = ["tIME", "iTXt", "tEXt", "zTXt", "eXIf", "dSIG"];
const WEBP_METADATA = ["EXIF", "XMP "];
const APP1 = Buffer.from("ffe1", "hex");
const APP1_METADATA = [Buffer.from("Exif\0\0"), Buffer.from("http://ns.adobe.com/xap"), Buffer.from("FLIR")];
const APP1_HEADER_BYTES = 4 + Math.max(...APP1_METADATA.map((marker) => marker.length));

type Segment = { action: "keep" | "drop" | "blank"; length: number; header?: number };

export class MetadataStripper extends Transform {
    private format?: "png" | "webp" | "other";
    private pending: Buffer = Buffer.alloc(0);
    private segment: Segment = { action: "keep", length: 0 };

    _transform(chunk: Buffer, _encoding: BufferEncoding, callback: TransformCallback) {
        this.strip(this.pending.length ? Buffer.concat([this.pending, chunk]) : chunk, false);
        callback();
    }

    _flush(callback: TransformCallback) {
        this.strip(this.pending, true);
        callback();
    }

    private strip(data: Buffer, atEnd: boolean) {
        this.pending = Buffer.alloc(0);
        if (!this.format) {
            if (data.length < 12 && !atEnd) {
                this.pending = data;
                return;
            }
            this.detect(data);
        }
        const output = Buffer.allocUnsafe(data.length);
        let written = 0;
        let offset = 0;
        while (offset < data.length) {
            if (!this.segment.length) {
                const next = this.nextSegment(data, offset, atEnd);
                if (!next) {
                    this.pending = data.subarray(offset);
                    break;
                }
                this.segment = next;
                if (next.header) {
                    written += data.copy(output, written, offset, offset + next.header);
                    offset += next.header;
                }
            }
            const end = Math.min(data.length, offset + this.segment.length);
            if (this.segment.action === "keep") written += data.copy(output, written, offset, end);
            else if (this.segment.action === "blank") {
                output.fill(0, written, written + end - offset);
                written += end - offset;
            }
            this.segment.length -= end - offset;
            offset = end;
        }
        if (written) this.push(output.subarray(0, written));
    }

    private detect(data: Buffer) {
        if (data.subarray(0, 8).equals(PNG_SIGNATURE)) {
            this.format = "png";
            this.segment = { action: "keep", length: 8 };
        } else if (data.toString("latin1", 0, 4) === "RIFF" && data.toString("latin1", 8, 12) === "WEBP") {
            this.format = "webp";
            this.segment = { action: "keep", length: 12 };
        } else this.format = "other";
    }

    private nextSegment(data: Buffer, offset: number, atEnd: boolean): Segment | null {
        const available = data.length - offset;
        if (this.format === "other") return this.nextApp1Segment(data, offset, atEnd);
        if (available < 8) return atEnd ? { action: "keep", length: available } : null;
        if (this.format === "png")
            return { action: PNG_METADATA.includes(data.toString("latin1", offset + 4, offset + 8)) ? "drop" : "keep", length: data.readUInt32BE(offset) + 12 };
        const size = data.readUInt32LE(offset + 4);
        const payload = size + (size % 2);
        if (!WEBP_METADATA.includes(data.toString("latin1", offset, offset + 4))) return { action: "keep", length: 8 + payload };
        return { action: "blank", header: 8, length: payload };
    }

    private nextApp1Segment(data: Buffer, offset: number, atEnd: boolean): Segment | null {
        const start = data.indexOf(APP1, offset);
        const available = data.length - offset;
        if (start === -1) {
            const splitMarker = !atEnd && data[data.length - 1] === APP1[0];
            if (splitMarker && available === 1) return null;
            return { action: "keep", length: splitMarker ? available - 1 : available };
        }
        if (start > offset) return { action: "keep", length: start - offset };
        if (available < APP1_HEADER_BYTES && !atEnd) return null;
        const isMetadata = APP1_METADATA.some((marker) => data.subarray(offset + 4, offset + 4 + marker.length).equals(marker));
        return isMetadata ? { action: "drop", length: data.readUInt16BE(offset + 2) + 2 } : { action: "keep", length: APP1.length };
    }
}
