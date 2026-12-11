export default defineNuxtRouteMiddleware(async (to) => {
  const { admin } = await $fetch('/api/auth/me', { headers: useRequestHeaders(['cookie']) })
  if (!admin) return navigateTo({ path: '/login', query: { next: to.fullPath } })
})
