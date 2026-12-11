<script setup lang="ts">
const password = ref('')
const error = ref('')
const loading = ref(false)
const route = useRoute()
async function submit() {
  loading.value = true; error.value = ''
  try {
    await $fetch('/api/auth/login', { method: 'POST', body: { password: password.value } })
    await navigateTo(String(route.query.next || '/'))
  } catch (e: any) {
    error.value = e?.data?.statusMessage || 'Login failed'
  } finally { loading.value = false }
}
</script>

<template>
  <div class="min-h-screen grid place-items-center bg-elevated/40 p-4">
    <UCard class="w-full max-w-sm">
      <template #header>
        <div class="flex items-center gap-2 font-semibold"><UIcon name="i-lucide-file-signature" class="size-5 text-primary" /> Team PaSign</div>
      </template>
      <form class="space-y-4" @submit.prevent="submit">
        <UFormField label="Admin password">
          <UInput v-model="password" type="password" autofocus class="w-full" />
        </UFormField>
        <UAlert v-if="error" color="error" variant="subtle" :title="error" />
        <UButton type="submit" block :loading="loading">Sign in</UButton>
      </form>
    </UCard>
  </div>
</template>
