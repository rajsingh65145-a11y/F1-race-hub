import { useContext } from 'react';
import { F1DataContext, type F1DataContextValue } from '../context/F1DataContext';

export function useF1Data(): F1DataContextValue {
  const ctx = useContext(F1DataContext);
  if (!ctx) {
    throw new Error('useF1Data must be used within an F1DataProvider');
  }
  return ctx;
}
