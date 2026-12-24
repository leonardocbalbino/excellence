/**
 * Largura e altura de um JPEG, lidas do cabeçalho (marcador SOF), sem decodificar a imagem.
 * Devolve null se não for um JPEG válido.
 */
export function jpegSize(bytes: Uint8Array): { width: number; height: number } | null {
  const at = (index: number): number => bytes[index] ?? 0;
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) return null;
  let offset = 2;
  while (offset + 9 < bytes.length) {
    if (bytes[offset] !== 0xff) return null;
    const marker = at(offset + 1);
    // Preenchimento entre marcadores.
    if (marker === 0xff) {
      offset += 1;
      continue;
    }
    const length = (at(offset + 2) << 8) | at(offset + 3);
    // SOF0..SOF15, exceto DHT (C4), JPG (C8) e DAC (CC).
    if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
      const height = (at(offset + 5) << 8) | at(offset + 6);
      const width = (at(offset + 7) << 8) | at(offset + 8);
      return width > 0 && height > 0 ? { width, height } : null;
    }
    if (length < 2) return null;
    offset += 2 + length;
  }
  return null;
}
