// What the browser keeps between visits.

const STORE = 'plc-simulator';

export const remember = (key, value) => { try { localStorage.setItem(`${STORE}-${key}`, value); } catch { /* private window: nothing is kept */ } };
export const recall = (key) => { try { return localStorage.getItem(`${STORE}-${key}`); } catch { return null; } };
