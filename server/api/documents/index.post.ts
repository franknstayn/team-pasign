import { PDFDocument } from 'pdf-lib'

export default defineEventHandler(async (event) => {
  requireAdmin(event)
  const maxMb = Number(useRuntimeConfig().public.maxUploadMb) || 25
  const parts = await readMultipartFormData(event)
  const file = parts?.find(p => p.name === 'file')
  const title = parts?.find(p => p.name === 'title')?.data.toString().trim()
  if (!file?.data?.length) throw createError({ statusCode: 400, statusMessage: 'PDF file is required' })
  if (file.data.length > maxMb * 1024 * 1024) throw createError({ statusCode: 413, statusMessage: `PDF too large (max ${maxMb} MB)` })
  if (file.data.subarray(0, 5).toString() !== '%PDF-') throw createError({ statusCode: 400, statusMessage: 'Not a PDF file' })

  let pageCount: number
  try {
    pageCount = (await PDFDocument.load(file.data)).getPageCount()
  } catch {
    throw createError({ statusCode: 400, statusMessage: 'Could not open this PDF (encrypted or damaged?)' })
  }

  const id = newId()
  const key = `${id}-original.pdf`
  await putFile(key, file.data)
  await (await useDb()).run('INSERT INTO documents (id, title, original_path, original_sha256, page_count, created_at) VALUES (?,?,?,?,?,?)',
    [id, title || file.filename?.replace(/\.pdf$/i, '') || 'Untitled', key, sha256(file.data), pageCount, now()])
  await logEvent(id, 'created', event)
  return { id }
})
