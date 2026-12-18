// US052: Count visitors with Vercel Web Analytics (page visits only).
import React from 'react';
import { render } from '@testing-library/react';
import { Analytics } from '@vercel/analytics/next';
import RootLayout from '@/app/layout';
import VisitorAnalytics from '@/app/components/VisitorAnalytics';
import { stripUrlQueryAndHash } from '@/app/utils/analyticsUrl';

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

type VaWindow = { va?: unknown; vaq?: unknown[][]; vam?: string };

describe('US052: visitor analytics', () => {
  afterEach(() => {
    document.head.querySelectorAll('script').forEach((s) => s.remove());
    const w = window as unknown as VaWindow;
    delete w.va;
    delete w.vaq;
    delete w.vam;
  });

  it('The page loads the analytics component', () => {
    const tree = RootLayout({ children: <main>page</main> });

    const bodies = findAll(tree, (el) => el.type === 'body');
    expect(bodies).toHaveLength(1);

    // Exactly once, inside <body>, so every page of the app is counted.
    const inBody = findAll(bodies[0].props.children, (el) => el.type === VisitorAnalytics);
    expect(inBody).toHaveLength(1);
    expect(findAll(tree, (el) => el.type === VisitorAnalytics)).toHaveLength(1);

    // It renders Vercel's component with only the URL-stripping beforeSend, nothing else.
    const rendered = VisitorAnalytics() as AnyElement;
    expect(rendered.type).toBe(Analytics);
    expect(rendered.props).toEqual({ beforeSend: stripUrlQueryAndHash });

    // The component really registers that beforeSend with the analytics queue.
    render(<VisitorAnalytics />);
    const queue = (window as unknown as VaWindow).vaq ?? [];
    expect(queue).toContainEqual(['beforeSend', stripUrlQueryAndHash]);
  });

  it('No analytics data is sent from tests or development', () => {
    expect(process.env.NODE_ENV).toBe('test');
    render(<VisitorAnalytics />);

    // The package treats NODE_ENV=test as development mode.
    expect((window as unknown as VaWindow).vam).toBe('development');

    // It only adds the debug script (logs to the console, sends nothing),
    // never the production collector script.
    const scripts = Array.from(document.head.querySelectorAll('script'));
    expect(scripts).toHaveLength(1);
    expect(scripts[0].getAttribute('src')).toBe('https://va.vercel-scripts.com/v1/script.debug.js');
    expect(scripts.some((s) => (s.getAttribute('src') ?? '').includes('/_vercel/insights'))).toBe(false);
  });

  it('A URL with a query string reaches the event without it', () => {
    const event = { type: 'pageview' as const, url: 'https://jour-in.vercel.app/auth?token=abc#reset' };
    expect(stripUrlQueryAndHash(event)).toEqual({ type: 'pageview', url: 'https://jour-in.vercel.app/auth' });
    expect(stripUrlQueryAndHash({ type: 'pageview' as const, url: '/auth?token=abc' }).url).toBe('/auth');
  });

  it('A URL with only a hash reaches the event without it', () => {
    expect(stripUrlQueryAndHash({ type: 'pageview' as const, url: 'https://jour-in.vercel.app/auth#x' }).url).toBe('https://jour-in.vercel.app/auth');
    expect(stripUrlQueryAndHash({ type: 'pageview' as const, url: '/auth#x' }).url).toBe('/auth');
  });

  it('A plain path is unchanged', () => {
    const event = { type: 'pageview' as const, url: 'https://jour-in.vercel.app/auth' };
    expect(stripUrlQueryAndHash(event)).toEqual(event);
  });
});
