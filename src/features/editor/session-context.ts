import { createContext, useContext } from 'react';
import type { Engine } from '@/engine/engine';
import type { EditorSession } from './session';

export const SessionContext = createContext<EditorSession | null>(null);

export function useSession(): EditorSession {
  const session = useContext(SessionContext);
  if (!session) throw new Error('useSession must be used inside the editor');
  return session;
}

export const useEngine = (): Engine => useSession().engine;
