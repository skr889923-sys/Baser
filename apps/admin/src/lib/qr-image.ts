import { BarcodeFormat, EncodeHintType, QRCodeWriter } from '@zxing/library';

export function qrImage(content: string): string | null {
  try {
    const matrix = new QRCodeWriter().encode(content, BarcodeFormat.QR_CODE, 0, 0,
      new Map([[EncodeHintType.CHARACTER_SET, 'UTF-8']]));
    const size = matrix.getWidth();
    const cells: string[] = [];
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        if (matrix.get(x, y)) cells.push(`M${x} ${y}h1v1h-1z`);
      }
    }
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" shape-rendering="crispEdges"><rect width="100%" height="100%" fill="white"/><path d="${cells.join('')}"/></svg>`;
    return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  } catch {
    return null;
  }
}
