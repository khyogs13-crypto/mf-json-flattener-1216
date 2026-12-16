// Fastest nested-JSON flattener to dotted CSV.
// Stack: JSON.parse (native) + recursive walk into flat name/value arrays,
// null-prototype column dictionary (safe for __proto__/constructor keys),
// default UTF-16 sort, sparse comma-segment row assembly, one write, exit.
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';

const inDir = process.env.MAKEFUN_INPUT_DIR || '/input';
const outDir = process.env.MAKEFUN_OUTPUT_DIR || '/output';
const inName = readdirSync(inDir)[0];
const rows = JSON.parse(readFileSync(inDir + '/' + inName, 'utf8'));

// Only strings and array-JSON can contain , " LF CR; numbers/booleans/null
// never need quoting, so quote those two kinds once, during the walk.
function quote(s) {
  return s.indexOf(',') >= 0 || s.indexOf('"') >= 0 || s.indexOf('\n') >= 0 || s.indexOf('\r') >= 0
    ? '"' + s.replaceAll('"', '""') + '"'
    : s;
}

const colSeen = Object.create(null);
const rowNames = [];
const rowVals = [];
let totalCells = 0;

function walk(obj, prefix, names, vals) {
  for (const k in obj) {
    const v = obj[k];
    const name = prefix === '' ? k : prefix + '.' + k;
    if (v !== null && typeof v === 'object') {
      if (Array.isArray(v)) {
        names.push(name);
        vals.push(quote(JSON.stringify(v)));
        colSeen[name] = 1;
      } else {
        walk(v, name, names, vals);
      }
    } else {
      names.push(name);
      vals.push(v === null ? '' : typeof v === 'string' ? quote(v) : '' + v);
      colSeen[name] = 1;
    }
  }
}

for (let i = 0; i < rows.length; i++) {
  const names = [];
  const vals = [];
  walk(rows[i], '', names, vals);
  rowNames.push(names);
  rowVals.push(vals);
  totalCells += names.length;
}

const cols = Object.keys(colSeen).sort();
const nCols = cols.length;
const colIndex = Object.create(null);
for (let i = 0; i < nCols; i++) colIndex[cols[i]] = i;

const parts = [];
const header = new Array(nCols);
for (let i = 0; i < nCols; i++) header[i] = quote(cols[i]);
parts.push(header.join(',') + '\n');

if (nCols === 0) {
  for (let i = 0; i < rows.length; i++) parts.push('\n');
} else if (totalCells * 4 < rows.length * nCols) {
  // Sparse rows: place each cell by column index, fill gaps with comma runs.
  const commas = new Array(nCols + 1);
  commas[0] = '';
  for (let i = 1; i <= nCols; i++) commas[i] = commas[i - 1] + ',';
  for (let r = 0; r < rows.length; r++) {
    const names = rowNames[r];
    const vals = rowVals[r];
    const idx = new Array(names.length);
    for (let i = 0; i < names.length; i++) idx[i] = colIndex[names[i]];
    // Insertion sort the (few) cells by column index, carrying values.
    for (let i = 1; i < idx.length; i++) {
      const iv = idx[i];
      const vv = vals[i];
      let j = i - 1;
      while (j >= 0 && idx[j] > iv) {
        idx[j + 1] = idx[j];
        vals[j + 1] = vals[j];
        j--;
      }
      idx[j + 1] = iv;
      vals[j + 1] = vv;
    }
    if (idx.length === 0) {
      parts.push(commas[nCols - 1] + '\n');
      continue;
    }
    let line = '';
    let pos = 0; // columns already emitted
    for (let i = 0; i < idx.length; i++) {
      line += commas[idx[i] - pos + (pos > 0 ? 1 : 0)] + vals[i];
      pos = idx[i] + 1;
    }
    line += commas[nCols - pos] + '\n';
    parts.push(line);
  }
} else {
  // Dense rows: fill a reusable cell array and join it.
  const cells = new Array(nCols);
  for (let r = 0; r < rows.length; r++) {
    cells.fill('');
    const names = rowNames[r];
    const vals = rowVals[r];
    for (let i = 0; i < names.length; i++) cells[colIndex[names[i]]] = vals[i];
    parts.push(cells.join(',') + '\n');
  }
}

writeFileSync(outDir + '/' + inName.slice(0, -3) + '.out', parts.join(''));
