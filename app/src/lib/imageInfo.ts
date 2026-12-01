/**
 * Reads what we need from a photo file without decoding it: type, displayed width/height
 * (respecting EXIF rotation) and, for JPEGs, the EXIF date taken.
 * Used for photos inside plain .zip files, which have no mosaic.json.
 */

export type ImageInfo = { mime: string; width: number; height: number; takenAt: string | null };

const u16 = (b: Uint8Array, o: number, le = false) => (le ? b[o]! | (b[o + 1]! << 8) : (b[o]! << 8) | b[o + 1]!);
const u32 = (b: Uint8Array, o: number, le = false) =>
  le ? (b[o]! | (b[o + 1]! << 8) | (b[o + 2]! << 16) | (b[o + 3]! << 24)) >>> 0 : ((b[o]! << 24) | (b[o + 1]! << 16) | (b[o + 2]! << 8) | b[o + 3]!) >>> 0;
const ascii = (b: Uint8Array, o: number, n: number) => String.fromCharCode(...b.subarray(o, o + n));

export function sniffMime(b: Uint8Array): string | null {
  if (b.length < 12) return null;
  if (b[0] === 0xff && b[1] === 0xd8) return "image/jpeg";
  if (b[0] === 0x89 && ascii(b, 1, 3) === "PNG") return "image/png";
  if (ascii(b, 0, 4) === "GIF8") return "image/gif";
  if (ascii(b, 0, 4) === "RIFF" && ascii(b, 8, 4) === "WEBP") return "image/webp";
  if (ascii(b, 4, 4) === "ftyp" && /^(heic|heix|hevc|mif1|msf1|heif)$/.test(ascii(b, 8, 4))) return "image/heic";
  return null;
}

export function readImageInfo(b: Uint8Array): ImageInfo | null {
  const mime = sniffMime(b);
  if (!mime) return null;
  try {
    if (mime === "image/png") return { mime, width: u32(b, 16), height: u32(b, 20), takenAt: null };
    if (mime === "image/gif") return { mime, width: u16(b, 6, true), height: u16(b, 8, true), takenAt: null };
    if (mime === "image/webp") return webp(b);
    if (mime === "image/jpeg") return jpeg(b);
  } catch {
    return null;
  }
  return null; // HEIC: dimensions need a full parser; only importable from .mosaic files (which carry them)
}

function webp(b: Uint8Array): ImageInfo | null {
  const chunk = ascii(b, 12, 4);
  if (chunk === "VP8X") return { mime: "image/webp", width: 1 + (b[24]! | (b[25]! << 8) | (b[26]! << 16)), height: 1 + (b[27]! | (b[28]! << 8) | (b[29]! << 16)), takenAt: null };
  if (chunk === "VP8L") {
    const bits = u32(b, 21, true);
    return { mime: "image/webp", width: (bits & 0x3fff) + 1, height: ((bits >> 14) & 0x3fff) + 1, takenAt: null };
  }
  if (chunk === "VP8 ") return { mime: "image/webp", width: u16(b, 26, true) & 0x3fff, height: u16(b, 28, true) & 0x3fff, takenAt: null };
  return null;
}

function jpeg(b: Uint8Array): ImageInfo | null {
  let width = 0, height = 0, orientation = 1;
  let takenAt: string | null = null;
  let o = 2;
  while (o + 4 < b.length) {
    if (b[o] !== 0xff) { o++; continue; }
    const marker = b[o + 1]!;
    if (marker === 0xd8 || (marker >= 0xd0 && marker <= 0xd7) || marker === 0x01) { o += 2; continue; }
    const len = u16(b, o + 2);
    if (marker === 0xe1 && ascii(b, o + 4, 4) === "Exif") {
      const exif = readExif(b, o + 10, o + 2 + len);
      orientation = exif.orientation;
      takenAt = exif.takenAt;
    } else if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
      height = u16(b, o + 5);
      width = u16(b, o + 7);
      break;
    } else if (marker === 0xda) {
      break; // image data starts; no size found
    }
    o += 2 + len;
  }
  if (!width || !height) return null;
  const rotated = orientation >= 5 && orientation <= 8; // 90 or 270 degrees: swap
  return { mime: "image/jpeg", width: rotated ? height : width, height: rotated ? width : height, takenAt };
}

/** Minimal TIFF/EXIF reader: Orientation (0x0112) from IFD0 and DateTimeOriginal (0x9003) from the Exif IFD. */
function readExif(b: Uint8Array, start: number, end: number): { orientation: number; takenAt: string | null } {
  const le = ascii(b, start, 2) === "II";
  const at = (off: number) => start + off;
  let orientation = 1;
  let takenAt: string | null = null;
  let exifIfd = 0;
  const readIfd = (ifdOff: number, visit: (tag: number, type: number, count: number, valueOff: number) => void) => {
    const p = at(ifdOff);
    if (p + 2 > end) return;
    const n = u16(b, p, le);
    for (let i = 0; i < n; i++) {
      const e = p + 2 + i * 12;
      if (e + 12 > end) return;
      visit(u16(b, e, le), u16(b, e + 2, le), u32(b, e + 4, le), e + 8);
    }
  };
  readIfd(u32(b, at(4), le), (tag, _type, _count, v) => {
    if (tag === 0x0112) orientation = u16(b, v, le);
    if (tag === 0x8769) exifIfd = u32(b, v, le);
  });
  if (exifIfd) {
    readIfd(exifIfd, (tag, type, count, v) => {
      if (tag === 0x9003 && type === 2 && count >= 19) {
        const m = ascii(b, at(u32(b, v, le)), 19).match(/^(\d{4}):(\d{2}):(\d{2}) (\d{2}):(\d{2}):(\d{2})$/);
        if (m) {
          const d = new Date(+m[1]!, +m[2]! - 1, +m[3]!, +m[4]!, +m[5]!, +m[6]!); // camera local time
          if (!isNaN(d.getTime())) takenAt = d.toISOString();
        }
      }
    });
  }
  return { orientation, takenAt };
}
