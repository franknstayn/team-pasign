<script setup lang="ts">
import SignaturePad from 'signature_pad'

const canvas = ref<HTMLCanvasElement>()
let pad: SignaturePad | undefined
const empty = ref(true)

onMounted(() => {
  const c = canvas.value!
  const dpr = window.devicePixelRatio || 1
  c.width = c.offsetWidth * dpr
  c.height = c.offsetHeight * dpr
  c.getContext('2d')!.scale(dpr, dpr)
  pad = new SignaturePad(c, { penColor: '#111827', minWidth: 1, maxWidth: 2.8 })
  pad.addEventListener('endStroke', () => { empty.value = pad!.isEmpty() })
})
onBeforeUnmount(() => pad?.off())

function clear() { pad?.clear(); empty.value = true }
function toCanvas() { return pad && !pad.isEmpty() ? canvas.value! : null }
defineExpose({ toCanvas, empty })
</script>

<template>
  <div>
    <canvas ref="canvas" class="w-full h-44 rounded-md border border-dashed border-default bg-white touch-none" />
    <div class="flex justify-between mt-1 text-xs text-muted">
      <span>Draw with your mouse, trackpad or finger</span>
      <UButton size="xs" variant="link" color="neutral" @click="clear">Clear</UButton>
    </div>
  </div>
</template>
