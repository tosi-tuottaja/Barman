-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_Bar" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "name" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "headline" TEXT NOT NULL DEFAULT 'YOUR NIGHT. YOUR PLACE.',
    "subheadline" TEXT NOT NULL DEFAULT 'Carefully crafted drinks, good music and a place to lose track of time.',
    "description" TEXT NOT NULL DEFAULT '',
    "address" TEXT NOT NULL DEFAULT 'Helsinki, Finland',
    "openingHours" TEXT NOT NULL DEFAULT 'Tue–Thu 16–00, Fri–Sat 16–02',
    "logoUrl" TEXT,
    "accentColor" TEXT NOT NULL DEFAULT '#B91C1C',
    "backgroundColor" TEXT NOT NULL DEFAULT '#111111',
    "sectionsConfig" TEXT NOT NULL DEFAULT '[{"id":"hero","label":"Hero","enabled":true},{"id":"menu","label":"Menu","enabled":true},{"id":"events","label":"Events","enabled":true}]',
    "ownerId" INTEGER NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Bar_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
INSERT INTO "new_Bar" ("accentColor", "address", "backgroundColor", "createdAt", "description", "id", "logoUrl", "name", "ownerId", "slug") SELECT "accentColor", "address", "backgroundColor", "createdAt", "description", "id", "logoUrl", "name", "ownerId", "slug" FROM "Bar";
DROP TABLE "Bar";
ALTER TABLE "new_Bar" RENAME TO "Bar";
CREATE UNIQUE INDEX "Bar_slug_key" ON "Bar"("slug");
CREATE UNIQUE INDEX "Bar_ownerId_key" ON "Bar"("ownerId");
CREATE TABLE "new_Event" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "barId" INTEGER NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "date" TEXT NOT NULL DEFAULT '',
    "time" TEXT NOT NULL DEFAULT '',
    "startsAt" DATETIME NOT NULL,
    "imageUrl" TEXT,
    "published" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Event_barId_fkey" FOREIGN KEY ("barId") REFERENCES "Bar" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_Event" ("barId", "createdAt", "description", "id", "imageUrl", "published", "startsAt", "title") SELECT "barId", "createdAt", "description", "id", "imageUrl", "published", "startsAt", "title" FROM "Event";
DROP TABLE "Event";
ALTER TABLE "new_Event" RENAME TO "Event";
CREATE INDEX "Event_barId_startsAt_idx" ON "Event"("barId", "startsAt");
CREATE TABLE "new_FloorTable" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "barId" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "seats" INTEGER NOT NULL,
    "zone" TEXT NOT NULL DEFAULT 'Main Floor',
    "status" TEXT NOT NULL DEFAULT 'AVAILABLE',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "FloorTable_barId_fkey" FOREIGN KEY ("barId") REFERENCES "Bar" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_FloorTable" ("barId", "createdAt", "id", "name", "seats", "status") SELECT "barId", "createdAt", "id", "name", "seats", "status" FROM "FloorTable";
DROP TABLE "FloorTable";
ALTER TABLE "new_FloorTable" RENAME TO "FloorTable";
CREATE INDEX "FloorTable_barId_status_idx" ON "FloorTable"("barId", "status");
CREATE UNIQUE INDEX "FloorTable_barId_name_key" ON "FloorTable"("barId", "name");
CREATE TABLE "new_MenuItem" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "barId" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "price" REAL NOT NULL DEFAULT 0,
    "priceCents" INTEGER NOT NULL,
    "category" TEXT NOT NULL DEFAULT 'Drinks',
    "available" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "MenuItem_barId_fkey" FOREIGN KEY ("barId") REFERENCES "Bar" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_MenuItem" ("available", "barId", "category", "createdAt", "description", "id", "name", "priceCents") SELECT "available", "barId", "category", "createdAt", "description", "id", "name", "priceCents" FROM "MenuItem";
DROP TABLE "MenuItem";
ALTER TABLE "new_MenuItem" RENAME TO "MenuItem";
CREATE INDEX "MenuItem_barId_idx" ON "MenuItem"("barId");
CREATE TABLE "new_Reservation" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "barId" INTEGER NOT NULL,
    "tableId" INTEGER,
    "customerName" TEXT NOT NULL,
    "customerEmail" TEXT,
    "guestPhone" TEXT,
    "guestCount" INTEGER NOT NULL,
    "date" TEXT NOT NULL DEFAULT '',
    "time" TEXT NOT NULL DEFAULT '',
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "notes" TEXT,
    "reservationAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Reservation_barId_fkey" FOREIGN KEY ("barId") REFERENCES "Bar" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "Reservation_tableId_fkey" FOREIGN KEY ("tableId") REFERENCES "FloorTable" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_Reservation" ("barId", "createdAt", "customerEmail", "customerName", "guestCount", "id", "notes", "reservationAt", "status") SELECT "barId", "createdAt", "customerEmail", "customerName", "guestCount", "id", "notes", "reservationAt", "status" FROM "Reservation";
DROP TABLE "Reservation";
ALTER TABLE "new_Reservation" RENAME TO "Reservation";
CREATE INDEX "Reservation_barId_date_time_idx" ON "Reservation"("barId", "date", "time");
CREATE INDEX "Reservation_barId_reservationAt_idx" ON "Reservation"("barId", "reservationAt");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;
