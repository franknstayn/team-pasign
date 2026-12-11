<script setup lang="ts">
// Lets a signer draw, type, upload, or reuse a saved signature. Emits a trimmed transparent PNG.
// Saved signatures are PIN-protected: `hasSaved` says one exists, `saved` is its image once unlocked.
const props = defineProps<{
  kind: 'signature' | 'initials'
  signerName: string
  hasSaved?: boolean
  saved?: string
  hasPin?: boolean
  knownPin?: string
  /** Always save (the "My signature" panel). */
  saveOnly?: boolean
  unlock?: (pin: string) => Promise<void>
}>()
const emit = defineEmits<{ apply: [payload: { value?: string; useSaved?: boolean; save: boolean; pin?: string }] }>()
const open = defineModel<boolean>('open', { default: false })

const showSavedTab = computed(() => !props.saveOnly && props.hasSaved)
const tab = ref(showSavedTab.value ? 'saved' : 'draw')
const save = ref(props.saveOnly || !props.hasSaved)
const pin = ref('')
const unlockPin = ref('')
const unlocking = ref(false)
const error = ref('')

async function doUnlock() {
  if (!props.unlock) return
  unlocking.value = true; error.value = ''
  try { await props.unlock(unlockPin.value) } catch (e: any) { error.value = e?.data?.statusMessage || 'Could not unlock' } finally { unlocking.value = false }
}
const drawPad = ref<{ toCanvas(): HTMLCanvasElement | null }>()

const initials = computed(() => props.signerName.split(/\s+/).filter(Boolean).map(w => w[0]!.toUpperCase()).join(''))
const typed = ref('')
watch(open, (o) => {
  if (!o) return
  error.value = ''
  tab.value = showSavedTab.value ? 'saved' : 'draw'
  save.value = props.saveOnly || !props.hasSaved
  pin.value = props.knownPin ?? ''
  unlockPin.value = ''
  typed.value = props.kind === 'initials' ? initials.value : props.signerName
})

// Upload
const uploadSource = shallowRef<HTMLCanvasElement | null>(null)
const removeBg = ref(true)
const threshold = ref(200)
const uploadPreview = ref('')

async function onFile(e: Event) {
  error.value = ''
  const file = (e.target as HTMLInputElement).files?.[0]
  if (!file) return
  if (!['image/png', 'image/jpeg'].includes(file.type)) { error.value = 'Use a PNG or JPG image'; return }
  if (file.size > 8 * 1024 * 1024) { error.value = 'Image is too large (max 8 MB before processing)'; return }
  try {
    uploadSource.value = imageToCanvas(await loadImageFile(file))
    buildUpload()
  } catch (err: any) { error.value = err.message }
}

function processedUpload() {
  if (!uploadSource.value) return null
  const c = document.createElement('canvas')
  c.width = uploadSource.value.width
  c.height = uploadSource.value.height
  c.getContext('2d')!.drawImage(uploadSource.value, 0, 0)
  if (removeBg.value) removeLightBackground(c, threshold.value)
  return trimCanvas(c)
}
function buildUpload() { uploadPreview.value = processedUpload()?.toDataURL('image/png') ?? '' }
watch([removeBg, threshold], buildUpload)

const typedPreview = computed(() => (import.meta.client && typed.value.trim() ? renderTyped(typed.value.trim())?.toDataURL('image/png') : '') ?? '')

function apply() {
  error.value = ''
  if (tab.value === 'saved') {
    if (!props.saved) { error.value = 'Enter your PIN to unlock your saved ' + props.kind; return }
    return emit('apply', { useSaved: true, save: false })
  }
  if (save.value && !/^\d{6,12}$/.test(pin.value)) { error.value = props.hasPin ? 'Enter your PIN (6 to 12 digits) to save' : 'Choose a PIN of 6 to 12 digits to protect your saved ' + props.kind; return }
  let c: HTMLCanvasElement | null = null
  if (tab.value === 'draw') { const raw = drawPad.value?.toCanvas(); c = raw ? trimCanvas(raw) : null }
  if (tab.value === 'type') c = typed.value.trim() ? renderTyped(typed.value.trim()) : null
  if (tab.value === 'upload') c = processedUpload()
  if (!c) { error.value = 'Nothing to apply yet'; return }
  const value = c.toDataURL('image/png')
  if (value.length > 2.7e6) { error.value = 'Signature image is too large; try a smaller image'; return }
  emit('apply', { value, save: save.value, pin: save.value ? pin.value : undefined })
}

const items = computed(() => [
  ...(showSavedTab.value ? [{ label: 'Saved', value: 'saved', icon: 'i-lucide-bookmark', slot: 'saved' as const }] : []),
  { label: 'Draw', value: 'draw', icon: 'i-lucide-pen-line', slot: 'draw' as const },
  { label: 'Type', value: 'type', icon: 'i-lucide-type', slot: 'type' as const },
  { label: 'Upload', value: 'upload', icon: 'i-lucide-upload', slot: 'upload' as const }
])
</script>

<template>
  <UModal v-model:open="open" :title="kind === 'initials' ? 'Add your initials' : 'Add your signature'" :ui="{ content: 'max-w-xl' }">
    <template #body>
      <UTabs v-model="tab" :items="items" class="w-full">
        <template #saved>
          <template v-if="saved">
            <div class="rounded-md border border-default bg-white p-4 flex justify-center">
              <img :src="saved" alt="Saved signature" class="max-h-32">
            </div>
            <p class="text-xs text-muted mt-2">Your saved {{ kind }}. Pick another tab to replace it.</p>
          </template>
          <form v-else class="space-y-2" @submit.prevent="doUnlock">
            <p class="text-sm">Your saved {{ kind }} is locked. Enter your PIN to use it.</p>
            <div class="flex gap-2">
              <UInput v-model="unlockPin" type="password" inputmode="numeric" autocomplete="off" placeholder="PIN" class="flex-1" />
              <UButton type="submit" icon="i-lucide-lock-open" :loading="unlocking">Unlock</UButton>
            </div>
          </form>
        </template>
        <template #draw>
          <DrawPad ref="drawPad" />
        </template>
        <template #type>
          <UInput v-model="typed" class="w-full" placeholder="Type your name" />
          <div class="mt-3 rounded-md border border-default bg-white p-4 min-h-24 flex items-center justify-center">
            <img v-if="typedPreview" :src="typedPreview" alt="Typed signature preview" class="max-h-20">
          </div>
        </template>
        <template #upload>
          <input type="file" accept="image/png,image/jpeg" class="block w-full text-sm file:mr-3 file:rounded-md file:border-0 file:bg-primary file:px-3 file:py-1.5 file:text-white" @change="onFile">
          <p class="text-xs text-muted mt-1">A photo or scan of your signature on white paper works best.</p>
          <template v-if="uploadSource">
            <div class="mt-3 rounded-md border border-default p-4 min-h-24 flex items-center justify-center bg-[repeating-conic-gradient(#f4f4f5_0_25%,#fff_0_50%)] bg-[length:16px_16px]">
              <img v-if="uploadPreview" :src="uploadPreview" alt="Uploaded signature preview" class="max-h-28">
            </div>
            <div class="mt-3 flex items-center gap-4">
              <USwitch v-model="removeBg" label="Remove white background" />
              <USlider v-if="removeBg" v-model="threshold" :min="120" :max="250" class="flex-1" />
            </div>
          </template>
        </template>
      </UTabs>
      <UAlert v-if="error" color="error" variant="subtle" :title="error" class="mt-3" />
    </template>
    <template #footer>
      <div class="flex w-full flex-wrap items-center justify-between gap-2">
        <div v-if="tab !== 'saved'" class="flex flex-wrap items-center gap-2">
          <UCheckbox v-if="!saveOnly" v-model="save" :label="`Save as my ${kind}`" />
          <UInput v-if="save" v-model="pin" type="password" inputmode="numeric" autocomplete="off" size="sm" class="w-40"
            :placeholder="hasPin ? 'Your PIN' : 'Choose a PIN (6–12 digits)'" />
        </div>
        <span v-else />
        <div class="flex gap-2">
          <UButton color="neutral" variant="ghost" @click="open = false">Cancel</UButton>
          <UButton @click="apply">Apply</UButton>
        </div>
      </div>
    </template>
  </UModal>
</template>
