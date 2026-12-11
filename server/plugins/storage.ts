import { join } from 'node:path'
import fsDriver from 'unstorage/drivers/fs'
import netlifyBlobsDriver from 'unstorage/drivers/netlify-blobs'

export default defineNitroPlugin(() => {
  const storage = useStorage()
  if (useRuntimeConfig().fileStorage === 'netlify-blobs') {
    storage.mount('files', netlifyBlobsDriver({ name: 'team-pasign-files' }))
  } else {
    storage.mount('files', fsDriver({ base: join(dataDir(), 'files') }))
  }
})
