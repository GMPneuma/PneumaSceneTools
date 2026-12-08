// Coalesce scroll and drag events before writing a user's view to the server.
export function viewPreference<T>(save: (value: T) => Promise<unknown>) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let pending: T | undefined;
  let writing = Promise.resolve();
  function flush(): Promise<void> {
    clearTimeout(timer);
    if (pending === undefined) return writing;
    const value = pending;
    pending = undefined;
    writing = writing.catch(() => {}).then(async () => { await save(value); });
    return writing;
  }
  return {
    update(value: T) {
      pending = value;
      clearTimeout(timer);
      timer = setTimeout(() => { void flush().catch(console.error); }, 400);
    },
    flush,
  };
}
