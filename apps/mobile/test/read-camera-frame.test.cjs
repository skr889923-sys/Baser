const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
const { QRCodeWriter, BarcodeFormat } = require('@zxing/library');

test('a running web scanner reads QR and Code 128 pixels after empty frames', () => {
  const size = 160;
  const pixels = new Uint8ClampedArray(size * size * 4).fill(255);
  const context = { drawImage() {}, getImageData: () => ({ data: pixels }) };
  const canvas = { getContext: () => context };
  const scope = { exports: {}, require, document: { createElement: () => canvas } };
  const source = fs.readFileSync(path.join(__dirname, '../src/services/read-camera-frame.ts'), 'utf8');
  vm.runInNewContext(ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  }).outputText, scope);
  const read = scope.exports.createFrameReader();
  const video = { readyState: 4, videoWidth: size, videoHeight: size, clientWidth: size, clientHeight: size };

  function paint(isBlack) {
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const offset = (y * size + x) * 4;
        pixels.fill(isBlack(x, y) ? 0 : 255, offset, offset + 3);
      }
    }
  }

  assert.equal(read(video), undefined);
  const tag = 'BASER-ROOM-107';
  const qr = new QRCodeWriter().encode(tag, BarcodeFormat.QR_CODE, size, size, new Map());
  paint((x, y) => qr.get(x, y));
  assert.equal(read(video), tag);

  // Code 128-B start, A, B, checksum, stop. Render two pixels per module.
  let ink = true;
  const modules = [...'2112141113231311234111312331112'].flatMap(width => {
    const run = Array(Number(width) * 2).fill(ink);
    ink = !ink;
    return run;
  });
  paint((x, y) => y >= 48 && y < 112 && modules[x - 20]);
  assert.equal(read(video), 'AB');
});
