/** What the workspace calls the thing it shows: an app, or a website. */
import { createContext, useContext } from 'react';

export const NounContext = createContext<'app' | 'site'>('app');
export const useNoun = () => useContext(NounContext);
