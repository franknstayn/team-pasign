<script setup lang="ts">
import type { PDFDocumentProxy, PageViewport } from 'pdfjs-dist'

const props = defineProps<{ pdf: PDFDocumentProxy; pageNumber: number; width: number }>()
const canvas = ref<HTMLCanvasElement>()
const viewport = shallowRef<PageViewport>()
let task: { cancel(): void } | undefined

async function render() {
  const page = await props.pdf.getPage(props.pageNumber)
  const base = page.getViewport({ scale: 1 })
  const vp = page.getViewport({ scale: props.width / base.width })
  viewport.value = vp
  const dpr = window.devicePixelRatio || 1
  const c = canvas.value!
  c.width = Math.floor(vp.width * dpr)
  c.height = Math.floor(vp.height * dpr)
  c.style.width = `${vp.width}px`
  c.style.height = `${vp.height}px`
  task?.cancel()
  const t = page.render({ canvas: c, viewport: vp, transform: dpr !== 1 ? [dpr, 0, 0, dpr, 0, 0] : undefined })
  task = t
  try { await t.promise } catch { /* cancelled */ }
}

onMounted(render)
watch(() => [props.pdf, props.pageNumber, props.width], render)
onBeforeUnmount(() => task?.cancel())
</script>

<template>
  <div class="relative bg-white shadow ring-1 ring-black/10 mx-auto" :style="viewport ? { width: `${viewport.width}px`, height: `${viewport.height}px` } : {}">
    <canvas ref="canvas" class="block" />
    <div v-if="viewport" class="absolute inset-0">
      <slot :viewport="viewport" />
    </div>
  </div>
</template>
