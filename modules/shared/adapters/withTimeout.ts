/**
 * Runs `request` for at most `ms`, reading the reply included. After that it rejects with `timeoutError()`
 * and aborts the signal.
 */
export async function withTimeout<T>(
  ms: number,
  request: (signal: AbortSignal) => Promise<T>,
  timeoutError: () => Error
): Promise<T> {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      reject(timeoutError());
      controller.abort();
    }, ms);
  });
  try {
    return await Promise.race([request(controller.signal), timeout]);
  } finally {
    clearTimeout(timer);
  }
}
