// US052: Count visitors with Vercel Web Analytics (page visits only).
import React from 'react';
import { render } from '@testing-library/react';
import { Analytics } from '@vercel/analytics/next';
import RootLayout from '@/app/layout';

// The Analytics component reads the route from the App Router. There is no router in Jest.
jest.mock('next/navigation', () => ({
  useParams: () => ({}),
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => '/',
}));

type AnyElement = React.ReactElement<{ children?: React.ReactNode } & Record<string, unknown>>;

function findAll(node: React.ReactNode, match: (el: AnyElement) => boolean): AnyElement[] {
  const found: AnyElement[] = [];
  React.Children.forEach(node, (child) => {
    if (!React.isValidElement(child)) return;
    const el = child as AnyElement;
    if (match(el)) found.push(el);
    found.push(...findAll(el.props.children, match));
  });
  return found;
}

describe('US052: visitor analytics', () => {
  afterEach(() => {
    document.head.querySelectorAll('script').forEach((s) => s.remove());
    delete (window as unknown as Record<string, unknown>).va;
    delete (window as unknown as Record<string, unknown>).vaq;
    delete (window as unknown as Record<string, unknown>).vam;
  });

  it('The page loads the analytics component', () => {
    const tree = RootLayout({ children: <main>page</main> });

    const bodies = findAll(tree, (el) => el.type === 'body');
    expect(bodies).toHaveLength(1);

    // Exactly once, inside <body>, so every page of the app is counted.
    const inBody = findAll(bodies[0].props.children, (el) => el.type === Analytics);
    expect(inBody).toHaveLength(1);
    expect(findAll(tree, (el) => el.type === Analytics)).toHaveLength(1);

    // Page visits only: no beforeSend, no custom endpoint, no extra data.
    expect(inBody[0].props).toEqual({});
  });

  it('No analytics data is sent from tests or development', () => {
    const fetchSpy = jest.fn();
    const beaconSpy = jest.fn();
    const originalFetch = (global as { fetch?: unknown }).fetch;
    (global as { fetch?: unknown }).fetch = fetchSpy;
    Object.defineProperty(navigator, 'sendBeacon', { value: beaconSpy, configurable: true });

    try {
      expect(process.env.NODE_ENV).toBe('test');
      render(<Analytics />);

      // The package treats NODE_ENV=test as development mode.
      expect((window as unknown as { vam?: string }).vam).toBe('development');

      // It only adds the debug script (logs to the console, sends nothing),
      // never the production collector script.
      const scripts = Array.from(document.head.querySelectorAll('script'));
      expect(scripts).toHaveLength(1);
      expect(scripts[0].getAttribute('src')).toBe('https://va.vercel-scripts.com/v1/script.debug.js');
      expect(scripts.some((s) => (s.getAttribute('src') ?? '').includes('/_vercel/insights'))).toBe(false);

      // Nothing leaves the page from the component itself.
      expect(fetchSpy).not.toHaveBeenCalled();
      expect(beaconSpy).not.toHaveBeenCalled();
    } finally {
      (global as { fetch?: unknown }).fetch = originalFetch;
    }
  });
});
