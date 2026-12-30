export function fakeGoogle(): {
  sheets: Record<string, string[][]>;
  globals: Record<string, unknown>;
  lock: { held: boolean };
};
