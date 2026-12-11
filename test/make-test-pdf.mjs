// Creates a 3-page test PDF; page 2 is rotated 90°, page 3 has a CropBox offset.
import { PDFDocument, StandardFonts, degrees } from 'pdf-lib'
import { writeFileSync } from 'node:fs'
const pdf = await PDFDocument.create()
const font = await pdf.embedFont(StandardFonts.Helvetica)
for (let i = 1; i <= 3; i++) {
  const p = pdf.addPage([612, 792])
  p.drawText(`Test page ${i}`, { x: 60, y: 720, size: 24, font })
  p.drawText('Sign on the line:', { x: 60, y: 160, size: 12, font })
  p.drawLine({ start: { x: 60, y: 120 }, end: { x: 300, y: 120 } })
  if (i === 2) p.setRotation(degrees(90))
  if (i === 3) p.setCropBox(30, 30, 552, 732)
}
writeFileSync(process.argv[2] ?? 'test/test.pdf', await pdf.save())
console.log('written')
