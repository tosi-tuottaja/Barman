const { PrismaClient } = require("@prisma/client");

const prisma = new PrismaClient();

function dateOffset(days) {
  const date = new Date();
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function startsAt(date, time) {
  return new Date(`${date}T${time}:00.000Z`);
}

async function seedVenueForUser(user) {
  let venue = user.venue;
  if (!venue) {
    const defaultSlugExists = await prisma.venue.findUnique({ where: { slug: "velvet-room" } });
    venue = await prisma.venue.create({
      data: {
        ownerId: user.id,
        name: "Velvet Room",
        slug: defaultSlugExists ? `velvet-room-${user.id}` : "velvet-room",
      },
    });
  }

  let tables = await prisma.table.findMany({
    where: { venueId: venue.id },
    orderBy: { name: "asc" },
  });
  if (!tables.length) {
    await prisma.table.createMany({
      data: [
        { venueId: venue.id, name: "T-01", capacity: 2, zone: "Main Floor" },
        { venueId: venue.id, name: "T-02", capacity: 4, zone: "Main Floor" },
        { venueId: venue.id, name: "T-03", capacity: 6, zone: "Main Floor" },
        { venueId: venue.id, name: "T-04", capacity: 2, zone: "Bar" },
        { venueId: venue.id, name: "T-05", capacity: 4, zone: "Bar" },
        { venueId: venue.id, name: "T-06", capacity: 6, zone: "Terrace" },
        { venueId: venue.id, name: "T-07", capacity: 2, zone: "Terrace" },
        { venueId: venue.id, name: "T-08", capacity: 4, zone: "Terrace" },
      ],
    });
    tables = await prisma.table.findMany({
      where: { venueId: venue.id },
      orderBy: { name: "asc" },
    });
  }

  const menuCount = await prisma.menuItem.count({ where: { venueId: venue.id } });
  if (!menuCount) {
    await prisma.menuItem.createMany({
      data: [
        { venueId: venue.id, name: "Old Fashioned", category: "Cocktails", description: "Bourbon, bitters, and a touch of sugar.", price: 13.5, priceCents: 1350 },
        { venueId: venue.id, name: "Espresso Martini", category: "Cocktails", description: "Vodka, fresh espresso, and coffee liqueur.", price: 11, priceCents: 1100 },
        { venueId: venue.id, name: "Gin & Tonic", category: "Cocktails", description: "Dry gin, crisp tonic, and lime.", price: 6.5, priceCents: 650 },
        { venueId: venue.id, name: "House Lemonade", category: "Non-alcoholic", description: "Fresh lemon, soda, and garden mint.", price: 6.5, priceCents: 650 },
      ],
    });
  }

  const eventCount = await prisma.event.count({ where: { venueId: venue.id } });
  if (!eventCount) {
    const upcomingEvents = [
      { title: "Friday Sessions", date: dateOffset(3), time: "21:00", description: "A late-night set of soulful house and signature cocktails." },
      { title: "After Hours: Guest Selectors", date: dateOffset(10), time: "22:00", description: "Local selectors take over the Velvet Room decks." },
    ];
    await prisma.event.createMany({
      data: upcomingEvents.map((event) => ({
        ...event,
        venueId: venue.id,
        startsAt: startsAt(event.date, event.time),
        published: true,
      })),
    });
  }

  const reservationCount = await prisma.reservation.count({ where: { venueId: venue.id } });
  if (!reservationCount && tables.length >= 3) {
    const today = dateOffset(0);
    const sampleReservations = [
      { table: tables[0], guestName: "Aino Korhonen", guestEmail: "aino@example.test", guestPhone: null, partySize: 2, time: "18:00", status: "CONFIRMED", notes: "Window table if available." },
      { table: tables[1], guestName: "Mika Laine", guestEmail: null, guestPhone: "+358401234567", partySize: 4, time: "19:00", status: "PENDING", notes: null },
      { table: tables[2], guestName: "Sofia Niemi", guestEmail: "sofia@example.test", guestPhone: null, partySize: 5, time: "20:00", status: "SEATED", notes: "Birthday dinner." },
    ];
    await prisma.reservation.createMany({
      data: sampleReservations.map((reservation) => ({
        venueId: venue.id,
        tableId: reservation.table.id,
        guestName: reservation.guestName,
        guestEmail: reservation.guestEmail,
        guestPhone: reservation.guestPhone,
        partySize: reservation.partySize,
        date: today,
        time: reservation.time,
        reservationAt: startsAt(today, reservation.time),
        status: reservation.status,
        notes: reservation.notes,
      })),
    });
    await prisma.table.update({
      where: { id: tables[2].id },
      data: { status: "OCCUPIED" },
    });
  }
}

async function main() {
  const users = await prisma.user.findMany({ include: { venue: true } });
  for (const user of users) {
    await seedVenueForUser(user);
  }
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
