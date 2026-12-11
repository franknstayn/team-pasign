<script setup lang="ts">
import type { PDFDocumentProxy } from 'pdfjs-dist'

const route = useRoute()
const token = route.params.token as string
const toast = useToast()
const base = `/api/sign/${token}`

const { data, refresh, error: loadError } = await useFetch<any>(base)

const pdf = shallowRef<PDFDocumentProxy>()
const pageWidth = ref(780)
onMounted(async () => {
  if (!data.value) return
  pageWidth.value = Math.min(780, window.innerWidth - 32)
  pdf.value = await loadPdf(data.value.document.status === 'completed' ? `${base}/file?which=final` : `${base}/file`)
})

// Saved signatures are locked until the signer enters their PIN on this page.
const pin = ref('')
const unlocked = ref<{ signature?: string; initials?: string }>({})
async function unlock(p: string) {
  unlocked.value = await $fetch(`${base}/saved/unlock`, { method: 'POST', body: { pin: p } })
  pin.value = p
}
const panelPin = ref('')
async function unlockFromPanel() {
  try { await unlock(panelPin.value); panelPin.value = '' } catch (e: any) { toast.add({ title: e?.data?.statusMessage || 'Could not unlock', color: 'error' }) }
}
const confirmForget = ref(false)
async function forgetSaved() {
  confirmForget.value = false
  await $fetch(`${base}/saved`, { method: 'DELETE' })
  unlocked.value = {}; pin.value = ''
  await refresh()
  toast.add({ title: 'Saved signature removed', color: 'success' })
}
const timeZone = import.meta.client ? Intl.DateTimeFormat().resolvedOptions().timeZone : 'UTC'

const canSign = computed(() => data.value?.document.status === 'sent' && !data.value?.signer.signedAt)
const remaining = computed(() => data.value?.fields.filter((f: any) => !f.filled).length ?? 0)
const pages = computed(() => Array.from({ length: data.value?.document.pageCount ?? 0 }, (_, i) => i + 1))

// Filling
const capture = reactive({ open: false, kind: 'signature' as 'signature' | 'initials', field: null as any, panel: false })
const textModal = reactive({ open: false, value: '', field: null as any })

async function post(field: any, body: Record<string, unknown>) {
  try {
    await $fetch(`${base}/fields/${field.id}`, { method: 'POST', body })
    await refresh()
    return true
  } catch (e: any) {
    toast.add({ title: e?.data?.statusMessage || 'Could not save', color: 'error' })
    return false
  }
}
function openField(f: any) {
  if (!canSign.value) return
  if (f.type === 'signature' || f.type === 'initials') Object.assign(capture, { open: true, kind: f.type, field: f, panel: false })
  else if (f.type === 'date') post(f, { timeZone })
  else Object.assign(textModal, { open: true, value: f.value ?? '', field: f })
}
function rememberSaved(p: { value?: string; save: boolean; pin?: string }, kind: 'signature' | 'initials') {
  if (p.save && p.value && p.pin) { pin.value = p.pin; unlocked.value = { ...unlocked.value, [kind]: p.value } }
}
async function onCapture(p: { value?: string; useSaved?: boolean; save: boolean; pin?: string }) {
  if (capture.panel) {
    if (!p.value) { capture.open = false; return }
    try {
      await $fetch(`${base}/saved`, { method: 'PUT', body: { kind: capture.kind, png: p.value, pin: p.pin } })
      rememberSaved(p, capture.kind)
      await refresh(); capture.open = false
      toast.add({ title: `Saved ${capture.kind}`, color: 'success' })
    } catch (e: any) { toast.add({ title: e?.data?.statusMessage || 'Could not save', color: 'error' }) }
    return
  }
  const body = p.useSaved ? { useSaved: true, pin: pin.value } : p
  if (await post(capture.field, body)) { rememberSaved(p, capture.kind); capture.open = false }
}
async function applyText() {
  if (await post(textModal.field, { value: textModal.value })) textModal.open = false
}
async function useSavedEverywhere(kind: 'signature' | 'initials') {
  for (const f of data.value.fields.filter((f: any) => f.type === kind && !f.filled)) {
    if (!(await post(f, { useSaved: true, pin: pin.value }))) break
  }
}

const allOthersSigned = computed(() => !!data.value?.others.every((o: any) => o.signed_at))
const finishing = ref(false)
async function finish() {
  finishing.value = true
  try {
    const res = await $fetch<{ completed: boolean }>(`${base}/finish`, { method: 'POST' })
    await refresh()
    if (res.completed) pdf.value = await loadPdf(`${base}/file?which=final`)
  } catch (e: any) {
    toast.add({ title: e?.data?.statusMessage || 'Could not finish', color: 'error' })
  } finally { finishing.value = false }
}
const styleOf = (vp: any, f: any) => Object.fromEntries(Object.entries(pdfToView(vp, f)).map(([k, v]) => [k, `${v}px`]))
</script>

<template>
  <div v-if="loadError" class="min-h-screen grid place-items-center p-6 text-center">
    <div>
      <UIcon name="i-lucide-link-2-off" class="size-10 text-muted" />
      <p class="mt-2 font-medium">{{ (loadError.data as any)?.statusMessage || 'This signing link is not valid.' }}</p>
      <p class="text-sm text-muted">Ask the sender for a new link.</p>
    </div>
  </div>
  <div v-else-if="data" class="min-h-screen bg-elevated/40">
    <header class="sticky top-0 z-10 bg-default/90 backdrop-blur border-b border-default">
      <div class="max-w-5xl mx-auto px-4 py-3 flex flex-wrap items-center gap-3">
        <div class="flex-1 min-w-0">
          <div class="font-semibold truncate">{{ data.document.title }}</div>
          <div class="text-xs text-muted">Signing as {{ data.signer.name }} ({{ data.signer.email }})</div>
        </div>
        <template v-if="canSign">
          <span class="text-sm text-muted">{{ remaining ? `${remaining} field(s) left` : 'All fields filled' }}</span>
          <UButton icon="i-lucide-check" :disabled="remaining > 0" :loading="finishing" @click="finish">Finish signing</UButton>
        </template>
        <UButton v-else-if="data.document.status === 'completed'" :href="`${base}/file?which=final&download=1`" external icon="i-lucide-download">Download signed PDF</UButton>
      </div>
    </header>

    <div class="max-w-5xl mx-auto p-4 grid lg:grid-cols-[1fr_240px] gap-6">
      <main class="space-y-6 min-w-0 overflow-x-auto">
        <UAlert v-if="data.signer.signedAt && data.document.status !== 'completed' && !allOthersSigned" color="success" variant="subtle" icon="i-lucide-check-circle"
          title="You're done" :description="`Waiting for ${data.others.filter((o: any) => !o.signed_at).map((o: any) => o.name).join(', ')} to sign. Open this link again later to download the signed copy.`" />
        <UAlert v-if="data.signer.signedAt && data.document.status !== 'completed' && allOthersSigned" color="warning" variant="subtle" icon="i-lucide-loader"
          title="Everyone has signed" description="The signed PDF is still being prepared, or the last attempt failed."
          :actions="[{ label: 'Generate signed PDF', loading: finishing, onClick: finish }]" />
        <UAlert v-if="data.document.status === 'completed'" color="success" variant="subtle" icon="i-lucide-badge-check" title="Everyone has signed" description="The signed PDF, with an audit trail page at the end, is ready to download." />

        <div v-if="!pdf" class="text-center text-muted py-20">Loading PDF…</div>
        <template v-else>
          <div v-for="p in pages" :key="p">
            <PdfPage :pdf="pdf" :page-number="p" :width="pageWidth">
              <template v-if="data.document.status !== 'completed'" #default="{ viewport }">
                <button
                  v-for="f in data.fields.filter((f: any) => f.page === p)" :key="f.id"
                  class="absolute rounded-sm flex items-center justify-center text-xs font-medium transition disabled:cursor-default"
                  :class="f.filled ? 'ring-1 ring-primary/30 hover:ring-primary disabled:hover:ring-primary/30' : 'border-2 border-dashed border-primary bg-primary/10 text-primary hover:bg-primary/20 animate-pulse'"
                  :style="styleOf(viewport, f)" :disabled="!canSign" @click="openField(f)"
                >
                  <img v-if="f.filled && (f.type === 'signature' || f.type === 'initials')" :src="f.value" class="max-w-full max-h-full object-contain" alt="">
                  <span v-else-if="f.filled" class="truncate px-1 text-gray-900">{{ f.value }}</span>
                  <span v-else class="truncate px-1">{{ { signature: 'Sign here', initials: 'Initials', date: 'Add date', text: 'Add text' }[f.type as string] }}</span>
                </button>
              </template>
            </PdfPage>
          </div>
        </template>
      </main>

      <!-- My signature panel -->
      <aside v-if="canSign" class="space-y-4 lg:sticky lg:top-20 self-start">
        <form v-if="data.hasPin && !pin" class="rounded-md border border-default p-3 space-y-2" @submit.prevent="unlockFromPanel">
          <div class="text-sm font-semibold flex items-center gap-1"><UIcon name="i-lucide-lock" /> Saved signature locked</div>
          <div class="flex gap-2">
            <UInput v-model="panelPin" type="password" inputmode="numeric" autocomplete="off" placeholder="PIN" size="sm" class="flex-1" />
            <UButton type="submit" size="sm">Unlock</UButton>
          </div>
          <UButton size="xs" variant="link" color="neutral" class="px-0" @click="confirmForget = true">Forgot PIN? Remove saved signature</UButton>
        </form>
        <UCard v-for="kind in (['signature', 'initials'] as const)" :key="kind" :ui="{ body: 'p-3 sm:p-3' }">
          <div class="text-sm font-semibold capitalize mb-2">My {{ kind }}</div>
          <div class="rounded-md border border-default bg-white h-16 flex items-center justify-center">
            <img v-if="unlocked[kind]" :src="unlocked[kind]" class="max-h-14" :alt="`Saved ${kind}`">
            <span v-else-if="data.saved[kind]" class="text-xs text-gray-500 flex items-center gap-1"><UIcon name="i-lucide-lock" /> Saved, locked</span>
            <span v-else class="text-xs text-gray-500">Not saved yet</span>
          </div>
          <div class="flex gap-2 mt-2">
            <UButton size="xs" variant="outline" class="flex-1 justify-center" :disabled="data.hasPin && !pin"
              @click="Object.assign(capture, { open: true, kind, field: null, panel: true })">
              {{ data.saved[kind] ? 'Replace' : 'Add' }}
            </UButton>
            <UButton v-if="unlocked[kind] && data.fields.some((f: any) => f.type === kind && !f.filled)" size="xs" class="flex-1 justify-center" @click="useSavedEverywhere(kind)">Use on all</UButton>
          </div>
        </UCard>
      </aside>
    </div>

    <SignatureCapture
      v-model:open="capture.open" :kind="capture.kind" :signer-name="data.signer.name"
      :has-saved="data.saved[capture.kind]" :saved="unlocked[capture.kind]" :has-pin="data.hasPin" :known-pin="pin"
      :save-only="capture.panel" :unlock="unlock" @apply="onCapture"
    />
    <UModal v-model:open="confirmForget" title="Remove your saved signature?" description="Your saved signature, initials and PIN are deleted. You can save new ones with a new PIN.">
      <template #footer>
        <div class="flex justify-end gap-2 w-full">
          <UButton variant="ghost" color="neutral" @click="confirmForget = false">Cancel</UButton>
          <UButton color="error" @click="forgetSaved">Remove</UButton>
        </div>
      </template>
    </UModal>
    <UModal v-model:open="textModal.open" title="Enter text">
      <template #body>
        <UInput v-model="textModal.value" class="w-full" maxlength="200" autofocus @keydown.enter="applyText" />
      </template>
      <template #footer>
        <div class="flex justify-end gap-2 w-full">
          <UButton variant="ghost" color="neutral" @click="textModal.open = false">Cancel</UButton>
          <UButton @click="applyText">Apply</UButton>
        </div>
      </template>
    </UModal>
  </div>
</template>
