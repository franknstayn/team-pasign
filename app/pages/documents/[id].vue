<script setup lang="ts">
import type { PDFDocumentProxy, PageViewport } from 'pdfjs-dist'

definePageMeta({ middleware: 'admin' })
const route = useRoute()
const id = route.params.id as string
const toast = useToast()

const { data: doc, refresh } = await useFetch<any>(`/api/documents/${id}`, { headers: useRequestHeaders(['cookie']) })
if (!doc.value) throw createError({ statusCode: 404, statusMessage: 'Document not found' })

interface LocalField { key: number; signerIndex: number; page: number; x: number; y: number; w: number; h: number; type: string; filled?: boolean }
const signers = ref<{ name: string; email: string; id?: string; signed_at?: string }[]>([])
const fields = ref<LocalField[]>([])
let keySeq = 1
function loadFromServer() {
  signers.value = doc.value.signers.map((s: any) => ({ ...s }))
  fields.value = doc.value.fields.map((f: any) => ({
    key: keySeq++, signerIndex: doc.value.signers.findIndex((s: any) => s.id === f.signer_id),
    page: f.page, x: f.x, y: f.y, w: f.w, h: f.h, type: f.type, filled: !!f.filled
  }))
}
loadFromServer()

const editable = computed(() => doc.value.status === 'draft')
const dirty = ref(false)
watch([signers, fields], () => { if (editable.value) dirty.value = true }, { deep: true })
nextTick(() => { dirty.value = false })
onBeforeRouteLeave(() => {
  if (dirty.value && editable.value && !window.confirm('You have unsaved signers or fields. Leave without saving?')) return false
})

// PDF
const pdf = shallowRef<PDFDocumentProxy>()
const pageWidth = ref(780)
onMounted(async () => {
  pageWidth.value = Math.min(780, window.innerWidth - 48)
  pdf.value = await loadPdf(`/api/documents/${id}/file`)
})

// Toolbar
const activeSigner = ref(0)
const activeType = ref<string>('signature')
const newSigner = reactive({ name: '', email: '' })
function addSigner() {
  if (!newSigner.name.trim() || !newSigner.email.trim()) return
  signers.value.push({ name: newSigner.name.trim(), email: newSigner.email.trim() })
  activeSigner.value = signers.value.length - 1
  newSigner.name = ''; newSigner.email = ''
}
function removeSigner(i: number) {
  fields.value = fields.value.filter(f => f.signerIndex !== i).map(f => ({ ...f, signerIndex: f.signerIndex > i ? f.signerIndex - 1 : f.signerIndex }))
  signers.value.splice(i, 1)
  activeSigner.value = Math.max(0, Math.min(activeSigner.value, signers.value.length - 1))
}
const signerItems = computed(() => signers.value.map((s, i) => ({ label: `${s.name} <${s.email}>`, value: i })))
const color = (i: number) => SIGNER_COLORS[i % SIGNER_COLORS.length]

// Placing fields
function placeField(e: MouseEvent, page: number, vp: PageViewport) {
  if (!editable.value || (e.target as HTMLElement).closest('[data-field]')) return
  if (!signers.value.length) { toast.add({ title: 'Add a signer first', color: 'warning' }); return }
  const box = (e.currentTarget as HTMLElement).getBoundingClientRect()
  const t = FIELD_TYPES.find(t => t.value === activeType.value)!
  const width = t.size[0] * vp.scale, height = t.size[1] * vp.scale
  const left = Math.max(0, Math.min(e.clientX - box.left - width / 2, vp.width - width))
  const top = Math.max(0, Math.min(e.clientY - box.top - height / 2, vp.height - height))
  fields.value.push({ key: keySeq++, signerIndex: activeSigner.value, page, type: t.value, ...viewToPdf(vp, { left, top, width, height }) })
}

// Drag / resize in screen space, stored back as PDF rects
function startDrag(e: PointerEvent, f: LocalField, vp: PageViewport, mode: 'move' | 'resize') {
  if (!editable.value) return
  e.preventDefault(); e.stopPropagation()
  const start = pdfToView(vp, f)
  const sx = e.clientX, sy = e.clientY
  const move = (ev: PointerEvent) => {
    const dx = ev.clientX - sx, dy = ev.clientY - sy
    let r = { ...start }
    if (mode === 'move') {
      r.left = Math.max(0, Math.min(start.left + dx, vp.width - start.width))
      r.top = Math.max(0, Math.min(start.top + dy, vp.height - start.height))
    } else {
      r.width = Math.max(24, Math.min(start.width + dx, vp.width - start.left))
      r.height = Math.max(14, Math.min(start.height + dy, vp.height - start.top))
    }
    Object.assign(f, viewToPdf(vp, r))
  }
  const up = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up) }
  window.addEventListener('pointermove', move)
  window.addEventListener('pointerup', up)
}
function removeField(f: LocalField) { fields.value = fields.value.filter(x => x !== f) }

// Save / send
const saving = ref(false)
async function save(quiet = false) {
  saving.value = true
  try {
    await $fetch(`/api/documents/${id}/setup`, {
      method: 'PUT',
      body: { signers: signers.value.map(s => ({ name: s.name, email: s.email })), fields: fields.value.map(({ key, filled, ...f }) => f) }
    })
    await refresh(); loadFromServer(); await nextTick(); dirty.value = false
    if (!quiet) toast.add({ title: 'Saved', color: 'success' })
    return true
  } catch (e: any) {
    toast.add({ title: e?.data?.statusMessage || 'Save failed', color: 'error' })
    return false
  } finally { saving.value = false }
}

const links = ref<{ name: string; email: string; url: string; signerId: string }[]>([])
const confirmSend = ref(false)
async function send() {
  confirmSend.value = false
  if (!(await save(true))) return
  try {
    const res = await $fetch<{ links: typeof links.value }>(`/api/documents/${id}/send`, { method: 'POST' })
    links.value = res.links
    await refresh(); loadFromServer()
  } catch (e: any) {
    toast.add({ title: e?.data?.statusMessage || 'Send failed', color: 'error' })
  }
}
async function reissue(s: any) {
  try {
    const { url } = await $fetch<{ url: string }>(`/api/documents/${id}/signers/${s.id}/link`, { method: 'POST' })
    links.value = [...links.value.filter(l => l.signerId !== s.id), { name: s.name, email: s.email, url, signerId: s.id }]
    await refresh()
  } catch (e: any) { toast.add({ title: e?.data?.statusMessage || 'Failed', color: 'error' }) }
}
async function copy(url: string) {
  await navigator.clipboard.writeText(url)
  toast.add({ title: 'Link copied', color: 'success' })
}
const needsFinalize = computed(() => ['sent', 'finalizing'].includes(doc.value.status) && doc.value.signers.length > 0 && doc.value.signers.every((s: any) => s.signed_at))
const finalizing = ref(false)
async function retryFinalize() {
  finalizing.value = true
  try {
    await $fetch(`/api/documents/${id}/finalize`, { method: 'POST' })
    await refresh(); loadFromServer()
    toast.add({ title: 'Signed PDF created', color: 'success' })
  } catch (e: any) {
    toast.add({ title: e?.data?.statusMessage || 'Could not create the signed PDF', color: 'error' })
  } finally { finalizing.value = false }
}
const confirmDelete = ref(false)
async function del() {
  await $fetch(`/api/documents/${id}`, { method: 'DELETE' })
  await navigateTo('/')
}
const statusColor = { draft: 'neutral', sent: 'warning', finalizing: 'info', completed: 'success' } as const
const pages = computed(() => Array.from({ length: doc.value.page_count }, (_, i) => i + 1))
</script>

<template>
  <div class="flex flex-col lg:flex-row min-h-screen">
    <!-- Sidebar -->
    <aside class="lg:w-96 shrink-0 border-b lg:border-b-0 lg:border-r border-default p-5 space-y-6 lg:h-screen lg:sticky lg:top-0 overflow-y-auto">
      <div>
        <UButton to="/" variant="link" color="neutral" icon="i-lucide-arrow-left" class="px-0">All documents</UButton>
        <h1 class="text-lg font-semibold mt-1 break-words">{{ doc.title }}</h1>
        <div class="flex items-center gap-2 mt-1 text-xs text-muted">
          <UBadge :color="statusColor[doc.status as keyof typeof statusColor]" variant="subtle" class="capitalize">{{ doc.status }}</UBadge>
          {{ doc.page_count }} page(s)
        </div>
      </div>

      <!-- Signers -->
      <section class="space-y-2">
        <h2 class="text-sm font-semibold">Signers</h2>
        <div v-for="(s, i) in signers" :key="i" class="flex items-center gap-2 text-sm rounded-md p-2 border border-default" :class="editable && activeSigner === i ? 'bg-elevated' : ''" @click="activeSigner = i">
          <span class="size-3 rounded-full shrink-0" :style="{ background: color(i) }" />
          <div class="flex-1 min-w-0">
            <div class="truncate font-medium">{{ s.name }}</div>
            <div class="truncate text-xs text-muted">{{ s.email }}</div>
          </div>
          <UBadge v-if="s.signed_at" color="success" variant="subtle" size="sm">Signed</UBadge>
          <UButton v-else-if="doc.status === 'sent'" size="xs" variant="ghost" icon="i-lucide-link" title="New signing link" @click.stop="reissue(s)" />
          <UButton v-if="editable" size="xs" variant="ghost" color="error" icon="i-lucide-x" @click.stop="removeSigner(i)" />
        </div>
        <form v-if="editable" class="space-y-2 pt-1" @submit.prevent="addSigner">
          <UInput v-model="newSigner.name" placeholder="Name" class="w-full" size="sm" />
          <UInput v-model="newSigner.email" placeholder="Email" type="email" class="w-full" size="sm" />
          <UButton type="submit" size="sm" variant="soft" icon="i-lucide-user-plus" block>Add signer</UButton>
        </form>
      </section>

      <!-- Field palette -->
      <section v-if="editable" class="space-y-2">
        <h2 class="text-sm font-semibold">Place fields</h2>
        <USelect v-if="signers.length" v-model="activeSigner" :items="signerItems" class="w-full" size="sm" />
        <div class="grid grid-cols-2 gap-2">
          <UButton v-for="t in FIELD_TYPES" :key="t.value" size="sm" :variant="activeType === t.value ? 'solid' : 'outline'" @click="activeType = t.value">{{ t.label }}</UButton>
        </div>
        <p class="text-xs text-muted">Click on the page to drop a field for the selected signer. Drag to move, drag the corner to resize.</p>
      </section>

      <section v-if="editable" class="flex gap-2">
        <UButton variant="outline" :loading="saving" :disabled="!dirty" @click="save()">Save draft</UButton>
        <UButton icon="i-lucide-send" class="flex-1 justify-center" @click="confirmSend = true">Lock &amp; get links</UButton>
      </section>

      <!-- Links -->
      <section v-if="links.length" class="space-y-2">
        <h2 class="text-sm font-semibold">Signing links</h2>
        <p class="text-xs text-muted">Share each link only with that person. Links are shown once; use the link button next to a signer to issue a new one.</p>
        <div v-for="l in links" :key="l.signerId" class="rounded-md border border-default p-2 text-xs space-y-1">
          <div class="font-medium">{{ l.name }}</div>
          <div class="flex gap-1">
            <UInput :model-value="l.url" readonly size="xs" class="flex-1" />
            <UButton size="xs" icon="i-lucide-copy" @click="copy(l.url)" />
          </div>
        </div>
      </section>

      <!-- Downloads -->
      <section class="space-y-2">
        <UAlert v-if="needsFinalize" color="warning" variant="subtle" title="Everyone has signed" description="The signed PDF hasn't been created yet."
          :actions="[{ label: 'Create signed PDF', loading: finalizing, onClick: retryFinalize }]" />
        <UButton v-if="doc.status === 'completed'" :href="`/api/documents/${id}/file?which=final&download=1`" external icon="i-lucide-download" block>Download signed PDF</UButton>
        <UButton :href="`/api/documents/${id}/file?download=1`" external variant="outline" color="neutral" icon="i-lucide-file-down" block>Download original</UButton>
        <div v-if="doc.final_sha256" class="text-[11px] text-muted break-all">Signed SHA-256: {{ doc.final_sha256 }}</div>
        <div class="text-[11px] text-muted break-all">Original SHA-256: {{ doc.original_sha256 }}</div>
      </section>

      <!-- Activity -->
      <section v-if="doc.events?.length" class="space-y-1">
        <h2 class="text-sm font-semibold">Activity</h2>
        <div v-for="(ev, i) in doc.events" :key="i" class="text-xs text-muted">
          <span class="capitalize text-default">{{ ev.type.replace('_', ' ') }}</span><template v-if="ev.who"> · {{ ev.who }}</template> · {{ new Date(ev.at).toLocaleString() }}
        </div>
      </section>

      <UButton variant="ghost" color="error" icon="i-lucide-trash-2" size="sm" @click="confirmDelete = true">Delete document</UButton>
    </aside>

    <!-- Pages -->
    <main class="flex-1 bg-elevated/40 p-6 space-y-6 overflow-x-auto">
      <div v-if="!pdf" class="text-center text-muted py-20">Loading PDF…</div>
      <template v-else>
        <div v-for="p in pages" :key="p">
          <div class="text-xs text-muted text-center mb-1">Page {{ p }}</div>
          <PdfPage :pdf="pdf" :page-number="p" :width="pageWidth">
            <template #default="{ viewport }">
              <div class="absolute inset-0" :class="editable ? 'cursor-crosshair' : ''" @click="placeField($event, p, viewport)">
                <div
                  v-for="f in fields.filter(f => f.page === p)" :key="f.key" data-field
                  class="absolute rounded-sm border-2 text-[11px] font-medium flex items-center justify-center select-none group"
                  :class="editable ? 'cursor-move' : ''"
                  :style="{ ...Object.fromEntries(Object.entries(pdfToView(viewport, f)).map(([k, v]) => [k, `${v}px`])), borderColor: color(f.signerIndex), background: `${color(f.signerIndex)}22`, color: color(f.signerIndex) }"
                  @pointerdown="startDrag($event, f, viewport, 'move')"
                >
                  <span class="truncate px-1">{{ FIELD_TYPES.find(t => t.value === f.type)?.label }} · {{ signers[f.signerIndex]?.name }}</span>
                  <UIcon v-if="f.filled" name="i-lucide-check" class="ml-1" />
                  <template v-if="editable">
                    <button class="absolute -top-2 -right-2 size-4 rounded-full bg-error text-white text-[10px] leading-none hidden group-hover:block" @pointerdown.stop @click.stop="removeField(f)">×</button>
                    <span class="absolute -bottom-1 -right-1 size-3 rounded-sm cursor-se-resize" :style="{ background: color(f.signerIndex) }" @pointerdown="startDrag($event, f, viewport, 'resize')" />
                  </template>
                </div>
              </div>
            </template>
          </PdfPage>
        </div>
      </template>
    </main>

    <UModal v-model:open="confirmSend" title="Lock document and create links?" description="Fields can't be changed after this. Each signer gets their own link to share with them.">
      <template #footer>
        <div class="flex justify-end gap-2 w-full">
          <UButton variant="ghost" color="neutral" @click="confirmSend = false">Cancel</UButton>
          <UButton icon="i-lucide-send" @click="send">Lock &amp; create links</UButton>
        </div>
      </template>
    </UModal>
    <UModal v-model:open="confirmDelete" title="Delete this document?" description="The original and signed PDFs and all signing links are deleted. This can't be undone.">
      <template #footer>
        <div class="flex justify-end gap-2 w-full">
          <UButton variant="ghost" color="neutral" @click="confirmDelete = false">Cancel</UButton>
          <UButton color="error" @click="del">Delete</UButton>
        </div>
      </template>
    </UModal>
  </div>
</template>
