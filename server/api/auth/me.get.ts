export default defineEventHandler(event => ({ admin: verifySession(getCookie(event, 'admin_session')) }))
