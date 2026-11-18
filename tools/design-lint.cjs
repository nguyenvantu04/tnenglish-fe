#!/usr/bin/env node
/**
 * design-lint — kiểm tra tuân thủ DESIGN.md (TN English).
 *
 * Dùng:  node tools/design-lint.cjs            # báo cáo, exit 1 nếu có lỗi (error)
 *        node tools/design-lint.cjs --strict   # coi cả warning là lỗi
 *
 * ERROR (chặn merge):
 *   E1  var(--token) được dùng nhưng không khai báo ở đâu (token "ma" → style mất im lặng).
 *   E2  DESIGN.md §1 khai báo token mà styles.css không có / giá trị lệch (docs drift).
 * WARNING (nợ kỹ thuật, theo dõi số lượng giảm dần):
 *   W1  Hex thô trong template / component CSS (R1).
 *   W2  rose-* (cấm cho lỗi — quá gần brand hồng, §1.4).
 *   W3  Palette Tailwind lệch tông (slate/gray/zinc/neutral/stone) thay cho token surface.
 *   W4  Cỡ chữ < 12px (text-[9px]/[10px]/[11px]/0.6xrem) — khó đọc tiếng Việt có dấu.
 *   W5  Emoji làm icon trong template.
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const SRC = path.join(ROOT, 'src');
const strict = process.argv.includes('--strict');

function walk(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(p, out);
    else out.push(p);
  }
  return out;
}

const files = walk(SRC).filter((f) => /\.(html|css|ts)$/.test(f) && !f.endsWith('.spec.ts'));
const rel = (f) => path.relative(ROOT, f).replace(/\\/g, '/');
const read = (f) => fs.readFileSync(f, 'utf8');

/* ---------- Thu thập định nghĩa custom property ---------- */
const defined = new Set();
const defRe = /(--[a-zA-Z0-9_-]+)\s*:/g;
const tsDefRe = /['"`](--[a-zA-Z0-9_-]+)['"`]/g; // setProperty('--x') / [style.--x]
const styleBindRe = /\[style\.(--[a-zA-Z0-9_-]+)(?:\.[a-z%]+)?\]/g;
const twTheme = path.join(ROOT, 'node_modules', 'tailwindcss', 'theme.css');
const definitionSources = [...files];
if (fs.existsSync(twTheme)) definitionSources.push(twTheme);
for (const f of definitionSources) {
  const text = read(f);
  for (const re of [defRe, tsDefRe, styleBindRe]) {
    re.lastIndex = 0;
    let m;
    while ((m = re.exec(text))) defined.add(m[1]);
  }
}
// PrimeNG/ng-select tự sinh biến runtime (--p-*), không thuộc hệ token dự án.
const isExternal = (name) => /^--(p|tw|ng)-/.test(name);

/* ---------- Quét ---------- */
const errors = [];
const warnings = {};
const warn = (code, file, line, msg) =>
  (warnings[code] ??= []).push(`${rel(file)}:${line}  ${msg}`);

const ALLOWED_HEX_FILES = [
  // §2.6 KPI gradient + §1.5 chart palette: ngoại lệ được liệt kê trong DESIGN.md.
  /admin-dashboard-page\.css$/,
  /admin-kpi/,
];

for (const f of files) {
  const text = read(f);
  const isTemplateLike = /\.(html|css)$/.test(f) || /template\s*:/.test(text);
  const isGlobal = f === path.join(SRC, 'styles.css');
  const lines = text.split(/\r?\n/);
  let inBlockComment = false;
  lines.forEach((raw, i) => {
    const n = i + 1;
    // Bỏ comment để không bắt nhầm ví dụ trong chú thích.
    let line = raw;
    if (inBlockComment) {
      const end = line.indexOf('*/');
      if (end === -1) return;
      line = line.slice(end + 2);
      inBlockComment = false;
    }
    line = line.replace(/\/\*.*?\*\//g, '');
    const start = line.indexOf('/*');
    if (start !== -1) {
      line = line.slice(0, start);
      inBlockComment = true;
    }
    if (/^\s*\/\//.test(line)) return;

    // E1 — token không tồn tại
    for (const m of line.matchAll(/var\(\s*(--[a-zA-Z0-9_-]+)/g)) {
      if (!defined.has(m[1]) && !isExternal(m[1]))
        errors.push(`E1 ${rel(f)}:${n}  token không tồn tại: ${m[1]}`);
    }
    if (!isTemplateLike) return;

    // W1 — hex thô (bỏ qua data-URI SVG và token declarations ở @theme/:root)
    if (!isGlobal && !ALLOWED_HEX_FILES.some((re) => re.test(f))) {
      const noData = line.replace(/url\(["']?data:[^)]*\)/g, '');
      for (const m of noData.matchAll(/#[0-9a-fA-F]{3,8}\b/g)) {
        if (
          /&#|issue|#\d{3,5}\b(?![0-9a-fA-F])/.test(
            noData.slice(Math.max(0, m.index - 2), m.index + m[0].length),
          ) &&
          /^#\d+$/.test(m[0])
        )
          continue;
        warn('W1', f, n, `hex thô ${m[0]}`);
      }
    }
    // W2 — rose-*
    for (const m of line.matchAll(/\brose-\d{2,3}\b/g)) warn('W2', f, n, m[0]);
    // W3 — palette lệch tông
    for (const m of line.matchAll(
      /\b(?:text|bg|border|ring|divide|from|to|via)-(?:slate|gray|zinc|neutral|stone)-\d{2,3}\b/g,
    ))
      warn('W3', f, n, m[0]);
    // W4 — chữ quá nhỏ
    for (const m of line.matchAll(/text-\[(?:(?:9|10|11)px|0\.6\d*rem)\]/g)) warn('W4', f, n, m[0]);
    if (!f.endsWith('.css') && !/landing-page/.test(f)) {
      // W6 — palette Tailwind trần cho trạng thái (dùng token danger/success/warning/info)
      for (const m of line.matchAll(
        /(?<![\w-])(?:[a-z-]+:)*(?:text|bg|border|ring|divide|from|to|via|fill|stroke)-(?:emerald|green|amber|yellow|red|blue|sky|orange|lime|teal|violet|purple|indigo|pink|fuchsia|cyan)-\d{2,3}\b/g,
      ))
        warn('W6', f, n, m[0]);
      // W7 — bo góc lẻ ngoài scale lg/xl/2xl/3xl/full
      for (const m of line.matchAll(/rounded(?:-[trblse]{1,2})?-\[[^\]]+\]/g))
        warn('W7', f, n, m[0]);
      // W8 — cỡ chữ lẻ ngoài type scale
      for (const m of line.matchAll(/text-\[\d*\.?\d+(?:px|rem)\]/g)) warn('W8', f, n, m[0]);
      // W9 — màu rgba thô trong utility (dùng --hairline / token)
      for (const m of line.matchAll(/(?:border|bg|text|divide|ring)-\[(?:color:)?rgba?\([^\]]*\]/g))
        warn('W9', f, n, m[0]);
    }
    // W5 — emoji
    if (!f.endsWith('.css')) {
      for (const m of line.matchAll(/[\u{1F300}-\u{1FAFF}\u{2728}\u{2B50}\u{26A1}]/gu))
        warn('W5', f, n, `emoji ${m[0]}`);
    }
  });
}

/* ---------- E2: DESIGN.md ↔ styles.css ---------- */
const designPath = path.join(ROOT, 'DESIGN.md');
if (fs.existsSync(designPath)) {
  const design = read(designPath);
  const block = design.match(/```css\s*\n(:root\s*\{[\s\S]*?\n\})\s*```/);
  const styles = read(path.join(SRC, 'styles.css'));
  const actual = new Map();
  for (const m of styles.matchAll(/^\s*(--[a-zA-Z0-9_-]+)\s*:\s*([^;]+);/gm)) {
    if (!actual.has(m[1])) actual.set(m[1], m[2].replace(/\s+/g, ' ').trim());
  }
  if (block) {
    for (const m of block[1].matchAll(/^\s*(--[a-zA-Z0-9_-]+)\s*:\s*([^;]+);/gm)) {
      const [name, value] = [m[1], m[2].replace(/\s+/g, ' ').trim()];
      if (!actual.has(name))
        errors.push(`E2 DESIGN.md khai báo ${name} nhưng styles.css không định nghĩa`);
      else if (actual.get(name) !== value)
        errors.push(`E2 ${name} lệch: DESIGN.md="${value}" styles.css="${actual.get(name)}"`);
    }
  } else {
    errors.push('E2 Không tìm thấy khối ```css :root { … }``` trong DESIGN.md §1');
  }
}

/* ---------- Báo cáo ---------- */
const LABEL = {
  W1: 'hex thô (R1)',
  W2: 'rose-* (§1.4)',
  W3: 'palette lệch tông slate/gray',
  W4: 'chữ < 12px',
  W5: 'emoji làm icon',
  W6: 'palette Tailwind trần (R7)',
  W7: 'bo góc lẻ (§1.8)',
  W8: 'cỡ chữ lẻ (§1.6)',
  W9: 'rgba thô trong utility',
};
console.log('design-lint — TN English\n');
if (errors.length) {
  console.log(`✖ ${errors.length} lỗi:`);
  for (const e of errors) console.log('  ' + e);
} else console.log('✔ Không có lỗi (E1 token ma, E2 docs drift).');
console.log('\nCảnh báo:');
for (const code of Object.keys(LABEL)) {
  const list = warnings[code] ?? [];
  console.log(`  ${code} ${LABEL[code].padEnd(30)} ${list.length}`);
  if (process.argv.includes('--verbose')) for (const w of list) console.log('      ' + w);
}
const warnCount = Object.values(warnings).reduce((s, l) => s + l.length, 0);
process.exit(errors.length || (strict && warnCount) ? 1 : 0);
