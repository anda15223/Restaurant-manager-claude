import { startOfWeek, endOfWeek, startOfMonth, endOfMonth, startOfYear, endOfYear, format, getDay, setDay, subYears, getWeek } from "date-fns";

export function computeSalesDateRanges(selectedDate: Date) {
  const selectedDateStr = format(selectedDate, "yyyy-MM-dd");
  const weekStartStr = format(startOfWeek(selectedDate, { weekStartsOn: 1 }), "yyyy-MM-dd");
  const weekEndStr = format(endOfWeek(selectedDate, { weekStartsOn: 1 }), "yyyy-MM-dd");
  const monthStartStr = format(startOfMonth(selectedDate), "yyyy-MM-dd");
  const monthEndStr = format(endOfMonth(selectedDate), "yyyy-MM-dd");
  const yearStartStr = format(startOfYear(selectedDate), "yyyy-MM-dd");

  // Last year same weekday
  const currentWeekNumber = getWeek(selectedDate, { weekStartsOn: 1 });
  const currentDayOfWeek = getDay(selectedDate);
  const lastYearDate = subYears(selectedDate, 1);
  const lastYearSameWeekStart = startOfWeek(
    new Date(lastYearDate.getFullYear(), 0, 1 + (currentWeekNumber - 1) * 7),
    { weekStartsOn: 1 }
  );
  const lastYearSameDay = setDay(lastYearSameWeekStart, currentDayOfWeek, { weekStartsOn: 1 });
  const lastYearSameDayStr = format(lastYearSameDay, "yyyy-MM-dd");
  const lastYearWeekStartStr = format(startOfWeek(lastYearSameDay, { weekStartsOn: 1 }), "yyyy-MM-dd");
  const lastYearWeekEndStr = format(endOfWeek(lastYearSameDay, { weekStartsOn: 1 }), "yyyy-MM-dd");
  const lastYearCalendarMonth = subYears(selectedDate, 1);
  const lastYearMonthStartStr = format(startOfMonth(lastYearCalendarMonth), "yyyy-MM-dd");
  const lastYearMonthEndStr = format(endOfMonth(lastYearCalendarMonth), "yyyy-MM-dd");
  const lastYearStartStr = format(startOfYear(lastYearSameDay), "yyyy-MM-dd");
  const lastYearEndStr = format(endOfYear(lastYearSameDay), "yyyy-MM-dd");

  // 2024 same weekday
  const year2024WeekStart = startOfWeek(
    new Date(2024, 0, 1 + (currentWeekNumber - 1) * 7),
    { weekStartsOn: 1 }
  );
  const year2024SameDay = setDay(year2024WeekStart, currentDayOfWeek, { weekStartsOn: 1 });
  const year2024SameDayStr = format(year2024SameDay, "yyyy-MM-dd");
  const year2024WeekStartStr = format(startOfWeek(year2024SameDay, { weekStartsOn: 1 }), "yyyy-MM-dd");
  const year2024WeekEndStr = format(endOfWeek(year2024SameDay, { weekStartsOn: 1 }), "yyyy-MM-dd");
  const year2024MonthStartStr = format(new Date(2024, selectedDate.getMonth(), 1), "yyyy-MM-dd");
  const year2024MonthEndStr = format(endOfMonth(new Date(2024, selectedDate.getMonth(), 1)), "yyyy-MM-dd");

  return {
    selectedDateStr,
    weekStartStr,
    weekEndStr,
    monthStartStr,
    monthEndStr,
    yearStartStr,
    lastYearSameDayStr,
    lastYearWeekStartStr,
    lastYearWeekEndStr,
    lastYearMonthStartStr,
    lastYearMonthEndStr,
    lastYearStartStr,
    lastYearEndStr,
    year2024SameDayStr,
    year2024WeekStartStr,
    year2024WeekEndStr,
    year2024MonthStartStr,
    year2024MonthEndStr,
  };
}
