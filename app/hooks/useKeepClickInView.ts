import { useEffect, useRef } from 'react';

/** Free space left beside the element after a scroll. */
const MARGIN = 16;

/** The button or field that was clicked. A click on a field's title counts as its field; plain text as nothing. */
function clickedControl(target: EventTarget | null): Element | null {
  const control = target instanceof Element ? target.closest('button, a, input, select, textarea, label') : null;
  return control instanceof HTMLLabelElement ? control.control ?? control : control;
}

/** Scrolls only as far as needed. The open list of a button counts as part of it. Never animated. */
export function scrollIntoWindow(element: Element) {
  const list = document.getElementById(element.getAttribute('aria-controls') ?? '');
  const places = [element, ...(list ? [list] : [])].map(part => part.getBoundingClientRect());
  const top = Math.min(...places.map(place => place.top));
  const bottom = Math.max(...places.map(place => place.bottom));
  if (top >= 0 && bottom <= window.innerHeight) return;
  const toTop = top - MARGIN;
  // Too high for the window: its top matters most.
  const distance = top < 0 ? toTop : Math.min(toTop, bottom + MARGIN - window.innerHeight);
  if (distance !== 0) window.scrollBy({ top: distance, behavior: 'instant' });
}

/**
 * When a view closes itself, other questions appear above the place the user is at. This keeps that place in
 * the window: the button or field that was clicked or, without one, where the keyboard is.
 * Call it after the effect that moves the keyboard.
 * @param isOpen the view that can close itself is open.
 * @param closedItself why it is not open any more: by itself, not because the user chose another view.
 */
export function useKeepClickInView(isOpen: boolean, closedItself: boolean) {
  // What was clicked last while the view was open. A click inside a menu that closed is gone from the page.
  const clickedRef = useRef<Element | null>(null);
  useEffect(() => {
    if (!isOpen) return;
    clickedRef.current = null;
    // Before every other handler: the same click can close the view. Not the keyboard focus: Safari gives
    // buttons none on a click.
    const onClick = (event: MouseEvent) => (clickedRef.current = clickedControl(event.target));
    window.addEventListener('click', onClick, true);
    return () => window.removeEventListener('click', onClick, true);
  }, [isOpen]);

  const wasOpenRef = useRef(false);
  useEffect(() => {
    const wasOpen = wasOpenRef.current;
    wasOpenRef.current = isOpen;
    if (!wasOpen || isOpen || !closedItself) return;
    const clicked = clickedRef.current;
    // After a click on plain text the keyboard is nowhere (the body), so nothing scrolls.
    const place = clicked?.isConnected ? clicked : document.activeElement;
    if (place && place !== document.body) scrollIntoWindow(place);
  }, [isOpen, closedItself]);
}
