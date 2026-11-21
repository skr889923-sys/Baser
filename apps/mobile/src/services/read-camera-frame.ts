import {
  BarcodeFormat, BinaryBitmap, DecodeHintType, HTMLCanvasElementLuminanceSource,
  HybridBinarizer, MultiFormatReader, NotFoundException,
} from '@zxing/library';

export function createFrameReader() {
  const canvas = document.createElement('canvas');
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) throw new Error('Camera frame capture is unavailable.');
  const reader = new MultiFormatReader();
  reader.setHints(new Map<DecodeHintType, unknown>([
    [DecodeHintType.POSSIBLE_FORMATS, [BarcodeFormat.QR_CODE, BarcodeFormat.CODE_128,
      BarcodeFormat.CODE_39, BarcodeFormat.EAN_13, BarcodeFormat.EAN_8]],
    [DecodeHintType.TRY_HARDER, true],
  ]));

  return (video: HTMLVideoElement): string | undefined => {
    if (video.readyState < 2 || !video.videoWidth || !video.videoHeight || !video.clientHeight || !video.clientWidth) return;
    // Match the centered, cover-sized preview so a tag off screen cannot set the location.
    const aspect = video.clientWidth / video.clientHeight;
    const width = Math.min(video.videoWidth, video.videoHeight * aspect);
    const height = Math.min(video.videoHeight, video.videoWidth / aspect);
    const scale = Math.min(1, 960 / Math.max(width, height));
    const targetWidth = Math.max(1, Math.round(width * scale));
    const targetHeight = Math.max(1, Math.round(height * scale));
    if (canvas.width !== targetWidth) canvas.width = targetWidth;
    if (canvas.height !== targetHeight) canvas.height = targetHeight;
    context.drawImage(video, (video.videoWidth - width) / 2, (video.videoHeight - height) / 2,
      width, height, 0, 0, targetWidth, targetHeight);
    const image = new BinaryBitmap(new HybridBinarizer(new HTMLCanvasElementLuminanceSource(canvas)));
    try {
      return reader.decodeWithState(image).getText();
    } catch (error) {
      if (!(error instanceof NotFoundException)) throw error;
    }
  };
}
