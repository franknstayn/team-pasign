<script setup lang="ts">
definePageMeta({ middleware: 'admin' })
const toast = useToast()
const { data: docs, refresh } = await useFetch('/api/documents', { headers: useRequestHeaders(['cookie']) })

const file = ref<File | null>(null)
const title = ref('')
const uploading = ref(false)
const maxMb = Number(useRuntimeConfig().public.maxUploadMb) || 25
function onFile(e: Event) {
  file.value = (e.target as HTMLInputElement).files?.[0] ?? null
  if (file.value && file.value.size > maxMb * 1024 * 1024) {
    toast.add({ title: `PDF is too large (max ${maxMb} MB)`, color: 'error' })
    file.value = null
    ;(e.target as HTMLInputElement).value = ''
    return
  }
  if (file.value && !title.value) title.value = file.value.name.replace(/\.pdf$/i, '')
}
async function upload() {
  if (!file.value) return
  uploading.value = true
  try {
    const fd = new FormData()
    fd.append('file', file.value)
    fd.append('title', title.value)
    const { id } = await $fetch<{ id: string }>('/api/documents', { method: 'POST', body: fd })
    await navigateTo(`/documents/${id}`)
  } catch (e: any) {
    toast.add({ title: e?.data?.statusMessage || 'Upload failed', color: 'error' })
  } finally { uploading.value = false }
}
async function logout() {
  await $fetch('/api/auth/logout', { method: 'POST' })
  await navigateTo('/login')
}
const statusColor = { draft: 'neutral', sent: 'warning', finalizing: 'info', completed: 'success' } as const
</script>

<template>
  <div class="max-w-5xl mx-auto p-6 space-y-6">
    <header class="flex items-center justify-between">
      <h1 class="text-xl font-semibold flex items-center gap-2"><UIcon name="i-lucide-file-signature" class="text-primary" /> Team PaSign</h1>
      <UButton variant="ghost" color="neutral" icon="i-lucide-log-out" @click="logout">Log out</UButton>
    </header>

    <UCard>
      <form class="flex flex-wrap items-end gap-3" @submit.prevent="upload">
        <UFormField label="PDF" :hint="`max ${maxMb} MB`" class="flex-1 min-w-60">
          <input type="file" accept="application/pdf" class="block w-full text-sm file:mr-3 file:rounded-md file:border-0 file:bg-primary file:px-3 file:py-1.5 file:text-white" @change="onFile">
        </UFormField>
        <UFormField label="Title" class="flex-1 min-w-60">
          <UInput v-model="title" class="w-full" />
        </UFormField>
        <UButton type="submit" icon="i-lucide-upload" :loading="uploading" :disabled="!file">Upload</UButton>
      </form>
    </UCard>

    <UCard :ui="{ body: 'p-0 sm:p-0' }">
      <div v-if="!docs?.length" class="p-8 text-center text-muted">No documents yet. Upload a PDF to start.</div>
      <ul v-else class="divide-y divide-default">
        <li v-for="d in docs" :key="d.id">
          <NuxtLink :to="`/documents/${d.id}`" class="flex items-center gap-4 px-4 py-3 hover:bg-elevated/50">
            <UIcon name="i-lucide-file-text" class="size-5 text-muted" />
            <div class="flex-1 min-w-0">
              <div class="font-medium truncate">{{ d.title }}</div>
              <div class="text-xs text-muted">
                {{ d.page_count }} page(s) · {{ new Date(d.created_at).toLocaleString() }}
                <template v-if="d.signers.length"> · {{ d.signers.filter((s: any) => s.signed_at).length }}/{{ d.signers.length }} signed</template>
              </div>
            </div>
            <div class="flex -space-x-1">
              <UTooltip v-for="s in d.signers" :key="s.id" :text="`${s.name}${s.signed_at ? ' (signed)' : ''}`">
                <UAvatar :alt="s.name" size="xs" :class="s.signed_at ? 'ring-2 ring-success' : 'ring-2 ring-default'" />
              </UTooltip>
            </div>
            <UBadge :color="statusColor[d.status as keyof typeof statusColor]" variant="subtle" class="capitalize">{{ d.status }}</UBadge>
          </NuxtLink>
        </li>
      </ul>
    </UCard>
  </div>
</template>
