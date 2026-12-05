// app/utils/debounce.ts

export type Debounced<Args extends unknown[]> = ((...args: Args) => void) & {
  cancel: () => void;
  /** Run the pending call now, if there is one. */
  flush: () => void;
};

export const debounce = <Args extends unknown[]>(func: (...args: Args) => void, delay: number): Debounced<Args> => {
  let timeout: ReturnType<typeof setTimeout> | undefined;
  let pendingArgs: Args | undefined;
  const run = () => {
    const args = pendingArgs;
    pendingArgs = undefined;
    timeout = undefined;
    if (args) func(...args);
  };
  const debounced = (...args: Args) => {
    clearTimeout(timeout);
    pendingArgs = args;
    timeout = setTimeout(run, delay);
  };
  debounced.cancel = () => {
    clearTimeout(timeout);
    timeout = undefined;
    pendingArgs = undefined;
  };
  debounced.flush = () => {
    clearTimeout(timeout);
    run();
  };
  return debounced;
};
