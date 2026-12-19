// Root manual mock: Jest uses it for every test that imports 'sonner' (no jest.mock call needed).
// Why (US053): the real package injects a ~15 KB <style> tag into the jsdom page on import, and
// Testing Library's getByRole(..., { name }) then spends most of its CPU in jsdom getComputedStyle
// matching every element against those rules. Under load that made waits time out at random.
// No test checks toast text in the page; tests that need toast calls assert on these jest.fn()s.
// Suites that call jest.mock('sonner', factory) still use their own factory.
// Every method of `toast` in the installed sonner (2.0.7). New toast methods belong here.
export const toast = Object.assign(jest.fn(), {
  success: jest.fn(),
  info: jest.fn(),
  warning: jest.fn(),
  error: jest.fn(),
  custom: jest.fn(),
  message: jest.fn(),
  promise: jest.fn(),
  dismiss: jest.fn(),
  loading: jest.fn(),
  getHistory: jest.fn(() => []),
  getToasts: jest.fn(() => []),
});

export const Toaster = () => null;
