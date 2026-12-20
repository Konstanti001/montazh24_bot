/**
 * ID3v2 in MP3 files (Mi 2026-12-20, «данные записей чтеца»): what a file says about itself (title, reader, album,
 * cover picture) and a new tag with our data. Plain bytes, no libraries, so the Worker can read the head of a file in
 * R2 and write a new head in front of the sound without touching the sound itself.
 */

export interface Id3Picture { mime: string; data: Uint8Array }
export interface Id3Tags { title?: string; artist?: string; album?: string; picture?: Id3Picture }
export interface Id3Write { title?: string; artist?: string; album?: string; albumArtist?: string; track?: number; genre?: string; picture?: Id3Picture }

const syncsafe = (b: Uint8Array, i: number) => ((b[i]! & 0x7f) << 21) | ((b[i + 1]! & 0x7f) << 14) | ((b[i + 2]! & 0x7f) << 7) | (b[i + 3]! & 0x7f);
const be32 = (b: Uint8Array, i: number) => ((b[i]! << 24) >>> 0) + (b[i + 1]! << 16) + (b[i + 2]! << 8) + b[i + 3]!;

/** Bytes the ID3v2 tag at the start takes (header, frames, padding, footer), 0 when the file has none. Needs 10 bytes. */
export function id3Size(head: Uint8Array): number {
  if (head.length < 10 || head[0] !== 0x49 || head[1] !== 0x44 || head[2] !== 0x33) return 0; // "ID3"
  if (head[3]! < 2 || head[3]! > 4 || [6, 7, 8, 9].some((i) => head[i]! >= 0x80)) return 0;
  return 10 + syncsafe(head, 6) + (head[3] === 4 && head[5]! & 0x10 ? 10 : 0);
}

/** The sound without the tags in front (several tags one after another, too). */
export function stripId3(buf: Uint8Array): Uint8Array {
  let at = 0;
  for (let n = 0; n < 4; n++) {
    const s = id3Size(buf.subarray(at, at + 10));
    if (!s) break;
    at += s;
  }
  return buf.subarray(Math.min(at, buf.length));
}

/** Undo «unsynchronisation»: a 0x00 put after each 0xFF. */
function unsync(b: Uint8Array): Uint8Array {
  const out: number[] = [];
  for (let i = 0; i < b.length; i++) {
    out.push(b[i]!);
    if (b[i] === 0xff && b[i + 1] === 0x00) i++;
  }
  return Uint8Array.from(out);
}

/**
 * Old Russian files keep Windows-1251 in frames marked Latin-1 («Ðåöèòàòîð» on a phone). Letters of 0xC0..0xFF with no
 * other high bytes than Ё/ё/№ read as Cyrillic.
 */
function latin1(b: Uint8Array): string {
  const high = [...b].filter((x) => x >= 0x80);
  const cyr = high.length > 0 && high.filter((x) => x >= 0xc0).length >= high.length * 0.7 && high.every((x) => x >= 0xc0 || x === 0xa8 || x === 0xb8 || x === 0xb9);
  return [...b].map((x) => (!cyr || x < 0x80 ? String.fromCharCode(x)
    : x >= 0xc0 ? String.fromCharCode(0x410 + x - 0xc0) : x === 0xa8 ? "Ё" : x === 0xb8 ? "ё" : "№")).join("");
}

function utf16(b: Uint8Array, le: boolean): string {
  let s = "";
  for (let i = 0; i + 1 < b.length; i += 2) s += String.fromCharCode(le ? b[i]! | (b[i + 1]! << 8) : (b[i]! << 8) | b[i + 1]!);
  return s;
}

/** Text in one of the four ID3 encodings. */
function decode(enc: number, b: Uint8Array): string {
  if (enc === 1) {
    if (b[0] === 0xff && b[1] === 0xfe) return utf16(b.subarray(2), true);
    if (b[0] === 0xfe && b[1] === 0xff) return utf16(b.subarray(2), false);
    return utf16(b, true);
  }
  if (enc === 2) return utf16(b, false);
  if (enc === 3) return new TextDecoder().decode(b);
  return latin1(b);
}

/** Where the text that starts at `from` ends (the zero byte or two), in a frame of this encoding. */
function textEnd(b: Uint8Array, from: number, enc: number): number {
  if (enc === 1 || enc === 2) {
    for (let i = from; i + 1 < b.length; i += 2) if (b[i] === 0 && b[i + 1] === 0) return i;
    return b.length;
  }
  const i = b.indexOf(0, from);
  return i < 0 ? b.length : i;
}

const clean = (s: string) => s.replace(/\ufeff/g, "").split("\u0000")[0]!.replace(/[\u0000-\u001f]/g, " ").replace(/\s+/g, " ").trim();

function textFrame(d: Uint8Array): string {
  return d.length ? clean(decode(d[0]!, d.subarray(1))) : "";
}

function pictureFrame(d: Uint8Array, v2: boolean): Id3Picture & { type: number } | null {
  if (d.length < 5) return null;
  const enc = d[0]!;
  let i = 1, mime: string;
  if (v2) { // PIC: a three-letter format
    const f = String.fromCharCode(d[1]!, d[2]!, d[3]!).toUpperCase();
    mime = f === "PNG" ? "image/png" : "image/jpeg";
    i = 4;
  } else {
    const e = d.indexOf(0, 1);
    if (e < 0) return null;
    mime = latin1(d.subarray(1, e)).toLowerCase() || "image/jpeg";
    if (!mime.includes("/")) mime = `image/${mime === "jpg" ? "jpeg" : mime}`;
    i = e + 1;
  }
  const type = d[i]!;
  const end = textEnd(d, i + 1, enc);
  const data = d.subarray(end + (enc === 1 || enc === 2 ? 2 : 1));
  if (data.length < 64) return null;
  // The bytes tell better than the label: some files say JPEG about a PNG.
  const real = data[0] === 0x89 && data[1] === 0x50 ? "image/png" : data[0] === 0xff && data[1] === 0xd8 ? "image/jpeg" : mime;
  return { mime: real, data, type };
}

/** Title, reader, album and the cover (the front one when there are several) from the tag at the start of `buf`. */
export function readId3(buf: Uint8Array): Id3Tags {
  const size = id3Size(buf);
  if (!size) return {};
  const ver = buf[3]!, flags = buf[5]!;
  let body = buf.subarray(10, Math.min(buf.length, 10 + syncsafe(buf, 6)));
  if (ver < 4 && flags & 0x80) body = unsync(body);
  let at = 0;
  if (flags & 0x40 && ver >= 3) at = ver === 4 ? syncsafe(body, 0) : 4 + be32(body, 0);
  const idLen = ver === 2 ? 3 : 4, headLen = ver === 2 ? 6 : 10;
  const out: Id3Tags = {};
  let pic: (Id3Picture & { type: number }) | null = null;
  while (at + headLen <= body.length) {
    const id = String.fromCharCode(...body.subarray(at, at + idLen));
    if (!/^[A-Z0-9]+$/.test(id)) break; // padding
    const len = ver === 2 ? (body[at + 3]! << 16) | (body[at + 4]! << 8) | body[at + 5]! : ver === 4 ? syncsafe(body, at + 4) : be32(body, at + 4);
    let d = body.subarray(at + headLen, Math.min(body.length, at + headLen + len));
    at += headLen + len;
    if (ver === 3) {
      const f = body[at - len - 1]!; // second flags byte
      if (f & 0xc0) continue; // compressed or encrypted
      if (f & 0x20) d = d.subarray(1);
    } else if (ver === 4) {
      const f = body[at - len - 1]!;
      if (f & 0x0c) continue;
      if (f & 0x40) d = d.subarray(1);
      if (f & 0x01) d = d.subarray(4);
      if (f & 0x02) d = unsync(d);
    }
    if (id === "TIT2" || id === "TT2") out.title ||= textFrame(d) || undefined;
    else if (id === "TPE1" || id === "TP1") out.artist ||= textFrame(d) || undefined;
    else if ((id === "TPE2" || id === "TP2") && !out.artist) { const a = textFrame(d); if (a) out.artist = a; }
    else if (id === "TALB" || id === "TAL") out.album ||= textFrame(d) || undefined;
    else if (id === "APIC" || id === "PIC") {
      const p = pictureFrame(d, id === "PIC");
      if (p && (!pic || (p.type === 3 && pic.type !== 3))) pic = p;
    }
  }
  if (pic) out.picture = { mime: pic.mime, data: pic.data };
  return out;
}

const enc16 = (s: string): number[] => {
  const out = [0xff, 0xfe];
  for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); out.push(c & 0xff, c >> 8); }
  return out;
};

function frame(id: string, data: ArrayLike<number>): Uint8Array {
  const f = new Uint8Array(10 + data.length);
  for (let i = 0; i < 4; i++) f[i] = id.charCodeAt(i);
  const n = data.length;
  f[4] = (n >>> 24) & 0xff; f[5] = (n >>> 16) & 0xff; f[6] = (n >>> 8) & 0xff; f[7] = n & 0xff;
  f.set(data, 10);
  return f;
}

const text = (id: string, s: string) => frame(id, [1, ...enc16(s.slice(0, 250)), 0, 0]);

/** A new ID3v2.3 tag (the version every phone and Telegram reads): text in UTF-16, the cover as the front picture. */
export function buildId3(t: Id3Write): Uint8Array {
  const parts: Uint8Array[] = [];
  if (t.title) parts.push(text("TIT2", t.title));
  if (t.artist) parts.push(text("TPE1", t.artist));
  if (t.album) parts.push(text("TALB", t.album));
  if (t.albumArtist) parts.push(text("TPE2", t.albumArtist));
  if (t.track && t.track > 0) parts.push(text("TRCK", String(t.track)));
  if (t.genre) parts.push(text("TCON", t.genre));
  if (t.picture?.data.length) {
    const mime = [...t.picture.mime].map((c) => c.charCodeAt(0) & 0x7f);
    const head = [0, ...mime, 0, 3, 0]; // Latin-1, MIME, front cover, no description
    const d = new Uint8Array(head.length + t.picture.data.length);
    d.set(head); d.set(t.picture.data, head.length);
    parts.push(frame("APIC", d));
  }
  const size = parts.reduce((a, p) => a + p.length, 0);
  const out = new Uint8Array(10 + size);
  out.set([0x49, 0x44, 0x33, 3, 0, 0, (size >> 21) & 0x7f, (size >> 14) & 0x7f, (size >> 7) & 0x7f, size & 0x7f]);
  let at = 10;
  for (const p of parts) { out.set(p, at); at += p.length; }
  return out;
}
