import type { SchHoliday } from './types.ts';

export function todayStr(now = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function nowIso(now = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())} ${pad(now.getHours())}:${pad(now.getMinutes())}:${pad(now.getSeconds())}`;
}

export function parseDate(dateStr: string): Date {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

export function addDays(dateStr: string, days: number): string {
  const dt = parseDate(dateStr);
  dt.setDate(dt.getDate() + days);
  return todayStr(dt);
}

export function diffDaysInclusive(start: string, end: string): number {
  const s = parseDate(start).getTime();
  const e = parseDate(end).getTime();
  if (e < s) return 0;
  return Math.floor((e - s) / 86400000) + 1;
}

export function getMondayStr(dateStr: string): string {
  const dt = parseDate(dateStr);
  const dow = dt.getDay(); // 0=Sun..6=Sat
  const diff = dow === 0 ? -6 : 1 - dow;
  dt.setDate(dt.getDate() + diff);
  return todayStr(dt);
}

export function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

export function daysInYear(year: number): number {
  return isLeapYear(year) ? 366 : 365;
}

export function isWeekend(dateStr: string): boolean {
  const dow = parseDate(dateStr).getDay();
  return dow === 0 || dow === 6;
}

export function getHolidayForDate(dateStr: string, holidays: SchHoliday[]): SchHoliday | undefined {
  const [yStr, mStr, dStr] = dateStr.split('-');
  const y = Number(yStr);
  const m = Number(mStr);
  const d = Number(dStr);
  return holidays.find(
    (h) => h.deleteFlag !== 'Y' && h.shMonth === m && h.shDate === d && (!h.shYear || h.shYear === y)
  );
}

export function isOffDay(dateStr: string, holidays: SchHoliday[]): boolean {
  if (isWeekend(dateStr)) return true;
  const h = getHolidayForDate(dateStr, holidays);
  return Boolean(h && h.shColor === 'RED');
}

export function countWorkingDays(start: string, end: string, holidays: SchHoliday[]): number {
  let count = 0;
  let cur = start;
  let guard = 0;
  while (cur <= end && guard < 400) {
    if (!isOffDay(cur, holidays)) count++;
    cur = addDays(cur, 1);
    guard++;
  }
  return count;
}

/**
 * Exact Korean fiscal-year annual leave calculation per spec 06-근태-휴가.md section 5.
 * - Year 1: +1 day per completed month from hireDate (max 11), assigned to the year that month completes.
 * - Year 2: 15 * (days employed in hire year / days in hire year), rounded up to 0.5 day + remaining monthly grants in year 2.
 * - Year 3+: min(25, 15 + floor((n - 1) / 2)) where n = full service years completed as of Dec 31 of targetYear.
 *   Jan 1 hires count their hire year as year 1.
 */
export function calcBaseAnnualLeave(hireDate: string | undefined, targetYear: number): number {
  if (!hireDate || !/^\d{4}-\d{2}-\d{2}$/.test(hireDate)) return 0;
  const [hy, hm, hd] = hireDate.split('-').map(Number);
  if (targetYear < hy) return 0;

  let monthlyGrant = 0;
  for (let m = 1; m <= 11; m++) {
    const grantDt = new Date(hy, hm - 1 + m, Math.min(hd, new Date(hy, hm - 1 + m + 1, 0).getDate()));
    if (grantDt.getFullYear() === targetYear) {
      monthlyGrant += 1;
    }
  }

  if (targetYear === hy) {
    return hm === 1 && hd === 1 ? 15 : monthlyGrant;
  }

  if (targetYear === hy + 1) {
    if (hm === 1 && hd === 1) {
      return 15;
    }
    const endOfHireYear = `${hy}-12-31`;
    const employedDays = diffDaysInclusive(hireDate, endOfHireYear);
    const totalDays = daysInYear(hy);
    const raw = (15 * employedDays) / totalDays;
    const prorated = Math.ceil(raw * 2 - 1e-9) / 2;
    return prorated + monthlyGrant;
  }

  const completedYears = hm === 1 && hd === 1 ? targetYear - hy + 1 : targetYear - hy;
  if (completedYears < 1) return monthlyGrant;
  return Math.min(25, 15 + Math.floor((completedYears - 1) / 2));
}

export function timeToMinutes(hhmm: string): number {
  const [h, m] = (hhmm || '00:00').split(':').map(Number);
  return (h || 0) * 60 + (m || 0);
}

export function extractHHMM(dateTimeStr?: string): string {
  if (!dateTimeStr) return '';
  const match = dateTimeStr.match(/(\d{2}:\d{2})/);
  return match ? match[1] : '';
}

export function calcWorkMinutes(
  startTime?: string,
  endTime?: string,
  breakMinutes = 60
): number {
  if (!startTime || !endTime) return 0;
  const s = new Date(startTime.replace(' ', 'T')).getTime();
  const e = new Date(endTime.replace(' ', 'T')).getTime();
  if (Number.isNaN(s) || Number.isNaN(e) || e <= s) return 0;
  const totalMin = Math.floor((e - s) / 60000);
  if (totalMin > 240) {
    return Math.max(240, totalMin - breakMinutes);
  }
  return totalMin;
}

export function getDefaultHolidays(): SchHoliday[] {
  let seq = 1;
  const make = (shTitle: string, shMonth: number, shDate: number, shColor: 'RED' | 'GREEN', shYear?: number): SchHoliday => ({
    shNo: seq++,
    shTitle,
    shMonth,
    shDate,
    shColor,
    deleteFlag: 'N',
    shYear,
  });

  const list: SchHoliday[] = [
    // Recurring yearly holidays & memorial days
    make('신정', 1, 1, 'RED'),
    make('삼일절', 3, 1, 'RED'),
    make('식목일', 4, 5, 'GREEN'),
    make('노동절', 5, 1, 'GREEN'),
    make('어린이날', 5, 5, 'RED'),
    make('어버이날', 5, 8, 'GREEN'),
    make('스승의날', 5, 15, 'GREEN'),
    make('현충일', 6, 6, 'RED'),
    make('제헌절', 7, 17, 'GREEN'),
    make('광복절', 8, 15, 'RED'),
    make('개천절', 10, 3, 'RED'),
    make('한글날', 10, 9, 'RED'),
    make('성탄절', 12, 25, 'RED'),
  ];

  // Year-specific lunar holidays & substitute holidays (2024~2036)
  const lunar: Array<[number, number, number, string]> = [
    // 2024
    [2024, 2, 9, '설날 연휴'], [2024, 2, 10, '설날'], [2024, 2, 11, '설날 연휴'], [2024, 2, 12, '대체공휴일'],
    [2024, 5, 6, '대체공휴일'], [2024, 5, 15, '부처님오신날'],
    [2024, 9, 16, '추석 연휴'], [2024, 9, 17, '추석'], [2024, 9, 18, '추석 연휴'],
    // 2025
    [2025, 1, 28, '설날 연휴'], [2025, 1, 29, '설날'], [2025, 1, 30, '설날 연휴'],
    [2025, 3, 3, '대체공휴일'], [2025, 5, 5, '부처님오신날'], [2025, 5, 6, '대체공휴일'],
    [2025, 10, 5, '추석 연휴'], [2025, 10, 6, '추석'], [2025, 10, 7, '추석 연휴'], [2025, 10, 8, '대체공휴일'],
    // 2026
    [2026, 2, 16, '설날 연휴'], [2026, 2, 17, '설날'], [2026, 2, 18, '설날 연휴'],
    [2026, 3, 2, '대체공휴일'], [2026, 5, 24, '부처님오신날'], [2026, 5, 25, '대체공휴일'],
    [2026, 8, 17, '대체공휴일'], [2026, 9, 24, '추석 연휴'], [2026, 9, 25, '추석'], [2026, 9, 26, '추석 연휴'],
    [2026, 10, 5, '대체공휴일'],
    // 2027
    [2027, 2, 6, '설날 연휴'], [2027, 2, 7, '설날'], [2027, 2, 8, '설날 연휴'], [2027, 2, 9, '대체공휴일'],
    [2027, 5, 13, '부처님오신날'], [2027, 8, 16, '대체공휴일'],
    [2027, 9, 14, '추석 연휴'], [2027, 9, 15, '추석'], [2027, 9, 16, '추석 연휴'],
    [2027, 10, 4, '대체공휴일'], [2027, 10, 11, '대체공휴일'], [2027, 12, 27, '대체공휴일'],
    // 2028
    [2028, 1, 26, '설날 연휴'], [2028, 1, 27, '설날'], [2028, 1, 28, '설날 연휴'],
    [2028, 5, 2, '부처님오신날'],
    [2028, 10, 2, '추석 연휴'], [2028, 10, 3, '추석'], [2028, 10, 4, '추석 연휴'], [2028, 10, 5, '대체공휴일'],
    // 2029
    [2029, 2, 12, '설날 연휴'], [2029, 2, 13, '설날'], [2029, 2, 14, '설날 연휴'],
    [2029, 5, 7, '대체공휴일'], [2029, 5, 20, '부처님오신날'], [2029, 5, 21, '대체공휴일'],
    [2029, 9, 21, '추석 연휴'], [2029, 9, 22, '추석'], [2029, 9, 23, '추석 연휴'], [2029, 9, 24, '대체공휴일'],
    // 2030
    [2030, 2, 2, '설날 연휴'], [2030, 2, 3, '설날'], [2030, 2, 4, '설날 연휴'], [2030, 2, 5, '대체공휴일'],
    [2030, 5, 6, '대체공휴일'], [2030, 5, 9, '부처님오신날'],
    [2030, 9, 11, '추석 연휴'], [2030, 9, 12, '추석'], [2030, 9, 13, '추석 연휴'],
    // 2031
    [2031, 1, 22, '설날 연휴'], [2031, 1, 23, '설날'], [2031, 1, 24, '설날 연휴'],
    [2031, 3, 3, '대체공휴일'], [2031, 5, 28, '부처님오신날'],
    [2031, 9, 30, '추석 연휴'], [2031, 10, 1, '추석'], [2031, 10, 2, '추석 연휴'],
    // 2032
    [2032, 2, 10, '설날 연휴'], [2032, 2, 11, '설날'], [2032, 2, 12, '설날 연휴'],
    [2032, 5, 16, '부처님오신날'], [2032, 5, 17, '대체공휴일'],
    [2032, 8, 16, '대체공휴일'], [2032, 9, 18, '추석 연휴'], [2032, 9, 19, '추석'], [2032, 9, 20, '추석 연휴'], [2032, 9, 21, '대체공휴일'],
    [2032, 10, 4, '대체공휴일'], [2032, 10, 11, '대체공휴일'], [2032, 12, 27, '대체공휴일'],
    // 2033
    [2033, 1, 30, '설날 연휴'], [2033, 1, 31, '설날'], [2033, 2, 1, '설날 연휴'], [2033, 2, 2, '대체공휴일'],
    [2033, 5, 6, '부처님오신날'],
    [2033, 9, 7, '추석 연휴'], [2033, 9, 8, '추석'], [2033, 9, 9, '추석 연휴'],
    [2033, 10, 10, '대체공휴일'], [2033, 12, 26, '대체공휴일'],
    // 2034
    [2034, 2, 18, '설날 연휴'], [2034, 2, 19, '설날'], [2034, 2, 20, '설날 연휴'], [2034, 2, 21, '대체공휴일'],
    [2034, 5, 25, '부처님오신날'],
    [2034, 9, 26, '추석 연휴'], [2034, 9, 27, '추석'], [2034, 9, 28, '추석 연휴'],
    // 2035
    [2035, 2, 7, '설날 연휴'], [2035, 2, 8, '설날'], [2035, 2, 9, '설날 연휴'],
    [2035, 5, 7, '대체공휴일'], [2035, 5, 15, '부처님오신날'],
    [2035, 9, 15, '추석 연휴'], [2035, 9, 16, '추석'], [2035, 9, 17, '추석 연휴'], [2035, 9, 18, '대체공휴일'],
    // 2036
    [2036, 1, 27, '설날 연휴'], [2036, 1, 28, '설날'], [2036, 1, 29, '설날 연휴'], [2036, 1, 30, '대체공휴일'],
    [2036, 3, 3, '대체공휴일'], [2036, 5, 3, '부처님오신날'], [2036, 5, 6, '대체공휴일'],
    [2036, 10, 3, '추석 연휴'], [2036, 10, 4, '추석'], [2036, 10, 5, '추석 연휴'], [2036, 10, 6, '대체공휴일'],
  ];

  for (const [y, m, d, title] of lunar) {
    list.push(make(title, m, d, 'RED', y));
  }
  return list;
}
