// CRC32 giong zlib.crc32 cua Python - dung lam ten file phu de cho tung bai nghe
let table: number[] | null = null;
export function crc32(str: string): string {
  if (!table) {
    table = [];
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      table.push(c >>> 0);
    }
  }
  const bytes = new TextEncoder().encode(str);
  let crc = 0xffffffff;
  for (const b of bytes) crc = table[(crc ^ b) & 0xff] ^ (crc >>> 8);
  return ((crc ^ 0xffffffff) >>> 0).toString(16).padStart(8, "0");
}
/** Khoa phu de: crc32("<src>|<start>") */
export const transcriptKey = (src: string, start?: number | null) => crc32(`${src}|${Math.round((start || 0) * 100) / 100}`);
