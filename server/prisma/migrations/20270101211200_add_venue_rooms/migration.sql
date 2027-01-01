CREATE TABLE "VenueRoom" (
    "id" SERIAL NOT NULL,
    "barId" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "isDefault" BOOLEAN NOT NULL DEFAULT false,
    "archivedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "VenueRoom_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "VenueRoom_barId_name_key" ON "VenueRoom"("barId", "name");
CREATE INDEX "VenueRoom_barId_archivedAt_sortOrder_idx" ON "VenueRoom"("barId", "archivedAt", "sortOrder");

ALTER TABLE "FloorTable" ADD COLUMN "roomId" INTEGER;
CREATE INDEX "FloorTable_roomId_idx" ON "FloorTable"("roomId");

ALTER TABLE "VenueRoom"
ADD CONSTRAINT "VenueRoom_barId_fkey"
FOREIGN KEY ("barId") REFERENCES "Bar"("id")
ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "FloorTable"
ADD CONSTRAINT "FloorTable_roomId_fkey"
FOREIGN KEY ("roomId") REFERENCES "VenueRoom"("id")
ON DELETE SET NULL ON UPDATE CASCADE;

-- Keep legacy FloorTable.zone values during rollout. Backfill by mapping each venue's
-- existing stock areas to rooms, then assign roomId; keep it nullable until every table
-- has a mapping. The default room below is seeded per venue and remains renameable.
INSERT INTO "VenueRoom" ("barId", "name", "sortOrder", "isDefault", "createdAt", "updatedAt")
SELECT "id", 'Pääsali / Main Hall', 0, true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "Bar";
