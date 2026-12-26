import { createContext } from 'react';

export const ProfileEditingContext = createContext<(editing: boolean, discard?: () => void) => void>(() => {});
