// app/utils/debounce.ts

export type Debounced<Args extends unknown[]> = ((...args: Args) => void) & { cancel: () => void };

export const debounce = <Args extends unknown[]>(func: (...args: Args) => void, delay: number): Debounced<Args> => {
  let timeout: ReturnType<typeof setTimeout> | undefined;
  const debounced = (...args: Args) => {
    clearTimeout(timeout);
    timeout = setTimeout(() => func(...args), delay);
  };
  debounced.cancel = () => clearTimeout(timeout);
  return debounced;
};
