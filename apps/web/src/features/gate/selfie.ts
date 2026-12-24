import { FACE_PHOTO_MAX_BYTES } from '@excellence/shared';

/** Tamanho que os leitores faciais aceitam bem: retrato 3:4, sem passar de ~200 KB. */
const OUTPUT_WIDTH = 600;
const OUTPUT_HEIGHT = 800;
const TARGET_BYTES = 200 * 1024;

/**
 * Corta a foto em retrato 3:4 (centro), reduz para 600×800 e comprime em JPEG até caber no
 * limite. Tudo no próprio celular: só a foto final é enviada.
 */
export async function prepareSelfie(file: Blob): Promise<Blob> {
  const url = URL.createObjectURL(file);
  try {
    const image = await new Promise<HTMLImageElement>((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error('Não foi possível abrir a foto.'));
      img.src = url;
    });
    const ratio = OUTPUT_WIDTH / OUTPUT_HEIGHT;
    const sourceRatio = image.naturalWidth / image.naturalHeight;
    const cropWidth = sourceRatio > ratio ? image.naturalHeight * ratio : image.naturalWidth;
    const cropHeight = sourceRatio > ratio ? image.naturalHeight : image.naturalWidth / ratio;
    const canvas = document.createElement('canvas');
    canvas.width = OUTPUT_WIDTH;
    canvas.height = OUTPUT_HEIGHT;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('O navegador não conseguiu preparar a foto.');
    context.drawImage(
      image,
      (image.naturalWidth - cropWidth) / 2,
      (image.naturalHeight - cropHeight) / 2,
      cropWidth,
      cropHeight,
      0,
      0,
      OUTPUT_WIDTH,
      OUTPUT_HEIGHT,
    );
    for (const quality of [0.9, 0.8, 0.7, 0.6, 0.5]) {
      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, 'image/jpeg', quality),
      );
      if (blob && (blob.size <= TARGET_BYTES || quality === 0.5)) {
        if (blob.size > FACE_PHOTO_MAX_BYTES) break;
        return blob;
      }
    }
    throw new Error('A foto ficou grande demais. Tente de novo.');
  } finally {
    URL.revokeObjectURL(url);
  }
}
