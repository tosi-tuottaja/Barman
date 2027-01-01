const DAYS_OF_WEEK = [
  "monday",
  "tuesday",
  "wednesday",
  "thursday",
  "friday",
  "saturday",
  "sunday",
];
const MINUTES_PER_DAY = 24 * 60;
const MINUTES_PER_WEEK = DAYS_OF_WEEK.length * MINUTES_PER_DAY;

function failure(errorCode) {
  return { valid: false, errorCode };
}

function parseTime(value, allowEndOfDay = false) {
  if (typeof value !== "string" || !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value)) {
    if (allowEndOfDay && value === "24:00") return MINUTES_PER_DAY;
    return null;
  }

  const [hours, minutes] = value.split(":").map(Number);
  return hours * 60 + minutes;
}

function isRecord(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function validateTimeZone(timeZone) {
  if (typeof timeZone !== "string" || !timeZone.trim()) return false;

  try {
    new Intl.DateTimeFormat("en-US", { timeZone }).format(0);
    return true;
  } catch {
    return false;
  }
}

function datePartsInTimeZone(value, timeZone) {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime()) || !validateTimeZone(timeZone)) return null;

  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);
  return Object.fromEntries(parts.map(({ type, value: partValue }) => [type, partValue]));
}

function getDateInTimeZone(value, timeZone = "Europe/Helsinki") {
  const parts = datePartsInTimeZone(value, timeZone);
  return parts ? `${parts.year}-${parts.month}-${parts.day}` : null;
}

function localDateTimeAsUtc(date, time) {
  if (typeof date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  const parsedDate = new Date(`${date}T00:00:00.000Z`);
  if (Number.isNaN(parsedDate.getTime()) || parsedDate.toISOString().slice(0, 10) !== date) return null;
  if (parseTime(time) === null) return null;

  return new Date(`${date}T${time}:00.000Z`);
}

function calculateWalkInAvailability({
  tables,
  reservations,
  now = new Date(),
  durationMinutes = 120,
  bufferMinutes = 0,
  walkInLeadMinutes = 60,
  timeZone = "Europe/Helsinki",
} = {}) {
  if (!Array.isArray(tables)) return failure("INVALID_TABLES");
  if (!Array.isArray(reservations)) return failure("INVALID_RESERVATIONS");
  if (!validateTimeZone(timeZone)) return failure("INVALID_TIME_ZONE");
  if (!Number.isSafeInteger(walkInLeadMinutes) || walkInLeadMinutes < 0) {
    return failure("INVALID_WALK_IN_LEAD_MINUTES");
  }

  const zonedParts = datePartsInTimeZone(now, timeZone);
  if (!zonedParts) return failure("INVALID_START_AT");
  const wallClockNow = new Date(Date.UTC(
    Number(zonedParts.year),
    Number(zonedParts.month) - 1,
    Number(zonedParts.day),
    Number(zonedParts.hour),
    Number(zonedParts.minute),
    Number(zonedParts.second),
  ));
  const bookingWindow = computeBookingWindow(wallClockNow, durationMinutes, bufferMinutes);
  if (!bookingWindow.valid) return bookingWindow;

  const leadWindowEnd = new Date(wallClockNow.getTime() + walkInLeadMinutes * 60_000);
  if (Number.isNaN(leadWindowEnd.getTime())) return failure("INVALID_WALK_IN_LEAD_MINUTES");

  const availableTables = tables.filter((table) => {
    if (table.status !== "AVAILABLE") return false;

    return !reservations.some((reservation) => {
      if (String(reservation.tableId) !== String(table.id)) return false;
      if (reservation.status === "SEATED") return true;
      if (!["PENDING", "CONFIRMED"].includes(reservation.status)) return false;

      const reservationStart = localDateTimeAsUtc(reservation.date, reservation.time);
      if (!reservationStart) return true;
      const reservationWindow = computeBookingWindow(
        reservationStart,
        durationMinutes,
        bufferMinutes,
      );
      if (!reservationWindow.valid) return true;

      const startsWithinLead = reservationStart >= wallClockNow
        && reservationStart <= leadWindowEnd;
      const overlapsBooking = reservationStart < bookingWindow.endAt
        && reservationWindow.endAt > bookingWindow.startAt;
      return startsWithinLead || overlapsBooking;
    });
  }).map(({ id, name, capacity }) => ({ id, name, capacity }));

  return {
    valid: true,
    errorCode: null,
    count: availableTables.length,
    tables: availableTables,
    calculatedAt: new Date(now).toISOString(),
  };
}

function computeBookingWindow(startAt, durationMinutes, bufferMinutes = 0) {
  if (!(startAt instanceof Date) && typeof startAt !== "string") {
    return failure("INVALID_START_AT");
  }

  const start = new Date(startAt);
  if (Number.isNaN(start.getTime())) return failure("INVALID_START_AT");
  if (!Number.isSafeInteger(durationMinutes) || durationMinutes <= 0) {
    return failure("INVALID_DURATION");
  }
  if (!Number.isSafeInteger(bufferMinutes) || bufferMinutes < 0) {
    return failure("INVALID_BUFFER");
  }

  const end = new Date(start.getTime() + (durationMinutes + bufferMinutes) * 60_000);
  if (Number.isNaN(end.getTime())) return failure("WINDOW_OVERFLOW");

  return {
    valid: true,
    errorCode: null,
    startAt: start,
    endAt: end,
  };
}

function validateOpeningHours(hours, timeZone = "Europe/Helsinki") {
  if (!validateTimeZone(timeZone)) return failure("INVALID_TIME_ZONE");

  if (hours === null || hours === undefined || hours === "") {
    return {
      valid: true,
      errorCode: null,
      timeZone,
      schedule: null,
      legacy: false,
    };
  }

  let scheduleInput = hours;
  let legacy = false;
  if (typeof hours === "string") {
    const trimmedHours = hours.trim();
    if (!trimmedHours) {
      return {
        valid: true,
        errorCode: null,
        timeZone,
        schedule: null,
        legacy: false,
      };
    }

    if (!trimmedHours.startsWith("{")) {
      return {
        valid: true,
        errorCode: null,
        timeZone,
        schedule: null,
        legacy: true,
      };
    }

    try {
      scheduleInput = JSON.parse(trimmedHours);
    } catch {
      return failure("INVALID_HOURS_FORMAT");
    }
  }

  if (!isRecord(scheduleInput)) return failure("INVALID_HOURS_FORMAT");

  const unknownDay = Object.keys(scheduleInput).some((day) => !DAYS_OF_WEEK.includes(day));
  if (unknownDay) return failure("INVALID_DAY");

  const schedule = Object.fromEntries(DAYS_OF_WEEK.map((day) => [day, []]));
  const intervals = [];

  for (const [dayIndex, day] of DAYS_OF_WEEK.entries()) {
    const dayHours = scheduleInput[day];
    if (dayHours === undefined || dayHours === null) continue;

    const shifts = Array.isArray(dayHours) ? dayHours : [dayHours];
    if (shifts.length === 0) continue;

    for (const shift of shifts) {
      if (!isRecord(shift)) return failure("INVALID_SHIFT");

      const open = parseTime(shift.open);
      const close = parseTime(shift.close, true);
      if (open === null || close === null) return failure("INVALID_TIME");

      const overnight = close <= open;
      const end = close + (overnight ? MINUTES_PER_DAY : 0);
      const normalizedShift = {
        open: shift.open,
        close: shift.close,
        endDayOffset: overnight ? 1 : 0,
      };
      schedule[day].push(normalizedShift);
      intervals.push({
        day,
        start: dayIndex * MINUTES_PER_DAY + open,
        end: dayIndex * MINUTES_PER_DAY + end,
      });
    }

    schedule[day].sort((a, b) => parseTime(a.open) - parseTime(b.open));
  }

  for (let firstIndex = 0; firstIndex < intervals.length; firstIndex += 1) {
    for (let secondIndex = firstIndex + 1; secondIndex < intervals.length; secondIndex += 1) {
      const first = intervals[firstIndex];
      const second = intervals[secondIndex];
      for (const weekOffset of [-MINUTES_PER_WEEK, 0, MINUTES_PER_WEEK]) {
        const secondStart = second.start + weekOffset;
        const secondEnd = second.end + weekOffset;
        if (first.start < secondEnd && secondStart < first.end) {
          return failure("OVERLAPPING_SHIFTS");
        }
      }
    }
  }

  return {
    valid: true,
    errorCode: null,
    timeZone,
    schedule,
    legacy,
  };
}

module.exports = {
  calculateWalkInAvailability,
  computeBookingWindow,
  getDateInTimeZone,
  validateOpeningHours,
};
