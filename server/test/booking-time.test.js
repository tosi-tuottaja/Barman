const assert = require("node:assert/strict");
const { test } = require("node:test");
const {
  calculateWalkInAvailability,
  computeBookingWindow,
  validateOpeningHours,
} = require("../src/booking-time");

test("computeBookingWindow includes duration and buffer", () => {
  const startAt = new Date("2027-01-01T10:00:00.000Z");
  const result = computeBookingWindow(startAt, 90, 15);

  assert.equal(result.valid, true);
  assert.equal(result.startAt.toISOString(), "2027-01-01T10:00:00.000Z");
  assert.equal(result.endAt.toISOString(), "2027-01-01T11:45:00.000Z");
});

test("computeBookingWindow returns explicit codes for invalid input", () => {
  assert.equal(computeBookingWindow("invalid", 60).errorCode, "INVALID_START_AT");
  assert.equal(computeBookingWindow(new Date(), 0).errorCode, "INVALID_DURATION");
  assert.equal(computeBookingWindow(new Date(), 60, -1).errorCode, "INVALID_BUFFER");
});

test("walk-in availability excludes seated, occupied, overlapping, and near-lead tables", () => {
  const result = calculateWalkInAvailability({
    now: new Date("2027-01-01T10:00:00.000Z"),
    durationMinutes: 30,
    bufferMinutes: 10,
    tables: [
      { id: 1, name: "Free", capacity: 2, status: "AVAILABLE" },
      { id: 2, name: "Occupied", capacity: 2, status: "OCCUPIED" },
      { id: 3, name: "Near reservation", capacity: 2, status: "AVAILABLE" },
      { id: 4, name: "Overlap", capacity: 2, status: "AVAILABLE" },
      { id: 5, name: "Seated", capacity: 2, status: "AVAILABLE" },
    ],
    reservations: [
      { tableId: 3, date: "2027-01-01", time: "12:45", status: "CONFIRMED" },
      { tableId: 4, date: "2027-01-01", time: "12:35", status: "PENDING" },
      { tableId: 5, date: "2027-01-01", time: "09:00", status: "SEATED" },
    ],
  });

  assert.equal(result.valid, true);
  assert.deepEqual(result.tables.map((table) => table.id), [1]);
  assert.equal(result.count, 1);
});

test("walk-in availability returns validation error codes", () => {
  const result = calculateWalkInAvailability({
    tables: [],
    reservations: [],
    durationMinutes: 0,
  });
  assert.equal(result.errorCode, "INVALID_DURATION");
});

test("validateOpeningHours supports closed days, split shifts, and overnight shifts", () => {
  const result = validateOpeningHours({
    monday: [],
    tuesday: [
      { open: "09:00", close: "12:00" },
      { open: "13:00", close: "17:00" },
    ],
    wednesday: [{ open: "09:00", close: "09:00" }],
    friday: [{ open: "18:00", close: "02:00" }],
  });

  assert.equal(result.valid, true);
  assert.deepEqual(result.schedule.monday, []);
  assert.equal(result.schedule.tuesday.length, 2);
  assert.equal(result.schedule.wednesday[0].endDayOffset, 1);
  assert.deepEqual(result.schedule.friday[0], {
    open: "18:00",
    close: "02:00",
    endDayOffset: 1,
  });
});

test("validateOpeningHours safely handles legacy and null hours", () => {
  const legacy = validateOpeningHours("Ti–To 16–00, Pe–La 16–02");
  const missing = validateOpeningHours(null);

  assert.equal(legacy.valid, true);
  assert.equal(legacy.legacy, true);
  assert.equal(legacy.schedule, null);
  assert.equal(missing.valid, true);
  assert.equal(missing.legacy, false);
  assert.equal(missing.schedule, null);
});

test("validateOpeningHours returns clear codes for invalid schedules", () => {
  assert.equal(validateOpeningHours({}, "Mars/Olympus").errorCode, "INVALID_TIME_ZONE");
  assert.equal(validateOpeningHours({ funday: [] }).errorCode, "INVALID_DAY");
  assert.equal(validateOpeningHours({ monday: [{ open: "12:00", close: "11:00" }, { open: "10:00", close: "13:00" }] }).errorCode, "OVERLAPPING_SHIFTS");
  assert.equal(validateOpeningHours({
    monday: [{ open: "01:00", close: "03:00" }],
    sunday: [{ open: "22:00", close: "02:00" }],
  }).errorCode, "OVERLAPPING_SHIFTS");
  assert.equal(validateOpeningHours({ monday: [{ open: "25:00", close: "26:00" }] }).errorCode, "INVALID_TIME");
});
