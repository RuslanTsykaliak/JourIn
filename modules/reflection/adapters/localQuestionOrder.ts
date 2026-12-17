// The order of the question cards, kept in this browser for guests and signed-in users alike.
const ORDER_KEY = 'jourin_dnd_order';

/** The saved question ids in order; empty when nothing usable is stored. */
export function loadQuestionOrder(): string[] {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(ORDER_KEY) ?? '[]');
    return Array.isArray(saved) ? saved.filter((id): id is string => typeof id === 'string') : [];
  } catch {
    return [];
  }
}

/** Never throws: when storage is full or blocked only the position is lost, not the question. */
export function saveQuestionOrder(order: string[]): void {
  try {
    localStorage.setItem(ORDER_KEY, JSON.stringify(order));
  } catch (error) {
    console.error('Failed to save the question order', error);
  }
}
