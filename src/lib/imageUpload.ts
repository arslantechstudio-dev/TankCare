const MAX_DATA_URL_LENGTH = 320_000;

export function compressImageToDataUrl(
  file: File,
  initialMaxWidth = 880,
  initialQuality = 0.72,
): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!file.type.startsWith('image/')) {
      reject(new Error('INVALID_IMAGE_TYPE'));
      return;
    }

    const reader = new FileReader();
    reader.onerror = () => reject(new Error('READ_FAILED'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('IMAGE_DECODE_FAILED'));
      img.onload = () => {
        const canvas = document.createElement('canvas');
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('CANVAS_UNAVAILABLE'));
          return;
        }

        let maxWidth = initialMaxWidth;
        let quality = initialQuality;

        for (let attempt = 0; attempt < 6; attempt++) {
          const scale = img.width > maxWidth ? maxWidth / img.width : 1;
          const targetW = Math.max(1, Math.round(img.width * scale));
          const targetH = Math.max(1, Math.round(img.height * scale));
          canvas.width = targetW;
          canvas.height = targetH;
          ctx.fillStyle = '#FFFFFF';
          ctx.fillRect(0, 0, targetW, targetH);
          ctx.drawImage(img, 0, 0, targetW, targetH);

          const dataUrl = canvas.toDataURL('image/jpeg', quality);
          if (dataUrl.length <= MAX_DATA_URL_LENGTH) {
            resolve(dataUrl);
            return;
          }

          maxWidth = Math.round(maxWidth * 0.8);
          quality = Math.max(0.45, quality - 0.08);
        }

        reject(new Error('IMAGE_TOO_LARGE'));
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}
