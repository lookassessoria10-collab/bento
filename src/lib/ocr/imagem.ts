"use client";

import jsQR from "jsqr";

/**
 * Pré-processamento no aparelho antes do envio:
 * - aplica a orientação EXIF (foto “em pé” do celular fica na posição certa);
 * - reduz para no máximo 2048 px no maior lado (JPEG 85%) — menos dados no 4G do campo;
 * - tenta ler o QR code do caderno (canto superior direito primeiro, depois a página inteira).
 */
export const LADO_MAXIMO = 2048;

export async function prepararFoto(file: File): Promise<{ blob: Blob; url: string; qr: string | null; largura: number; altura: number }> {
  if (!file.type.startsWith("image/")) throw new Error("Escolha uma imagem (foto da ficha).");
  const bmp = await createImageBitmap(file, { imageOrientation: "from-image" });
  const escala = Math.min(1, LADO_MAXIMO / Math.max(bmp.width, bmp.height));
  const w = Math.round(bmp.width * escala);
  const h = Math.round(bmp.height * escala);
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const g = canvas.getContext("2d", { willReadFrequently: true });
  if (!g) throw new Error("Seu navegador não conseguiu processar a imagem.");
  g.drawImage(bmp, 0, 0, w, h);
  bmp.close();
  const qr = lerQr(g, w, h);
  const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("Falha ao comprimir a foto."))), "image/jpeg", 0.85));
  return { blob, url: URL.createObjectURL(blob), qr, largura: w, altura: h };
}

function lerQr(g: CanvasRenderingContext2D, w: number, h: number): string | null {
  const regioes: [number, number, number, number][] = [
    [Math.floor(w * 0.55), 0, Math.ceil(w * 0.45), Math.ceil(h * 0.3)],
    [0, 0, w, Math.ceil(h * 0.35)],
    [0, 0, w, h],
  ];
  for (const [x, y, rw, rh] of regioes) {
    try {
      const img = g.getImageData(x, y, rw, rh);
      const r = jsQR(img.data, img.width, img.height, { inversionAttempts: "dontInvert" });
      if (r?.data) return r.data;
    } catch {
      /* região inválida: segue */
    }
  }
  return null;
}
