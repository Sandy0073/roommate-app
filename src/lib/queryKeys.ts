export const qk = {
  room: (r: string) => ['r', r] as const,
  group: (r: string, g: string) => ['r', r, g] as const,
  summary: (r: string, month: string) => ['r', r, 'summary', month] as const,
};
