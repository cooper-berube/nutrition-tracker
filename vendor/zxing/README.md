# zxing-wasm 3.1.9 (vendored)

Barcode reader used for live scanning, because iOS Safari has no
`BarcodeDetector`.

- Source: npm package `zxing-wasm@3.1.9` (https://github.com/Sec-ant/zxing-wasm)
- License: MIT (see `LICENSE`)
- Tarball integrity (npm `dist.integrity`):
  `sha512-JcAPYEebzxAg739eg3d3x9CQEFFDL/kjeFExjAT976w2ULqdOz5spxSZhi+QC/Ge8vF6Q8jGHhNsjGtoNSeu/Q==`
- Files copied unchanged, keeping the package's relative layout:
  - `dist/es/share.js` -> `es/share.js`
  - `dist/es/reader/index.js` -> `es/reader/index.js`
  - `dist/reader/zxing_reader.wasm` -> `reader/zxing_reader.wasm`

The library loads its `.wasm` from a CDN by default. `js/scanner.js`
overrides `locateFile` so it loads `reader/zxing_reader.wasm` from this
folder instead, which keeps scanning working offline.
