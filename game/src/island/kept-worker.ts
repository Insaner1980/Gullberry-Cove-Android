self.onmessage = async ({ data: picture }: MessageEvent<ImageBitmap>) => {
  let packed: Blob | null = null
  try {
    const canvas = new OffscreenCanvas(picture.width, picture.height)
    canvas.getContext('2d')!.drawImage(picture, 0, 0)
    // At full quality WebP keeps every dot as it is.
    packed = await canvas.convertToBlob({ type: 'image/webp', quality: 1 })
  } catch { /* The caller paints again on the next start. */ } finally { picture.close() }
  self.postMessage(packed)
}
