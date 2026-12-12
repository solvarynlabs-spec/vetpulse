import { createContext } from 'react';
import type { Reply } from './replies';

/** Own answers of a field, in place of the usual ones. */
export type Coach = (text: string) => Reply;
/** What the vet is told by the text fields of the page. */
export interface VetEyes { focus: (field: string, secure: boolean, text: string, coach?: Coach) => void; type: (text: string, coach?: Coach) => void; peek: (shown: boolean) => void; blur: (field: string, text: string) => void; /** the mouse is on a button: text to say about it */ point: (key?: string) => void }
export const VetEyesCtx = createContext<VetEyes | null>(null);

/** `look`: where the vet looks, from -1 (left of the screen) to 1 (right); null = around. `down`: from -1 (up) to 1 (down). The mouse, when it moves, always comes first. `hide`: eyes closed behind the hands; `peek`: the hands come down a little. */
export interface VetState { look?: number | null; down?: number; mood?: 'yes' | 'no'; hide?: boolean; peek?: boolean; wave?: boolean }
export interface VetHandle { send: (s: VetState) => void }
