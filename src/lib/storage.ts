export const MAX_IMAGE_BYTES = 15 * 1024 * 1024; // 15 MB

/**
 * Validates and converts an image File into an optimized base64 data URL
 * (max 1400px on the longest side) for upload to the server.
 */
export function fileToOptimizedDataUrl(
  file: File,
  maxDimension = 1400,
  quality = 0.85,
): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!file.type.startsWith('image/')) {
      reject(new Error('Please choose a valid image file (JPG, PNG, or WebP).'));
      return;
    }

    if (file.size > MAX_IMAGE_BYTES) {
      reject(new Error('Photo must be 15 MB or smaller.'));
      return;
    }

    const reader = new FileReader();
    reader.onerror = () =>
      reject(new Error('Could not read the selected image.'));
    reader.onload = () => {
      const dataUrl = reader.result as string;
      const img = new Image();
      img.onerror = () => resolve(dataUrl);
      img.onload = () => {
        const largestSide = Math.max(img.width, img.height);
        if (largestSide <= maxDimension && file.size <= 450 * 1024) {
          resolve(dataUrl);
          return;
        }

        const scale =
          largestSide > maxDimension ? maxDimension / largestSide : 1;
        const width = Math.max(1, Math.round(img.width * scale));
        const height = Math.max(1, Math.round(img.height * scale));

        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(dataUrl);
          return;
        }

        ctx.drawImage(img, 0, 0, width, height);
        try {
          resolve(canvas.toDataURL('image/jpeg', quality));
        } catch {
          resolve(dataUrl);
        }
      };
      img.src = dataUrl;
    };
    reader.readAsDataURL(file);
  });
}
