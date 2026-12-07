const pad = (n: number) => String(n).padStart(2, "0");

/** YYYY-MM-DD of the browser's local calendar day (toISOString would give the UTC day). */
export const localDay = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

export const monthStart = (d = new Date()) => localDay(new Date(d.getFullYear(), d.getMonth(), 1));

export const currentMonth = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;

export interface DayRange {
  from: string;
  to: string;
}

export const thisMonth = (): DayRange => ({ from: monthStart(), to: localDay() });

export const lastMonth = (): DayRange => {
  const now = new Date();
  return { from: localDay(new Date(now.getFullYear(), now.getMonth() - 1, 1)), to: localDay(new Date(now.getFullYear(), now.getMonth(), 0)) };
};

export const last30 = (): DayRange => {
  const now = new Date();
  return { from: localDay(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 29)), to: localDay(now) };
};
