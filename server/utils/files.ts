// PDF storage: Netlify Blobs on Netlify, local disk (data/files) elsewhere. Mounted in server/plugins/storage.ts.
export const fileStore = () => useStorage('files')

export async function putFile(key: string, data: Uint8Array) {
  await fileStore().setItemRaw(key, data)
}

export async function getFile(key: string): Promise<Buffer> {
  const raw = await fileStore().getItemRaw(key) as any
  if (raw == null) throw createError({ statusCode: 404, statusMessage: 'File missing from storage' })
  if (Buffer.isBuffer(raw)) return raw
  if (raw instanceof ArrayBuffer) return Buffer.from(new Uint8Array(raw))
  if (ArrayBuffer.isView(raw)) return Buffer.from(raw.buffer, raw.byteOffset, raw.byteLength)
  if (typeof raw?.arrayBuffer === 'function') return Buffer.from(await raw.arrayBuffer())
  return Buffer.from(raw)
}

export async function removeFile(key: string) {
  await fileStore().removeItem(key)
}
