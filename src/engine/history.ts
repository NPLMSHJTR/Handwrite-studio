/**
 * Immutable bounded undo/redo history stack.
 */

export interface HistoryState<T> {
  past: T[];
  present: T;
  future: T[];
  maxSize: number;
}

export function createHistory<T>(initial: T, maxSize = 50): HistoryState<T> {
  return {
    past: [],
    present: initial,
    future: [],
    maxSize: Math.max(1, maxSize),
  };
}

export function pushHistory<T>(state: HistoryState<T>, next: T): HistoryState<T> {
  const nextPast = [...state.past, state.present];
  const trimmedPast =
    nextPast.length > state.maxSize ? nextPast.slice(nextPast.length - state.maxSize) : nextPast;
  return {
    past: trimmedPast,
    present: next,
    future: [],
    maxSize: state.maxSize,
  };
}

export function undoHistory<T>(state: HistoryState<T>): HistoryState<T> {
  if (state.past.length === 0) return state;
  const previous = state.past[state.past.length - 1];
  return {
    past: state.past.slice(0, -1),
    present: previous,
    future: [state.present, ...state.future],
    maxSize: state.maxSize,
  };
}

export function redoHistory<T>(state: HistoryState<T>): HistoryState<T> {
  if (state.future.length === 0) return state;
  const next = state.future[0];
  return {
    past: [...state.past, state.present],
    present: next,
    future: state.future.slice(1),
    maxSize: state.maxSize,
  };
}
