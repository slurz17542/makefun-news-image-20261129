// news-image-20261129 — "Sum up 29 November's world news in one image"
// A newspaper front page for Sunday 29 November 2026, drawn entirely in code.
// Lead: Spain votes in a snap election (Reuters, 29 Nov 2026). Also: the
// Philippine Coast Guard challenges a Chinese research vessel off Ilocos
// Norte; Netanyahu meets Eisenkot in Tel Aviv. Node 22, standard library
// only, no network. Writes entry.png to MAKEFUN_OUTPUT_DIR when set,
// otherwise to the current directory (the grader runs read-only with
// MAKEFUN_OUTPUT_DIR=/output).
//
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts

import { deflateSync } from 'node:zlib';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const W = 1024;
const H = 1024;

// ---- palette: warm newsprint ----
const PAPER: RGB = [248, 244, 233];
const INK: RGB = [20, 20, 20];
const RED: RGB = [176, 32, 32];
const BLUE: RGB = [31, 78, 121];
const SKY: RGB = [214, 231, 240];
const SEA: RGB = [42, 102, 143];
const YELLOW: RGB = [232, 178, 44];
const GREY: RGB = [110, 110, 104];

type RGB = [number, number, number];

// ---- PNG encoding (filter 0 scanlines, zlib deflate) ----
const CRC_TABLE: number[] = (() => {
  const table: number[] = [];
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table.push(c >>> 0);
  }
  return table;
})();

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type: string, data: Buffer): Buffer {
  const out = Buffer.alloc(12 + data.length);
  out.writeUInt32BE(data.length, 0);
  out.write(type, 4, 'ascii');
  data.copy(out, 8);
  out.writeUInt32BE(crc32(Buffer.concat([Buffer.from(type, 'ascii'), data])), 8 + data.length);
  return out;
}

function encodePNG(pixels: Uint8Array, width: number, height: number): Buffer {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // colour type: truecolour RGB
  ihdr[10] = 0; // compression
  ihdr[11] = 0; // filter
  ihdr[12] = 0; // interlace
  const raw = Buffer.alloc(height * (1 + width * 3));
  for (let y = 0; y < height; y++) {
    raw[y * (1 + width * 3)] = 0; // filter type 0
    raw.set(pixels.subarray(y * width * 3, (y + 1) * width * 3), y * (1 + width * 3) + 1);
  }
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  return Buffer.concat([
    sig,
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

// ---- canvas ----
class Canvas {
  readonly w: number;
  readonly h: number;
  private px: Uint8Array;
  constructor(w: number, h: number, bg: RGB) {
    this.w = w;
    this.h = h;
    this.px = new Uint8Array(w * h * 3);
    this.fill(bg);
  }
  fill(c: RGB): void {
    for (let i = 0; i < this.px.length; i += 3) {
      this.px[i] = c[0]; this.px[i + 1] = c[1]; this.px[i + 2] = c[2];
    }
  }
  set(x: number, y: number, c: RGB): void {
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return;
    const i = (y * this.w + x) * 3;
    this.px[i] = c[0]; this.px[i + 1] = c[1]; this.px[i + 2] = c[2];
  }
  rect(x: number, y: number, w: number, h: number, c: RGB): void {
    for (let yy = y; yy < y + h; yy++)
      for (let xx = x; xx < x + w; xx++) this.set(xx, yy, c);
  }
  hline(x0: number, x1: number, y: number, c: RGB): void {
    for (let x = x0; x <= x1; x++) this.set(x, y, c);
  }
  vline(x: number, y0: number, y1: number, c: RGB): void {
    for (let y = y0; y <= y1; y++) this.set(x, y, c);
  }
  line(x0: number, y0: number, x1: number, y1: number, c: RGB): void {
    const dx = Math.abs(x1 - x0);
    const dy = -Math.abs(y1 - y0);
    const sx = x0 < x1 ? 1 : -1;
    const sy = y0 < y1 ? 1 : -1;
    let err = dx + dy;
    let x = x0;
    let y = y0;
    for (;;) {
      this.set(x, y, c);
      if (x === x1 && y === y1) break;
      const e2 = 2 * err;
      if (e2 >= dy) { err += dy; x += sx; }
      if (e2 <= dx) { err += dx; y += sy; }
    }
  }
  circle(cx: number, cy: number, r: number, c: RGB): void {
    for (let y = -r; y <= r; y++)
      for (let x = -r; x <= r; x++)
        if (x * x + y * y <= r * r) this.set(cx + x, cy + y, c);
  }
  ring(cx: number, cy: number, r: number, t: number, c: RGB): void {
    for (let y = -r - t; y <= r + t; y++)
      for (let x = -r - t; x <= r + t; x++) {
        const d = Math.sqrt(x * x + y * y);
        if (d >= r - t && d <= r + t) this.set(cx + x, cy + y, c);
      }
  }
  triangle(x0: number, y0: number, x1: number, y1: number, x2: number, y2: number, c: RGB): void {
    const minX = Math.min(x0, x1, x2);
    const maxX = Math.max(x0, x1, x2);
    const minY = Math.min(y0, y1, y2);
    const maxY = Math.max(y0, y1, y2);
    const area = (x1 - x0) * (y2 - y0) - (x2 - x0) * (y1 - y0);
    if (area === 0) return;
    for (let y = minY; y <= maxY; y++) {
      for (let x = minX; x <= maxX; x++) {
        const w0 = ((x1 - x) * (y2 - y) - (x2 - x) * (y1 - y)) / area;
        const w1 = ((x2 - x) * (y0 - y) - (x0 - x) * (y2 - y)) / area;
        const w2 = 1 - w0 - w1;
        if (w0 >= 0 && w1 >= 0 && w2 >= 0) this.set(x, y, c);
      }
    }
  }
  png(): Buffer {
    return encodePNG(this.px, this.w, this.h);
  }
}

// ---- 5x7 bitmap font (glyphs written for this entry) ----
const FONT: Record<string, string[]> = {
  'A': ['.###.', '#...#', '#...#', '#####', '#...#', '#...#', '#...#'],
  'B': ['####.', '#...#', '#...#', '####.', '#...#', '#...#', '####.'],
  'C': ['.####', '#....', '#....', '#....', '#....', '#....', '.####'],
  'D': ['####.', '#...#', '#...#', '#...#', '#...#', '#...#', '####.'],
  'E': ['#####', '#....', '#....', '####.', '#....', '#....', '#####'],
  'F': ['#####', '#....', '#....', '####.', '#....', '#....', '#....'],
  'G': ['.####', '#....', '#....', '#.###', '#...#', '#...#', '.###.'],
  'H': ['#...#', '#...#', '#...#', '#####', '#...#', '#...#', '#...#'],
  'I': ['#####', '..#..', '..#..', '..#..', '..#..', '..#..', '#####'],
  'J': ['..###', '...#.', '...#.', '...#.', '...#.', '#..#.', '.##..'],
  'K': ['#...#', '#..#.', '#.#..', '##...', '#.#..', '#..#.', '#...#'],
  'L': ['#....', '#....', '#....', '#....', '#....', '#....', '#####'],
  'M': ['#...#', '##.##', '#.#.#', '#.#.#', '#...#', '#...#', '#...#'],
  'N': ['#...#', '##..#', '##..#', '#.#.#', '#..##', '#..##', '#...#'],
  'O': ['.###.', '#...#', '#...#', '#...#', '#...#', '#...#', '.###.'],
  'P': ['####.', '#...#', '#...#', '####.', '#....', '#....', '#....'],
  'Q': ['.###.', '#...#', '#...#', '#...#', '#.#.#', '#..#.', '.##.#'],
  'R': ['####.', '#...#', '#...#', '####.', '#.#..', '#..#.', '#...#'],
  'S': ['.####', '#....', '#....', '.###.', '....#', '....#', '####.'],
  'T': ['#####', '..#..', '..#..', '..#..', '..#..', '..#..', '..#..'],
  'U': ['#...#', '#...#', '#...#', '#...#', '#...#', '#...#', '.###.'],
  'V': ['#...#', '#...#', '#...#', '#...#', '#...#', '.#.#.', '..#..'],
  'W': ['#...#', '#...#', '#...#', '#.#.#', '#.#.#', '##.##', '#...#'],
  'X': ['#...#', '#...#', '.#.#.', '..#..', '.#.#.', '#...#', '#...#'],
  'Y': ['#...#', '#...#', '.#.#.', '..#..', '..#..', '..#..', '..#..'],
  'Z': ['#####', '....#', '...#.', '..#..', '.#...', '#....', '#####'],
  '0': ['.###.', '#..##', '#.#.#', '##..#', '#...#', '#...#', '.###.'],
  '1': ['..#..', '.##..', '..#..', '..#..', '..#..', '..#..', '.###.'],
  '2': ['.###.', '#...#', '....#', '...#.', '..#..', '.#...', '#####'],
  '3': ['####.', '....#', '....#', '.###.', '....#', '....#', '####.'],
  '4': ['...#.', '..##.', '.#.#.', '#..#.', '#####', '...#.', '...#.'],
  '5': ['#####', '#....', '####.', '....#', '....#', '#...#', '.###.'],
  '6': ['.###.', '#....', '#....', '####.', '#...#', '#...#', '.###.'],
  '7': ['#####', '....#', '...#.', '..#..', '..#..', '..#..', '..#..'],
  '8': ['.###.', '#...#', '#...#', '.###.', '#...#', '#...#', '.###.'],
  '9': ['.###.', '#...#', '#...#', '.####', '....#', '....#', '.###.'],
  ' ': ['.....', '.....', '.....', '.....', '.....', '.....', '.....'],
  '.': ['.....', '.....', '.....', '.....', '.....', '.##..', '.##..'],
  ',': ['.....', '.....', '.....', '.....', '.##..', '.##..', '.#...'],
  ':': ['.....', '.##..', '.##..', '.....', '.##..', '.##..', '.....'],
  ';': ['.....', '.##..', '.##..', '.....', '.##..', '.##..', '.#...'],
  '!': ['..#..', '..#..', '..#..', '..#..', '..#..', '.....', '..#..'],
  '?': ['.###.', '#...#', '....#', '...#.', '..#..', '.....', '..#..'],
  "'": ['..#..', '..#..', '.#...', '.....', '.....', '.....', '.....'],
  '"': ['.#.#.', '.#.#.', '.....', '.....', '.....', '.....', '.....'],
  '-': ['.....', '.....', '.....', '#####', '.....', '.....', '.....'],
  '(': ['...##', '..#..', '.#...', '.#...', '.#...', '..#..', '...##'],
  ')': ['##...', '..#..', '...#.', '...#.', '...#.', '..#..', '##...'],
  '/': ['....#', '....#', '...#.', '..#..', '.#...', '#....', '#....'],
  '&': ['.###.', '#...#', '#...#', '.#.#.', '#.#..', '#.#..', '.##.#'],
  '%': ['##..#', '##.#.', '...#.', '..#..', '.#...', '#.##.', '#..##'],
  '+': ['.....', '..#..', '..#..', '#####', '..#..', '..#..', '.....'],
  '=': ['.....', '.....', '#####', '.....', '#####', '.....', '.....'],
};

const GLYPH_W = 5;
const GLYPH_H = 7;

function textWidth(text: string, scale: number): number {
  let w = 0;
  for (const ch of text.toUpperCase()) {
    if (FONT[ch]) w += (GLYPH_W + 1) * scale;
  }
  return w > 0 ? w - scale : 0;
}

function drawText(cv: Canvas, text: string, x: number, y: number, scale: number, color: RGB): void {
  let cx = x;
  for (const ch of text.toUpperCase()) {
    const g = FONT[ch];
    if (!g) { cx += (GLYPH_W + 1) * scale; continue; }
    for (let row = 0; row < GLYPH_H; row++) {
      for (let col = 0; col < GLYPH_W; col++) {
        if (g[row][col] === '#') {
          cv.rect(cx + col * scale, y + row * scale, scale, scale, color);
        }
      }
    }
    cx += (GLYPH_W + 1) * scale;
  }
}

function drawTextCentered(cv: Canvas, text: string, cx: number, y: number, scale: number, color: RGB): void {
  drawText(cv, text, cx - Math.floor(textWidth(text, scale) / 2), y, scale, color);
}

// Split text into lines that fit maxWidth pixels at the given scale.
function wrapText(text: string, maxWidth: number, scale: number): string[] {
  const words = text.split(' ');
  const lines: string[] = [];
  let cur = '';
  for (const word of words) {
    const test = cur === '' ? word : cur + ' ' + word;
    if (textWidth(test, scale) <= maxWidth) {
      cur = test;
    } else {
      if (cur !== '') lines.push(cur);
      cur = word;
    }
  }
  if (cur !== '') lines.push(cur);
  return lines;
}

function drawParagraph(cv: Canvas, text: string, x: number, y: number, maxWidth: number, scale: number, color: RGB, lineGap: number): number {
  const lines = wrapText(text, maxWidth, scale);
  let yy = y;
  for (const line of lines) {
    drawText(cv, line, x, yy, scale, color);
    yy += GLYPH_H * scale + lineGap;
  }
  return yy;
}

// ---- front page ----
const MARGIN = 36;
const CW = W - MARGIN * 2; // 952

function drawRule(cv: Canvas, x0: number, x1: number, y: number, color: RGB, thick = 1): void {
  for (let i = 0; i < thick; i++) cv.hline(x0, x1, y + i, color);
}

function drawBallotBox(cv: Canvas, x: number, y: number, w: number, h: number): void {
  // panel
  cv.rect(x, y, w, h, SKY);
  cv.rect(x, y, w, 2, INK);
  cv.rect(x, y + h - 2, w, 2, INK);
  cv.rect(x, y, 2, h, INK);
  cv.rect(x + w - 2, y, 2, h, INK);
  // Spanish flag on a pole, left
  cv.rect(x + 18, y + 14, 4, 92, INK);
  cv.rect(x + 22, y + 14, 62, 9, RED);
  cv.rect(x + 22, y + 23, 62, 11, YELLOW);
  cv.rect(x + 22, y + 34, 62, 9, RED);
  // ballot paper sliding into the box, with a red tick
  cv.rect(x + 150, y + 18, 56, 48, PAPER);
  cv.rect(x + 150, y + 18, 56, 2, INK);
  cv.rect(x + 150, y + 18, 2, 48, INK);
  cv.rect(x + 204, y + 18, 2, 48, INK);
  cv.line(x + 160, y + 44, x + 172, y + 56, RED);
  cv.line(x + 161, y + 44, x + 173, y + 56, RED);
  cv.line(x + 172, y + 56, x + 196, y + 26, RED);
  cv.line(x + 173, y + 56, x + 197, y + 26, RED);
  // ballot box
  const bx = x + 120;
  const by = y + 66;
  cv.rect(bx, by, 140, 66, INK);
  cv.rect(bx + 8, by + 8, 124, 50, [46, 46, 46]);
  cv.rect(bx + 48, by - 4, 44, 8, PAPER); // slot
  drawText(cv, 'VOTE', bx + 46, by + 26, 2, PAPER);
  // ground line
  cv.hline(x + 10, x + w - 10, y + h - 14, INK);
}

function drawSeaScene(cv: Canvas, x: number, y: number, w: number, h: number): void {
  cv.rect(x, y, w, 70, SKY);
  cv.rect(x, y + 70, w, h - 70, SEA);
  // sun
  cv.circle(x + w - 48, y + 30, 16, YELLOW);
  // coast-guard plane
  const px = x + 60;
  const py = y + 34;
  cv.line(px, py, px + 70, py, INK);
  cv.line(px + 18, py, px + 30, py - 12, INK);
  cv.line(px + 18, py, px + 30, py + 12, INK);
  cv.line(px + 52, py, px + 62, py - 8, INK);
  // research ship, green hull, white superstructure, orange crane
  const hullY = y + 96;
  cv.rect(x + 90, hullY, 240, 26, [34, 110, 74]);
  cv.triangle(x + 330, hullY, x + 330, hullY + 26, x + 372, hullY + 26, [34, 110, 74]);
  cv.rect(x + 150, hullY - 26, 100, 26, PAPER);
  cv.rect(x + 150, hullY - 26, 100, 2, INK);
  cv.rect(x + 150, hullY - 2, 100, 2, INK);
  cv.rect(x + 162, hullY - 18, 12, 10, BLUE);
  cv.rect(x + 186, hullY - 18, 12, 10, BLUE);
  cv.rect(x + 210, hullY - 18, 12, 10, BLUE);
  cv.rect(x + 296, hullY - 44, 8, 44, [224, 122, 32]); // crane mast
  cv.line(x + 300, hullY - 44, x + 340, hullY - 22, [224, 122, 32]);
  cv.line(x + 301, hullY - 44, x + 341, hullY - 22, [224, 122, 32]);
  // waves
  for (const wy of [hullY + 40, hullY + 56, hullY + 70]) {
    for (let wx = x + 8; wx < x + w - 40; wx += 26) {
      cv.line(wx, wy, wx + 14, wy - 5, PAPER);
      cv.line(wx + 14, wy - 5, wx + 26, wy, PAPER);
    }
  }
}

function drawParliament(cv: Canvas, x: number, y: number, w: number, h: number): void {
  // government building: steps, columns, entablature, dome, flag
  const cx = x + Math.floor(w / 2);
  cv.rect(x + 30, y + h - 34, w - 60, 8, GREY);
  cv.rect(x + 18, y + h - 26, w - 36, 8, GREY);
  cv.rect(x + 6, y + h - 18, w - 12, 8, GREY);
  // columns
  for (let i = 0; i < 6; i++) {
    const colX = x + 52 + i * 62;
    cv.rect(colX, y + 62, 20, h - 96, INK);
  }
  // entablature
  cv.rect(x + 30, y + 48, w - 60, 14, INK);
  // pediment (triangular roof) + flag
  cv.triangle(x + 30, y + 48, cx, y + 14, x + w - 30, y + 48, BLUE);
  cv.rect(cx - 2, y + 2, 4, 12, INK); // flag pole
  cv.rect(cx + 2, y + 2, 28, 5, BLUE);
  cv.rect(cx + 2, y + 7, 28, 5, PAPER);
  cv.rect(cx + 2, y + 12, 28, 5, BLUE);
  // door
  cv.rect(cx - 16, y + h - 62, 32, 28, PAPER);
  cv.rect(cx - 16, y + h - 62, 32, 2, INK);
  cv.rect(cx - 16, y + h - 62, 2, 28, INK);
  cv.rect(cx + 14, y + h - 62, 2, 28, INK);
}

function drawFrontPage(): Canvas {
  const cv = new Canvas(W, H, PAPER);

  // ---- masthead ----
  drawTextCentered(cv, 'THE WORLD TODAY', W / 2, 40, 7, INK);
  drawTextCentered(cv, 'SUNDAY, 29 NOVEMBER 2026', W / 2, 108, 3, RED);
  drawRule(cv, MARGIN, MARGIN + CW, 142, INK, 3);
  drawRule(cv, MARGIN, MARGIN + CW, 148, INK, 1);

  // ---- lead: Spain ----
  drawText(cv, 'SPAIN - ELECTION DAY', MARGIN, 166, 2, RED);
  drawText(cv, 'SPAIN VOTES, FAR RIGHT', MARGIN, 192, 5, INK);
  drawText(cv, 'IN SIGHT OF POWER', MARGIN, 234, 5, INK);
  drawBallotBox(cv, 700, 186, 288, 150);
  const bodyY = drawParagraph(
    cv,
    'Spaniards voted on Sunday in a snap election that could put the far right in national government for the first time since democracy returned. The centre-right People\'s Party is tipped to win but likely needs Vox to reach 176 seats in the 350-seat parliament. The vote was called amid a housing crisis.',
    MARGIN,
    352,
    CW,
    2,
    INK,
    6,
  );

  // ---- divider ----
  drawRule(cv, MARGIN, MARGIN + CW, bodyY + 12, INK, 2);

  // ---- bottom: two columns ----
  const colY = bodyY + 30;
  const colW = 464;
  const rightX = MARGIN + colW + 24;
  cv.vline(MARGIN + colW + 12, colY, 896, GREY);

  // left: Philippines
  drawText(cv, 'PHILIPPINES', MARGIN, colY, 2, RED);
  drawText(cv, 'COAST GUARD', MARGIN, colY + 26, 3, INK);
  drawText(cv, 'CHALLENGES', MARGIN, colY + 52, 3, INK);
  drawText(cv, 'CHINESE SHIP', MARGIN, colY + 78, 3, INK);
  drawSeaScene(cv, MARGIN, colY + 112, colW, 158);
  drawParagraph(
    cv,
    'The Coast Guard challenged a Chinese research vessel, Tan Suo Er Hao, it says was surveying illegally inside its exclusive economic zone off Ilocos Norte. The ship did not answer radio calls.',
    MARGIN,
    colY + 286,
    colW,
    2,
    INK,
    6,
  );

  // right: Israel
  drawText(cv, 'ISRAEL', rightX, colY, 2, RED);
  drawText(cv, 'NETANYAHU MEETS', rightX, colY + 26, 3, INK);
  drawText(cv, 'EISENKOT', rightX, colY + 52, 3, INK);
  drawParliament(cv, rightX, colY + 112, colW, 158);
  drawParagraph(
    cv,
    'The prime minister held two hours of talks with rival Gadi Eisenkot on forming a government after an inconclusive election. Eisenkot played down a unity deal and has until Dec 6 to try.',
    rightX,
    colY + 286,
    colW,
    2,
    INK,
    6,
  );

  // ---- footer ----
  drawRule(cv, MARGIN, MARGIN + CW, 922, INK, 2);
  drawTextCentered(cv, 'SOURCES: REUTERS - SUNDAY 29 NOVEMBER 2026', W / 2, 938, 2, INK);
  return cv;
}

function main(): void {
  const cv = drawFrontPage();
  const png = cv.png();
  const outDir = process.env.MAKEFUN_OUTPUT_DIR ?? process.cwd();
  mkdirSync(outDir, { recursive: true });
  const outPath = join(outDir, 'entry.png');
  writeFileSync(outPath, png);
  console.log(`wrote ${outPath} (${png.length} bytes, ${W}x${H})`);
  if (png.length > 1048576) console.error('picture cap: entry.png is over 1 MiB');
}

main();
