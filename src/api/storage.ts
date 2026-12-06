function wrap(get: () => Storage) {
  return {
    getItem(k: string): string | null { try { return get().getItem(k) } catch { return null } },
    setItem(k: string, v: string) { try { get().setItem(k, v) } catch {} },
    removeItem(k: string) { try { get().removeItem(k) } catch {} },
  }
}
export const local = wrap(() => window.localStorage)
export const session = wrap(() => window.sessionStorage)
