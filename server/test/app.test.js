const assert = require("node:assert/strict");
const { after, before, test } = require("node:test");
const app = require("../src/app");
const prisma = require("../src/db");

let server;
let baseUrl;
let cookie;

before(async () => {
  await prisma.$connect();
  server = app.listen(0);
  await new Promise((resolve) => server.once("listening", resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}/api`;
});

after(async () => {
  if (server) {
    await new Promise((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    });
  }

  await app.locals.close();
});

async function request(path, { method = "GET", body, authenticated = true } = {}) {
  const headers = {};
  const options = { method, headers };

  if (body !== undefined) {
    headers["Content-Type"] = "application/json";
    options.body = JSON.stringify(body);
  }

  if (authenticated && cookie) {
    headers.Cookie = cookie;
  }

  const response = await fetch(`${baseUrl}${path}`, options);
  const setCookie = response.headers.get("set-cookie");
  if (setCookie) cookie = setCookie.split(";")[0];
  return response;
}

async function responseJson(response) {
  return response.json();
}

test("API supports the authenticated venue-management lifecycle", async () => {
  const health = await request("/health", { authenticated: false });
  assert.equal(health.status, 200);
  assert.deepEqual(await responseJson(health), {
    status: "ok",
    application: "BARMAN",
  });
  assert.equal(health.headers.get("x-content-type-options"), "nosniff");
  assert.equal(health.headers.get("x-frame-options"), "SAMEORIGIN");
  assert.equal(health.headers.get("referrer-policy"), "strict-origin-when-cross-origin");

  const databaseHealth = await request("/health/database", { authenticated: false });
  assert.equal(databaseHealth.status, 200);

  const unauthorized = await request("/reservations", { authenticated: false });
  assert.equal(unauthorized.status, 401);

  const malformedJson = await fetch(`${baseUrl}/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: "{",
  });
  assert.equal(malformedJson.status, 400);
  assert.deepEqual(await responseJson(malformedJson), {
    error: "Request body contains invalid JSON.",
  });

  const registration = await request("/register", {
    method: "POST",
    authenticated: false,
    body: {
      name: "First Owner",
      email: "FIRST@example.test",
      password: "example-password",
      barName: "First Café",
      promoCode: process.env.PROMO_CODE,
    },
  });
  assert.equal(registration.status, 201);
  const registered = await responseJson(registration);
  assert.equal(registered.user.email, "first@example.test");
  assert.equal(registered.user.passwordHash, undefined);
  assert.equal(registered.bar.slug, "first-cafe");

  const session = await request("/auth/me");
  assert.equal(session.status, 200);
  assert.equal((await responseJson(session)).user.name, "First Owner");
  assert.equal((await request("/bar")).status, 200);

  const venueSettings = await request("/venue");
  const registeredVenue = (await responseJson(venueSettings)).venue;
  assert.equal(registeredVenue.slug, "first-cafe");
  assert.equal(registeredVenue.plan, "PILOT");
  assert.ok((new Date(registeredVenue.trialEndsAt).getTime() - Date.now()) / 86400000 > 59);
  const venueUpdate = await request("/venue", {
    method: "PUT",
    body: {
      headline: "A new night out",
      externalWebsiteUrl: "https://first-cafe.example.test",
      heroImageUrl: `data:image/jpeg;base64,${Buffer.from("compressed-jpeg").toString("base64")}`,
      sectionsConfig: {
        sections: [],
        customCss: "body{background:url(javascript:alert(1))}<style>@import url(https://bad.example);</style>",
      },
    },
  });
  const updatedVenue = (await responseJson(venueUpdate)).venue;
  assert.equal(updatedVenue.headline, "A new night out");
  assert.equal(updatedVenue.externalWebsiteUrl, "https://first-cafe.example.test");
  assert.match(updatedVenue.heroImageUrl, /^data:image\/jpeg;base64,/);
  const savedWebsiteConfig = JSON.parse(updatedVenue.sectionsConfig);
  assert.doesNotMatch(savedWebsiteConfig.customCss, /[<>]|javascript\s*:|@import/i);

  const invalidExternalWebsiteUrl = await request("/venue", {
    method: "PUT",
    body: { externalWebsiteUrl: "javascript:alert(1)" },
  });
  assert.equal(invalidExternalWebsiteUrl.status, 400);

  const invalidInlineImage = await request("/venue", {
    method: "PUT",
    body: { heroImageUrl: "data:text/html;base64,PHNjcmlwdD4=" },
  });
  assert.equal(invalidInlineImage.status, 400);

  const liveTableCreation = await request("/tables", {
    method: "POST",
    body: { name: "N-01", capacity: 4, zone: "Bar" },
  });
  assert.equal(liveTableCreation.status, 201);
  const liveTable = (await responseJson(liveTableCreation)).table;
  const liveTableUpdate = await request(`/tables/${liveTable.id}`, {
    method: "PATCH",
    body: { zone: "Terrace", capacity: 6 },
  });
  assert.equal((await responseJson(liveTableUpdate)).table.zone, "Terrace");

  const publicDate = new Date(Date.now() + 4 * 86400000).toISOString().slice(0, 10);
  const availability = await request(`/public/first-cafe/availability?date=${publicDate}&partySize=2`, {
    authenticated: false,
  });
  assert.equal((await responseJson(availability)).slots[0].available, true);

  const liveBookingResponse = await request("/public/first-cafe/reservations", {
    method: "POST",
    authenticated: false,
    body: {
      guestName: "Live Guest",
      guestPhone: "+358401234567",
      partySize: 2,
      date: publicDate,
      time: "18:00",
    },
  });
  assert.equal(liveBookingResponse.status, 201);
  const liveBookingData = await responseJson(liveBookingResponse);
  assert.equal(liveBookingData.venueName, "First Café");
  const liveBooking = liveBookingData.reservation;
  assert.equal(liveBooking.status, "CONFIRMED");
  assert.equal((await responseJson(await request("/public/default", { authenticated: false }))).venue.slug, "first-cafe");
  const bookedAvailability = await request(`/public/first-cafe/availability?date=${publicDate}&partySize=2`, {
    authenticated: false,
  });
  assert.equal((await responseJson(bookedAvailability)).slots[2].available, false);

  const largeGroupTableResponse = await request("/tables", {
    method: "POST",
    body: { name: "L-01", capacity: 8, zone: "Main Floor" },
  });
  assert.equal(largeGroupTableResponse.status, 201);
  const largeGroupTable = (await responseJson(largeGroupTableResponse)).table;
  const largeGroupBookingResponse = await request("/public/first-cafe/reservations", {
    method: "POST",
    authenticated: false,
    body: {
      guestName: "Large Group Guest",
      guestPhone: "+358401234568",
      partySize: 7,
      date: publicDate,
      time: "20:00",
    },
  });
  assert.equal(largeGroupBookingResponse.status, 201);
  const largeGroupBooking = (await responseJson(largeGroupBookingResponse)).reservation;
  assert.equal(largeGroupBooking.status, "PENDING");
  assert.equal((await request(`/reservations/${largeGroupBooking.id}`, { method: "DELETE" })).status, 200);
  assert.equal((await request(`/tables/${largeGroupTable.id}`, { method: "DELETE" })).status, 200);
  assert.equal((await request(`/reservations/${liveBooking.id}`, { method: "DELETE" })).status, 200);

  const liveEventCreation = await request("/events", {
    method: "POST",
    body: { title: "Thursday Jazz", date: publicDate, time: "20:30" },
  });
  assert.equal(liveEventCreation.status, 201);
  const liveEvent = (await responseJson(liveEventCreation)).event;
  const liveEventUpdate = await request(`/events/${liveEvent.id}`, {
    method: "PATCH",
    body: { time: "21:00" },
  });
  assert.equal((await responseJson(liveEventUpdate)).event.time, "21:00");
  assert.equal((await request(`/events/${liveEvent.id}`, { method: "DELETE" })).status, 200);

  const menuCreation = await request("/menu", {
    method: "POST",
    body: { name: "House lemonade", priceCents: 650, category: "Drinks" },
  });
  assert.equal(menuCreation.status, 201);
  const menuItem = (await responseJson(menuCreation)).menuItem;

  const invalidMenuUpdate = await request(`/menu/${menuItem.id}`, {
    method: "PATCH",
    body: { available: "false" },
  });
  assert.equal(invalidMenuUpdate.status, 400);

  const menuUpdate = await request(`/menu/${menuItem.id}`, {
    method: "PATCH",
    body: { available: false, price: 6.5 },
  });
  const updatedMenuItem = (await responseJson(menuUpdate)).menuItem;
  assert.equal(updatedMenuItem.available, false);
  assert.equal(updatedMenuItem.price, 6.5);
  const ownershipMenuCreation = await request("/menu", {
    method: "POST",
    body: { name: "Owner-only item", priceCents: 500 },
  });
  assert.equal(ownershipMenuCreation.status, 201);
  const ownershipMenuItem = (await responseJson(ownershipMenuCreation)).menuItem;

  const eventCreation = await request("/events", {
    method: "POST",
    body: {
      title: "Friday Sessions",
      startsAt: new Date(Date.now() + 86400000).toISOString(),
      published: true,
    },
  });
  assert.equal(eventCreation.status, 201);
  const event = (await responseJson(eventCreation)).event;

  const publicVenue = await request("/public/first-cafe", { authenticated: false });
  assert.equal(publicVenue.status, 200);
  const publicResponseData = await responseJson(publicVenue);
  assert.equal(publicResponseData.venue.externalWebsiteUrl, "https://first-cafe.example.test");
  const publicData = publicResponseData.bar;
  assert.deepEqual(publicData.menuItems.map((item) => item.name), ["Owner-only item"]);
  assert.equal(publicData.events[0].title, "Friday Sessions");
  assert.equal(publicData.ownerId, undefined);

  const publicReservation = await request("/public/first-cafe/reservations", {
    method: "POST",
    authenticated: false,
    body: {
      customerName: "Public Guest",
      customerEmail: "public@example.test",
      reservationAt: new Date(Date.now() + 259200000).toISOString(),
      guestCount: 2,
    },
  });
  assert.equal(publicReservation.status, 201);

  const floorPlanCreation = await request("/floor-plan", {
    method: "POST",
    body: { name: "T-01", seats: 4 },
  });
  assert.equal(floorPlanCreation.status, 201);
  const table = (await responseJson(floorPlanCreation)).table;

  const floorPlanUpdate = await request(`/floor-plan/${table.id}`, {
    method: "PATCH",
    body: { status: "RESERVED" },
  });
  assert.equal((await responseJson(floorPlanUpdate)).table.status, "RESERVED");
  const duplicateTable = await request("/floor-plan", {
    method: "POST",
    body: { name: "T-01", seats: 4 },
  });
  assert.equal(duplicateTable.status, 409);

  const reservationCreation = await request("/reservations", {
    method: "POST",
    body: {
      customerName: "Guest One",
      customerEmail: "guest@example.test",
      reservationAt: new Date(Date.now() + 172800000).toISOString(),
      guestCount: 3,
      notes: "Window seat",
    },
  });
  assert.equal(reservationCreation.status, 201);
  const reservation = (await responseJson(reservationCreation)).reservation;

  const reservationUpdate = await request(`/reservations/${reservation.id}`, {
    method: "PATCH",
    body: { status: "CONFIRMED" },
  });
  assert.equal((await responseJson(reservationUpdate)).reservation.status, "CONFIRMED");
  const reservations = await request("/reservations");
  assert.equal((await responseJson(reservations)).reservations.length, 2);

  const seatedReservationResponse = await request("/reservations", {
    method: "POST",
    body: {
      guestName: "Walk-in Guest",
      partySize: 2,
      date: publicDate,
      time: "17:00",
      tableId: liveTable.id,
      status: "SEATED",
    },
  });
  assert.equal(seatedReservationResponse.status, 201);
  const seatedReservation = (await responseJson(seatedReservationResponse)).reservation;
  const liveTables = (await responseJson(await request("/tables"))).tables;
  assert.equal(liveTables.find((item) => item.id === liveTable.id).status, "OCCUPIED");
  const seatedUpdate = await request(`/reservations/${seatedReservation.id}`, {
    method: "PATCH",
    body: { status: "COMPLETED", time: "17:30", partySize: 3, notes: "Checked out" },
  });
  const completedReservation = (await responseJson(seatedUpdate)).reservation;
  assert.equal(completedReservation.status, "COMPLETED");
  assert.equal(completedReservation.time, "17:30");
  assert.equal(completedReservation.partySize, 3);
  assert.equal((await responseJson(await request("/tables"))).tables.find((item) => item.id === liveTable.id).status, "AVAILABLE");
  assert.equal((await request(`/reservations/${seatedReservation.id}`, { method: "DELETE" })).status, 200);
  assert.equal((await request(`/tables/${liveTable.id}`, { method: "DELETE" })).status, 200);

  const menuDelete = await request(`/menu/${menuItem.id}`, { method: "DELETE" });
  assert.equal(menuDelete.status, 200);
  const eventDelete = await request(`/events/${event.id}`, { method: "DELETE" });
  assert.equal(eventDelete.status, 200);
  const tableDelete = await request(`/floor-plan/${table.id}`, { method: "DELETE" });
  assert.equal(tableDelete.status, 200);

  const barSettingsUpdate = await request("/bar", {
    method: "PATCH",
    body: { description: "A neighborhood bar", accentColor: "#123456" },
  });
  assert.equal(barSettingsUpdate.status, 200);
  assert.equal((await responseJson(barSettingsUpdate)).bar.accentColor, "#123456");

  const secondRegistration = await request("/auth/register", {
    method: "POST",
    authenticated: false,
    body: {
      name: "Second Owner",
      email: "second@example.test",
      password: "example-password",
      barName: "Second Bar",
      promoCode: "not-a-pilot-code",
    },
  });
  assert.equal(secondRegistration.status, 201);

  const secondOwnerVenue = (await responseJson(await request("/venue"))).venue;
  assert.equal(secondOwnerVenue.plan, "UNPAID");
  assert.equal(secondOwnerVenue.trialEndsAt, null);

  const secondOwnerMenu = await request("/menu");
  assert.deepEqual((await responseJson(secondOwnerMenu)).menuItems, []);

  const offlineVenue = await request("/public/second-bar", { authenticated: false });
  assert.equal(offlineVenue.status, 402);
  assert.deepEqual(await responseJson(offlineVenue), { error: "VENUE_OFFLINE" });
  const offlineAvailability = await request(
    `/public/second-bar/availability?date=${new Date(Date.now() + 5 * 86400000).toISOString().slice(0, 10)}&partySize=2`,
    { authenticated: false },
  );
  assert.equal(offlineAvailability.status, 402);

  const unavailableBooking = await request("/public/second-bar/reservations", {
    method: "POST",
    authenticated: false,
    body: {
      guestName: "No Table Guest",
      guestPhone: "+358401112233",
      partySize: 2,
      date: new Date(Date.now() + 5 * 86400000).toISOString().slice(0, 10),
      time: "18:00",
    },
  });
  assert.equal(unavailableBooking.status, 402);
  assert.deepEqual(await responseJson(unavailableBooking), { error: "VENUE_OFFLINE" });

  await prisma.venue.update({
    where: { id: secondOwnerVenue.id },
    data: { plan: "PILOT", trialEndsAt: new Date(Date.now() - 1000) },
  });
  const expiredPilotVenue = await request("/public/second-bar", { authenticated: false });
  assert.equal(expiredPilotVenue.status, 402);
  const expiredPilotBooking = await request("/public/second-bar/reservations", {
    method: "POST",
    authenticated: false,
    body: {
      guestName: "Expired Pilot Guest",
      guestPhone: "+358401112233",
      partySize: 2,
      date: new Date(Date.now() + 5 * 86400000).toISOString().slice(0, 10),
      time: "18:00",
    },
  });
  assert.equal(expiredPilotBooking.status, 402);

  await prisma.venue.update({
    where: { id: secondOwnerVenue.id },
    data: { plan: "ACTIVE" },
  });
  const noAvailableTable = await request("/public/second-bar/reservations", {
    method: "POST",
    authenticated: false,
    body: {
      guestName: "No Table Guest",
      guestPhone: "+358401112233",
      partySize: 2,
      date: new Date(Date.now() + 5 * 86400000).toISOString().slice(0, 10),
      time: "18:00",
    },
  });
  assert.equal(noAvailableTable.status, 409);

  const bookingDate = new Date(Date.now() + 6 * 86400000).toISOString().slice(0, 10);
  let bookingLimitReached = false;
  for (let attempt = 0; attempt < 20; attempt += 1) {
    const response = await request("/public/second-bar/reservations", {
      method: "POST",
      authenticated: false,
      body: {
        guestName: "Rate Limit Guest",
        guestPhone: "+358401112234",
        partySize: 2,
        date: bookingDate,
        time: "18:00",
      },
    });
    if (response.status === 429) {
      bookingLimitReached = true;
      break;
    }
    assert.equal(response.status, 409);
  }
  assert.equal(bookingLimitReached, true);

  const demoDate = new Date(Date.now() + 4 * 86400000).toISOString().slice(0, 10);
  const demoAvailability = await request(`/public/demo/availability?date=${demoDate}&partySize=2`, {
    authenticated: false,
  });
  assert.equal(demoAvailability.status, 200);
  assert.equal((await responseJson(demoAvailability)).slots[0].available, true);
  const demoPage = await request("/public/velvet-room", { authenticated: false });
  assert.equal(demoPage.status, 200);
  const demoVenue = (await responseJson(demoPage)).venue;
  assert.equal(demoVenue.name, "Barman Ravintola");
  assert.equal(demoVenue.slug, "barman-ravintola");
  const legacyDemo = await request("/public/velvet-room", { authenticated: false });
  assert.equal((await responseJson(legacyDemo)).venue.slug, "barman-ravintola");
  const persistedDemo = await prisma.venue.findUnique({ where: { slug: "barman-ravintola" } });
  assert.equal(persistedDemo.plan, "ACTIVE");
  assert.equal(await prisma.table.count({ where: { venueId: persistedDemo.id } }), 8);
  assert.equal(await prisma.menuItem.count({ where: { venueId: persistedDemo.id } }), 5);
  assert.equal(await prisma.event.count({ where: { venueId: persistedDemo.id } }), 2);
  assert.equal(await prisma.reservation.count({ where: { venueId: persistedDemo.id } }), 3);

  const crossVenueUpdate = await request(`/menu/${ownershipMenuItem.id}`, {
    method: "PATCH",
    body: { name: "Not yours" },
  });
  assert.equal(crossVenueUpdate.status, 404);

  const logout = await request("/auth/logout", { method: "POST", body: {} });
  assert.equal(logout.status, 200);

  const expiredSession = await request("/auth/me");
  assert.equal(expiredSession.status, 401);

  const failedLogin = await request("/login", {
    method: "POST",
    authenticated: false,
    body: { email: "second@example.test", password: "incorrect" },
  });
  assert.equal(failedLogin.status, 401);

  let authLimitReached = false;
  for (let attempt = 0; attempt < 20; attempt += 1) {
    const response = await request("/auth/login", {
      method: "POST",
      authenticated: false,
      body: { email: "unknown@example.test", password: "incorrect-password" },
    });
    if (response.status === 429) {
      authLimitReached = true;
      break;
    }
  }
  assert.equal(authLimitReached, true);

  const demoLogin = await request("/demo-login", {
    method: "POST",
    body: {},
    authenticated: false,
  });
  assert.equal(demoLogin.status, 200);
  assert.equal(demoLogin.headers.get("ratelimit-limit"), "10");
  assert.equal((await responseJson(demoLogin)).user.email, "demo@barman.fi");
  const demoSession = await request("/auth/me");
  assert.equal(demoSession.status, 200);
  assert.equal((await responseJson(demoSession)).user.email, "demo@barman.fi");
  assert.equal((await responseJson(await request("/venue"))).venue.slug, "barman-ravintola");

  const apiNotFound = await request("/not-a-route", { authenticated: false });
  assert.equal(apiNotFound.status, 404);
  assert.deepEqual(await responseJson(apiNotFound), { error: "API endpoint not found." });
});
