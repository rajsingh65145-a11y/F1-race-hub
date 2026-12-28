import { useState, useEffect, type Dispatch, type SetStateAction } from 'react';

// Works like useState, but the value is also saved in the browser (localStorage),
// so it is still there after a refresh.
export function useLocalStorage<T>(
  key: string,
  initialValue: T
): [T, Dispatch<SetStateAction<T>>] {
  const [value, setValue] = useState<T>(() => {
    try {
      const saved = window.localStorage.getItem(key);
      return saved === null ? initialValue : (JSON.parse(saved) as T);
    } catch {
      // Storage is blocked, or the saved text is not valid JSON
      return initialValue;
    }
  });

  useEffect(() => {
    try {
      window.localStorage.setItem(key, JSON.stringify(value));
    } catch {
      // Storage is full or blocked (e.g. private mode): the app still works
    }
  }, [key, value]);

  return [value, setValue];
}
