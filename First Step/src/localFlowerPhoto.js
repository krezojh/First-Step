import { centerRect, classifyFlowerColor } from '../shared/flowerColor.js';

export async function analyzeFlowerPhoto(file) {
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
    throw new Error('JPG, PNG, WebP 사진으로 다시 담아주세요.');
  }
  if (!file.size || file.size > 20 * 1024 * 1024) {
    throw new Error('20MB 이하의 사진으로 다시 담아주세요.');
  }
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const roi = centerRect(image.naturalWidth, image.naturalHeight);
    const scale = Math.min(1, 160 / Math.max(roi.width, roi.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(roi.width * scale));
    canvas.height = Math.max(1, Math.round(roi.height * scale));
    const context = canvas.getContext('2d', { willReadFrequently: true });
    if (!context) throw new Error('이 기기에서는 사진을 읽기 어려워요. 다른 브라우저에서 다시 시도해 주세요.');
    // Avoid blending differently colored neighbors into an invented hue.
    context.imageSmoothingEnabled = false;
    context.drawImage(image, roi.x, roi.y, roi.width, roi.height, 0, 0, canvas.width, canvas.height);
    const result = classifyFlowerColor(context.getImageData(0, 0, canvas.width, canvas.height), 'full');
    return { result, url };
  } catch (error) {
    URL.revokeObjectURL(url);
    if (error.name === 'EncodingError') throw new Error('사진을 열기 어려워요. 다른 사진으로 다시 담아주세요.');
    throw error;
  }
}
