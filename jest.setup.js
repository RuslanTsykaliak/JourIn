import '@testing-library/jest-dom';

// Browser-only setup. Route handler tests opt into `@jest-environment node`, where `window` doesn't exist.
const isBrowser = typeof window !== 'undefined';

if (isBrowser) {
  // Mock localStorage
  const localStorageMock = (() => {
    let store = {};
    return {
      getItem: (key) => store[key] || null,
      setItem: (key, value) => {
        store[key] = value.toString();
      },
      removeItem: (key) => {
        delete store[key];
      },
      clear: () => {
        store = {};
      },
      // Like the browser's Storage: enumerate keys by index.
      key: (index) => Object.keys(store)[index] ?? null,
      get length() {
        return Object.keys(store).length;
      },
    };
  })();

  Object.defineProperty(window, 'localStorage', {
    value: localStorageMock,
  });

  // React 19 compatibility: Ensure DOM is properly set up
  Object.defineProperty(window, 'IS_REACT_ACT_ENVIRONMENT', {
    writable: true,
    value: true,
  });

  // Mock fetch
  beforeEach(() => {
    global.fetch = jest.fn(() =>
      Promise.resolve({
        ok: true,
        json: () => Promise.resolve({}),
      })
    );
    localStorage.clear();
  });
}
