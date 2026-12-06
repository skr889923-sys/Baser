const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
const { JSDOM } = require('jsdom');

const leaflet = fs.readFileSync(require.resolve('leaflet'), 'utf8');
const source = fs.readFileSync(path.join(__dirname, '../src/lib/map-point-icon.ts'), 'utf8');
const { outputText } = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, esModuleInterop: true, target: ts.ScriptTarget.ES2020 },
});

for (const density of [1, 2]) {
  test(`map pin tip meets the route endpoint at ${density}x pixel density`, t => {
    const dom = new JSDOM('', { runScripts: 'outside-only' });
    t.after(() => dom.window.close());
    dom.window.devicePixelRatio = density;
    dom.window.eval(leaflet);
    const scope = {
      exports: {},
      require(name) {
        if (name === 'leaflet') return dom.window.L;
        if (name.endsWith('.png')) return { src: name };
        throw new Error(`Unexpected import: ${name}`);
      },
    };
    vm.runInNewContext(outputText, scope);

    const pin = scope.exports.mapPointIcon.createIcon();
    assert.equal(path.basename(pin.src), density === 2 ? 'marker-icon-2x.png' : 'marker-icon.png');
    // Leaflet positions the image at the projected coordinate plus its margins.
    // The bundled artwork's tip is 12px from the left and 41px from the top at 1x.
    assert.equal(pin.style.marginLeft, '-12px');
    assert.equal(pin.style.marginTop, '-41px');
    assert.equal(pin.style.width, '25px');
    assert.equal(pin.style.height, '41px');
  });
}
