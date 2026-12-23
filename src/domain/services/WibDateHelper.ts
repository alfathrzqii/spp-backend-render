import { BadRequestError } from "../errors/AppError.js";

const DATE_ONLY_REGEX = /^(\d{4})-(\d{2})-(\d{2})$/;
const WIB_OFFSET = "+07:00";

export function getCurrentWibYearMonth(now: Date = new Date()): {
  year: number;
  month: number;
} {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jakarta",
    year: "numeric",
    month: "2-digit",
  }).formatToParts(now);

  const yearPart = parts.find((p) => p.type === "year")?.value;
  const monthPart = parts.find((p) => p.type === "month")?.value;

  const year = yearPart ? Number.parseInt(yearPart, 10) : now.getUTCFullYear();
  const month = monthPart ? Number.parseInt(monthPart, 10) : now.getUTCMonth() + 1;

  return { year, month };
}

function parseDateOnlyWibStart(dateStr: string): Date {
  const match = DATE_ONLY_REGEX.exec(dateStr);
  if (!match) {
    throw new BadRequestError(`Format tanggal tidak valid: ${dateStr}`);
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);

  // Validasi tanggal kalender nyata (menolak mis. 2026-02-31)
  const check = new Date(Date.UTC(year, month - 1, day));
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day
  ) {
    throw new BadRequestError(`Tanggal kalender tidak valid: ${dateStr}`);
  }

  const parsed = new Date(`${dateStr}T00:00:00.000${WIB_OFFSET}`);
  if (Number.isNaN(parsed.getTime())) {
    throw new BadRequestError(`Format tanggal tidak valid: ${dateStr}`);
  }
  return parsed;
}

export interface ParsedWibDateRange {
  startDate?: Date | undefined;
  endDate?: Date | undefined;
  endDateExclusive?: Date | undefined;
}

export function parseWibDateRange(
  startDateStr?: string,
  endDateStr?: string
): ParsedWibDateRange {
  const result: ParsedWibDateRange = {};

  if (startDateStr !== undefined && startDateStr.trim() !== "") {
    const cleanStart = startDateStr.trim();
    if (DATE_ONLY_REGEX.test(cleanStart)) {
      result.startDate = parseDateOnlyWibStart(cleanStart);
    } else {
      const parsed = new Date(cleanStart);
      if (Number.isNaN(parsed.getTime())) {
        throw new BadRequestError(`Format startDate tidak valid: ${cleanStart}`);
      }
      result.startDate = parsed;
    }
  }

  if (endDateStr !== undefined && endDateStr.trim() !== "") {
    const cleanEnd = endDateStr.trim();
    if (DATE_ONLY_REGEX.test(cleanEnd)) {
      // Half-open interval [startDate, nextDay 00:00:00 WIB) agar seluruh transaksi endDate sampai 23:59:59.999 WIB tercakup
      const endDayStart = parseDateOnlyWibStart(cleanEnd);
      result.endDateExclusive = new Date(endDayStart.getTime() + 24 * 60 * 60 * 1000);
    } else {
      const parsed = new Date(cleanEnd);
      if (Number.isNaN(parsed.getTime())) {
        throw new BadRequestError(`Format endDate tidak valid: ${cleanEnd}`);
      }
      result.endDate = parsed;
    }
  }

  return result;
}
