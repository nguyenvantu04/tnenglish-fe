/**
 * Đo contrast thật từ ảnh render: giải mã PNG (8-bit, không interlace) rồi lấy màu nền
 * tại toạ độ chỉ định, ghép với màu chữ lấy từ getComputedStyle để tính tỉ lệ tương phản.
 *
 * Dùng: node tools/contrast-probe.js <spec.json>
 * spec.json: { png, dpr, checks: [{ label, bg: [x,y], text: "#rrggbb" | "srgb r g b" , min }] }
 */
const fs = require('fs');
const zlib = require('zlib');

function decodePng(file) {
  const buf = fs.readFileSync(file);
  if (buf.slice(0, 8).toString('hex') !== '89504e470d0a1a0a') throw new Error('not a png');
  let pos = 8;
  let width = 0,
    height = 0,
    bitDepth = 0,
    colorType = 0;
  const idat = [];
  while (pos < buf.length) {
    const len = buf.readUInt32BE(pos);
    const type = buf.slice(pos + 4, pos + 8).toString('ascii');
    const data = buf.slice(pos + 8, pos + 8 + len);
    if (type === 'IHDR') {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      bitDepth = data[8];
      colorType = data[9];
      if (data[12] !== 0) throw new Error('interlaced png not supported');
    } else if (type === 'IDAT') idat.push(data);
    else if (type === 'IEND') break;
    pos += 12 + len;
  }
  if (bitDepth !== 8) throw new Error('only 8-bit png supported, got ' + bitDepth);
  const channels = colorType === 6 ? 4 : colorType === 2 ? 3 : 0;
  if (!channels) throw new Error('unsupported color type ' + colorType);
  const raw = zlib.inflateSync(Buffer.concat(idat));
  const stride = width * channels;
  const out = Buffer.alloc(height * stride);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)];
    const line = raw.slice(y * (stride + 1) + 1, y * (stride + 1) + 1 + stride);
    const prev = y === 0 ? Buffer.alloc(stride) : out.slice((y - 1) * stride, y * stride);
    const cur = out.slice(y * stride, (y + 1) * stride);
    for (let i = 0; i < stride; i++) {
      const a = i >= channels ? cur[i - channels] : 0;
      const b = prev[i];
      const c = i >= channels ? prev[i - channels] : 0;
      let v = line[i];
      if (filter === 1) v += a;
      else if (filter === 2) v += b;
      else if (filter === 3) v += (a + b) >> 1;
      else if (filter === 4) {
        const p = a + b - c;
        const pa = Math.abs(p - a),
          pb = Math.abs(p - b),
          pc = Math.abs(p - c);
        let predictor = c;
        if (pa <= pb && pa <= pc) predictor = a;
        else if (pb <= pc) predictor = b;
        v += predictor;
      }
      cur[i] = v & 0xff;
    }
  }
  return { width, height, channels, data: out };
}

const srgbToLinear = (c) => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
function luminance([r, g, b]) {
  return (
    0.2126 * srgbToLinear(r / 255) + 0.7152 * srgbToLinear(g / 255) + 0.0722 * srgbToLinear(b / 255)
  );
}
function contrast(fg, bg) {
  const l1 = luminance(fg),
    l2 = luminance(bg);
  const [hi, lo] = l1 >= l2 ? [l1, l2] : [l2, l1];
  return (hi + 0.05) / (lo + 0.05);
}
/** Chấp nhận "#rrggbb", "rgb(a,b,c)", "color(srgb r g b)" hoặc "color(srgb r g b / a)" với thành phần 0..1. */
function parseColor(value) {
  const v = String(value).trim();
  let m = v.match(/^#([0-9a-f]{6})$/i);
  if (m) return [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16));
  m = v.match(/^rgba?\(([^)]+)\)$/i);
  if (m) {
    const parts = m[1]
      .split(/[,/\s]+/)
      .filter(Boolean)
      .map(Number);
    return [parts[0], parts[1], parts[2]];
  }
  m = v.match(/^color\(srgb\s+([\d.]+)\s+([\d.]+)\s+([\d.]+)/i);
  if (m) return [+m[1] * 255, +m[2] * 255, +m[3] * 255].map((n) => Math.round(n));
  throw new Error('cannot parse color: ' + value);
}
function parseAlpha(value) {
  const v = String(value).trim();
  let m = v.match(/rgba\([^)]*?([\d.]+)\)$/i);
  if (m && v.includes(',')) return Number(m[1]);
  m = v.match(/\/\s*([\d.]+)\s*\)$/);
  if (m) return Number(m[1]);
  return 1;
}

const specPath = process.argv[2];
if (!specPath) {
  process.stderr.write('usage: node tools/contrast-probe.js <spec.json>\n');
  process.exit(1);
}
let spec;
try {
  spec = JSON.parse(fs.readFileSync(specPath, 'utf8'));
} catch (error) {
  process.stderr.write(`cannot read spec ${specPath}: ${error.message}\n`);
  process.exit(1);
}
const img = decodePng(spec.png);
const dpr = spec.dpr || 1;
const px = (x, y) => {
  const cx = Math.min(img.width - 1, Math.max(0, Math.round(x * dpr)));
  const cy = Math.min(img.height - 1, Math.max(0, Math.round(y * dpr)));
  const i = (cy * img.width + cx) * img.channels;
  return [img.data[i], img.data[i + 1], img.data[i + 2]];
};
const hex = ([r, g, b]) => '#' + [r, g, b].map((n) => n.toString(16).padStart(2, '0')).join('');
/** Trộn màu chữ với nền theo alpha (getComputedStyle trả alpha cho color-mix/opacity). */
const compose = (fg, alpha, bg) => fg.map((c, i) => Math.round(c * alpha + bg[i] * (1 - alpha)));

const out = (line) => process.stdout.write(line + '\n');

out(`image ${img.width}x${img.height} channels=${img.channels} dpr=${dpr}`);
let failed = 0;
for (const c of spec.checks) {
  const bg = px(c.bg[0], c.bg[1]);
  const raw = parseColor(c.text);
  const alpha = c.alpha != null ? c.alpha : parseAlpha(c.text);
  const fg = alpha < 1 ? compose(raw, alpha, bg) : raw;
  const ratio = contrast(fg, bg);
  const min = c.min || 4.5;
  const pass = ratio >= min;
  if (!pass) failed++;
  out(
    `${pass ? 'PASS' : 'FAIL'} ${ratio.toFixed(2)}:1 (min ${min}) | ${c.label}\n` +
      `      bg=${hex(bg)} text=${hex(fg)}${alpha < 1 ? ` (alpha ${alpha})` : ''}`,
  );
}
out(failed === 0 ? 'ALL PASS' : `${failed} FAILED`);
