/** The two calls this file needs from a key-value store. */
type Store = {
  getItem: (key: string) => Promise<string | null>
  setItem: (key: string, value: string) => Promise<void>
  removeItem: (key: string) => Promise<void>
}

/** Safely under the ~2 KB that a phone's secure store accepts per item. */
const CHUNK = 1800

/** Chunks are cut by length, so keep every character one byte (JSON escape). */
const toAscii = (json: string) =>
  json.replace(
    /[^\x20-\x7e]/g,
    (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, "0")}`
  )

/**
 * Keeps the Supabase session (JSON) in the phone's encrypted store. A session
 * is bigger than one item may be, so it is split into parts:
 * `<key>` holds `<set>.<parts>`, and `<key>.<set>.<n>` hold the text. A new
 * session is written to the other set first, so a crash never mixes the two.
 *
 * `legacy` is the old unencrypted store: a session found there is moved over,
 * so people who are already signed in stay signed in.
 */
export function createSecureSessionStorage(secure: Store, legacy: Store) {
  let queue: Promise<unknown> = Promise.resolve()
  const inOrder = <T>(job: () => Promise<T>): Promise<T> => {
    const run = queue.then(job, job)
    queue = run.catch(() => undefined)
    return run
  }

  const readHead = async (key: string) => {
    const match = /^([01])\.(\d+)$/.exec((await secure.getItem(key)) ?? "")
    return match ? { set: Number(match[1]), parts: Number(match[2]) } : null
  }
  const removeParts = async (key: string, set: number, parts: number) => {
    for (let n = 0; n < parts; n++)
      await secure.removeItem(`${key}.${set}.${n}`)
  }

  const write = async (key: string, value: string) => {
    const old = await readHead(key)
    const set = old?.set === 0 ? 1 : 0
    const text = toAscii(value)
    const parts = Math.ceil(text.length / CHUNK)
    for (let n = 0; n < parts; n++) {
      await secure.setItem(
        `${key}.${set}.${n}`,
        text.slice(n * CHUNK, (n + 1) * CHUNK)
      )
    }
    await secure.setItem(key, `${set}.${parts}`)
    if (old) await removeParts(key, old.set, old.parts)
  }

  const read = async (key: string) => {
    const head = await readHead(key)
    if (head) {
      let text = ""
      for (let n = 0; n < head.parts; n++) {
        const part = await secure.getItem(`${key}.${head.set}.${n}`)
        if (part === null) return null
        text += part
      }
      return text
    }
    const old = await legacy.getItem(key)
    if (old !== null) {
      await write(key, old)
      await legacy.removeItem(key)
    }
    return old
  }

  return {
    // An unreadable store means "signed out", never a stuck loading screen.
    getItem: (key: string) =>
      inOrder(() => read(key)).catch(() => null as string | null),
    setItem: (key: string, value: string) => inOrder(() => write(key, value)),
    removeItem: (key: string) =>
      inOrder(async () => {
        const head = await readHead(key)
        await secure.removeItem(key)
        if (head) await removeParts(key, head.set, head.parts)
        await legacy.removeItem(key)
      }),
  }
}
