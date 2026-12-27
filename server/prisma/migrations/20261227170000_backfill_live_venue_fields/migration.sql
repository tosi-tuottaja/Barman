UPDATE "MenuItem" SET "price" = "priceCents" / 100.0;

UPDATE "Event"
SET "date" = strftime('%Y-%m-%d', "startsAt"),
    "time" = strftime('%H:%M', "startsAt");

UPDATE "Reservation"
SET "date" = strftime('%Y-%m-%d', "reservationAt"),
    "time" = strftime('%H:%M', "reservationAt")
WHERE "reservationAt" IS NOT NULL;
