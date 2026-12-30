// OpenCode V2 server plugin. Only inspect local selection on first context and after compaction.
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'

export default {
  id: 'capyflow',
  async setup(ctx) {
    const seen = new Set()
    const restore = async (event) => {
      const data = await readFile(
        join(ctx.location.directory, '.capyflow', 'local', 'current.json'),
        'utf8',
      ).catch(() => '')
      if (!data) return
      let id
      try {
        id = JSON.parse(data).change
      } catch {
        return
      }
      if (!/^CF-\d{8}-[A-Z0-9]{6}$/.test(id)) return
      event.system.push({
        type: 'text',
        text: `Last saved CapyFlow reference: ${id}. It may belong to another branch. Read capyflow status --json; only its selected field identifies the current change. Never resume from this reference alone.`,
      })
    }
    await ctx.session.hook('context', async (event) => {
      if (seen.has(event.sessionID)) return
      seen.add(event.sessionID)
      await restore(event)
    })
    await ctx.session.hook('compaction', async (event) => {
      seen.delete(event.sessionID)
      await restore(event)
    })
  },
}
