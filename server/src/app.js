
const express = require("express");
const cors = require("cors");
const session = require("express-session");
const bcrypt = require("bcryptjs");
const { randomBytes, randomUUID } = require("node:crypto");
const path = require("node:path");
require("dotenv").config();

const prisma = require("./db");
const PrismaSessionStore = require("./session-store");
const {
  isObject,
  normalizedEmail,
  optionalString,
  positiveId,
  trimmedString,
  validDate,
  validHttpUrl,
} = require("./validation");

const app = express();
const sessionStore = new PrismaSessionStore({ prisma });

const sessionSecret = process.env.SESSION_SECRET;

if (!sessionSecret || sessionSecret.length < 32) {
  throw new Error("SESSION_SECRET must be set to at least 32 characters.");
}

app.set("trust proxy", 1);

app.use((req, res, next) => {
  res.set("X-Content-Type-Options", "nosniff");
  res.set("X-Frame-Options", "SAMEORIGIN");
  res.set("Referrer-Policy", "strict-origin-when-cross-origin");
  next();
});

function createRateLimiter(limit, windowMs, errorMessage) {
  const requestsByIp = new Map();
  let requestCount = 0;

  return (req, res, next) => {
    const now = Date.now();
    const ip = req.ip || req.socket.remoteAddress || "unknown";
    let bucket = requestsByIp.get(ip);

    if (!bucket || bucket.resetAt <= now) {
      bucket = { count: 0, resetAt: now + windowMs };
      requestsByIp.set(ip, bucket);
    }

    requestCount += 1;
    if (requestCount % 100 === 0) {
      for (const [storedIp, storedBucket] of requestsByIp) {
        if (storedBucket.resetAt <= now) requestsByIp.delete(storedIp);
      }
    }

    res.set("RateLimit-Limit", String(limit));
    res.set("RateLimit-Remaining", String(Math.max(0, limit - bucket.count)));
    res.set("RateLimit-Reset", String(Math.ceil(bucket.resetAt / 1000)));
    if (bucket.count >= limit) {
      res.set("Retry-After", String(Math.max(1, Math.ceil((bucket.resetAt - now) / 1000))));
      return res.status(429).json({ error: errorMessage });
    }

    bucket.count += 1;
    res.set("RateLimit-Remaining", String(limit - bucket.count));
    next();
  };
}

const authRateLimiter = createRateLimiter(15, 15 * 60 * 1000, "Too many sign-in or registration attempts. Try again later.");
const demoLoginRateLimiter = createRateLimiter(10, 15 * 60 * 1000, "Too many demo sign-in attempts. Try again later.");
const publicBookingRateLimiter = createRateLimiter(10, 15 * 60 * 1000, "Too many booking requests. Try again later.");

const allowedOrigins = (process.env.CLIENT_URL || "http://localhost:5173")
  .split(",")
  .map((origin) => origin.trim())
  .filter(Boolean);

app.use(cors({
  origin(origin, callback) {
    callback(null, !origin || allowedOrigins.includes(origin));
  },
  credentials: true,
}));

app.use(express.json({ limit: "1mb" }));

app.use((req, res, next) => {
  if (["POST", "PUT", "PATCH"].includes(req.method) && !isObject(req.body)) {
    return res.status(400).json({ error: "Request body must be a JSON object." });
  }

  next();
});

app.use(session({
  name: "barman.sid",
  store: sessionStore,
  secret: sessionSecret,
  resave: false,
  saveUninitialized: false,
  cookie: {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    maxAge: 1000 * 60 * 60 * 24 * 7,
  },
}));

function requireAuth(req, res, next) {
  if (!req.session.userId) {
    return res.status(401).json({ error: "Please log in first." });
  }

  next();
}

function makeSlug(value) {
  return value
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

function publicBar(bar) {
  return {
    id: bar.id,
    name: bar.name,
    slug: bar.slug,
    description: bar.description,
    address: bar.address,
    accentColor: bar.accentColor,
    backgroundColor: bar.bgColor,
    logoUrl: bar.heroImageUrl,
  };
}

function defaultVenueData(ownerId, name = "Velvet Room", slug = "velvet-room") {
  return {
    name,
    slug,
    ownerId,
  };
}

function validDateString(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function validTimeString(value) {
  return typeof value === "string" && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value);
}

function sanitizeCustomCss(value) {
  return value
    .replace(/[<>]/g, "")
    .replace(/javascript\s*:/gi, "")
    .replace(/@import\b/gi, "");
}

function timeInMinutes(value) {
  const [hours, minutes] = value.split(":").map(Number);
  return hours * 60 + minutes;
}

function reservationDateTime(date, time) {
  return new Date(`${date}T${time}:00`);
}

function reservationResponse(reservation) {
  return {
    ...reservation,
    customerName: reservation.guestName,
    customerEmail: reservation.guestEmail,
    guestCount: reservation.partySize,
  };
}

async function venueForSession(req) {
  const user = await prisma.user.findUnique({
    where: { id: req.session.userId },
    include: { venue: true },
  });

  if (!user) {
    throw new Error("Authenticated user no longer exists.");
  }

  let venue = user.venue;
  if (!venue) {
    venue = await prisma.venue.create({
      data: defaultVenueData(user.id, "My Venue", `venue-${user.id}`),
    });
  }

  req.session.barId = venue.id;
  return venue;
}

function establishSession(req, user, venue) {
  return new Promise((resolve, reject) => {
    req.session.regenerate((regenerateError) => {
      if (regenerateError) {
        reject(regenerateError);
        return;
      }

      req.session.userId = user.id;
      req.session.barId = venue.id;
      req.session.save((saveError) => {
        if (saveError) {
          reject(saveError);
          return;
        }
        resolve();
      });
    });
  });
}

function handleError(res, error) {
  if (error.code === "P2002") {
    return res.status(409).json({ error: "That value is already in use." });
  }

  if (error.code === "P2025") {
    return res.status(404).json({ error: "Item not found." });
  }

  console.error(error);
  return res.status(500).json({ error: "Something went wrong on the server." });
}

// HEALTH

app.get("/api/health", (req, res) => {
  res.json({ status: "ok", application: "BARMAN" });
});

app.get("/api/health/database", async (req, res) => {
  try {
    await prisma.$queryRaw`SELECT 1`;
    res.json({ status: "ok", database: "connected" });
  } catch (error) {
    handleError(res, error);
  }
});

// AUTHENTICATION

app.post("/api/demo-login", demoLoginRateLimiter, async (req, res) => {
  try {
    const venue = await publicVenueBySlug("barman-ravintola");
    const email = "demo@barman.fi";
    const passwordHash = await bcrypt.hash(randomBytes(32).toString("hex"), 12);
    let user = await prisma.user.upsert({
      where: { email },
      create: { name: "BARMAN Demo", email, passwordHash },
      update: {},
    });

    await prisma.$transaction(async (transaction) => {
      const currentVenue = await transaction.venue.findUnique({
        where: { ownerId: user.id },
      });
      if (currentVenue && currentVenue.id !== venue.id) {
        const replacementOwner = await transaction.user.create({
          data: {
            name: "BARMAN Demo Venue Owner",
            email: `demo-owner-${randomUUID()}@barman.invalid`,
            passwordHash: await bcrypt.hash(randomBytes(32).toString("hex"), 12),
          },
        });
        await transaction.venue.update({
          where: { id: currentVenue.id },
          data: { ownerId: replacementOwner.id },
        });
      }

      await transaction.venue.update({
        where: { id: venue.id },
        data: { ownerId: user.id },
      });
    });

    user = await prisma.user.findUnique({
      where: { email },
      include: { venue: true },
    });
    await establishSession(req, user, user.venue);
    res.status(200).json({
      user: { id: user.id, name: user.name, email: user.email },
      bar: publicBar(user.venue),
    });
  } catch (error) {
    handleError(res, error);
  }
});

app.post(["/api/auth/register", "/api/register"], authRateLimiter, async (req, res) => {
  try {
    const { name, email, password, barName, promoCode } = req.body;
    if (promoCode !== undefined && (typeof promoCode !== "string" || promoCode.length > 100)) {
      return res.status(400).json({ error: "Promo code must be a string of 100 characters or fewer." });
    }
    const submittedPromoCode = typeof promoCode === "string" ? promoCode.trim() : "";
    const configuredPromoCode = process.env.PROMO_CODE?.trim() || "";
    const isPilot = Boolean(
      configuredPromoCode
      && submittedPromoCode
      && submittedPromoCode.toLowerCase() === configuredPromoCode.toLowerCase(),
    );

    const cleanName = trimmedString(name, 100);
    const cleanEmail = normalizedEmail(email);
    const cleanBarName = trimmedString(barName, 120);

    if (!cleanName || !cleanEmail || !cleanBarName) {
      return res.status(400).json({ error: "Please fill in every field." });
    }

    if (typeof password !== "string" || password.length < 8 || password.length > 128) {
      return res.status(400).json({
        error: "Password must contain between 8 and 128 characters.",
      });
    }

    const slug = makeSlug(cleanBarName);

    if (!slug) {
      return res.status(400).json({ error: "Please enter a valid bar name." });
    }

    const passwordHash = await bcrypt.hash(password, 12);

    const trialEndsAt = isPilot
      ? new Date(Date.now() + 60 * 24 * 60 * 60 * 1000)
      : null;
    const user = await prisma.user.create({
      data: {
        name: cleanName,
        email: cleanEmail,
        passwordHash,
        venue: {
          create: {
            name: cleanBarName,
            slug,
            plan: isPilot ? "PILOT" : "UNPAID",
            trialEndsAt,
          },
        },
      },
      include: { venue: true },
    });

    await establishSession(req, user, user.venue);

    res.status(201).json({
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
      },
      bar: publicBar(user.venue),
    });
  } catch (error) {
    handleError(res, error);
  }
});

app.post(["/api/auth/login", "/api/login"], authRateLimiter, async (req, res) => {
  try {
    const { email, password } = req.body;
    const cleanEmail = normalizedEmail(email);

    if (!cleanEmail || typeof password !== "string" || !password || password.length > 128) {
      return res.status(400).json({ error: "Email and password are required." });
    }

    const user = await prisma.user.findUnique({
      where: { email: cleanEmail },
      include: { venue: true },
    });

    if (!user || !user.venue) {
      return res.status(401).json({ error: "Invalid email or password." });
    }

    const passwordMatches = await bcrypt.compare(password, user.passwordHash);

    if (!passwordMatches) {
      return res.status(401).json({ error: "Invalid email or password." });
    }

    await establishSession(req, user, user.venue);

    res.json({
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
      },
      bar: publicBar(user.venue),
    });
  } catch (error) {
    handleError(res, error);
  }
});

app.get("/api/auth/me", requireAuth, async (req, res) => {
  try {
    const user = await prisma.user.findUnique({
      where: { id: req.session.userId },
      include: { venue: true },
    });

    if (!user || !user.venue) {
      return req.session.destroy((error) => {
        if (error) {
          return res.status(500).json({ error: "Could not clear the invalid session." });
        }

        res.clearCookie("barman.sid", {
          httpOnly: true,
          sameSite: "lax",
          secure: process.env.NODE_ENV === "production",
        });
        return res.status(401).json({ error: "Session is no longer valid." });
      });
    }

    res.json({
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
      },
      bar: publicBar(user.venue),
    });
  } catch (error) {
    handleError(res, error);
  }
});

app.post("/api/auth/logout", (req, res) => {
  req.session.destroy((error) => {
    if (error) {
      return res.status(500).json({ error: "Could not log out." });
    }

    res.clearCookie("barman.sid", {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
    });
    res.json({ message: "Logged out." });
  });
});

// PUBLIC VENUE WEBSITE

async function publicVenueBySlug(slug) {
  if (["barman-ravintola", "velvet-room", "demo"].includes(slug)) {
    return await prisma.venue.findUnique({ where: { slug: "barman-ravintola" } })
      || seedDemoVenue();
  }

  const venue = slug === "default"
    ? null
    : await prisma.venue.findUnique({ where: { slug } });
  return venue || prisma.venue.findFirst({ orderBy: { id: "asc" } });
}

function dateOffset(days) {
  const date = new Date();
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

async function seedDemoVenue() {
  try {
    return await prisma.$transaction(async (transaction) => {
      const existing = await transaction.venue.findUnique({ where: { slug: "barman-ravintola" } });
      if (existing) return existing;

      const owner = await transaction.user.create({
        data: {
          name: "BARMAN Demo",
          email: `demo-${randomUUID()}@barman.invalid`,
          passwordHash: await bcrypt.hash(randomBytes(32).toString("hex"), 12),
        },
      });
      const venue = await transaction.venue.create({
        data: {
          ...defaultVenueData(owner.id, "Barman Ravintola", "barman-ravintola"),
          headline: "Illan parhaat maut ja tunnelma.",
          subheadline: "Käsintehtyjä cocktaileja, sesongin annoksia ja rentoa yhdessäoloa Helsingin sydämessä.",
          address: "Esimerkkikatu 12, 00100 Helsinki",
          heroImageUrl: "/demo-hero.jpg",
          openingHours: "Ti–To 16–00, Pe–La 16–02",
          accentColor: "#D5A34B",
          bgColor: "#111315",
          plan: "ACTIVE",
          trialEndsAt: null,
        },
      });

      const tableDefinitions = [
        ["T-01", 2, "Main Floor"],
        ["T-02", 4, "Main Floor"],
        ["T-03", 4, "Main Floor"],
        ["T-04", 6, "Main Floor"],
        ["T-05", 2, "Bar"],
        ["T-06", 4, "Bar"],
        ["T-07", 4, "Terrace"],
        ["T-08", 6, "Terrace"],
      ];
      const tables = [];
      for (const [name, capacity, zone] of tableDefinitions) {
        tables.push(await transaction.table.create({
          data: { venueId: venue.id, name, capacity, zone },
        }));
      }

      const menuDefinitions = [
        ["Old Fashioned / Vanhanaikainen", "Cocktails", "Bourbon, bitters and orange.", 13.5],
        ["Espresso Martini", "Cocktails", "Vodka, fresh espresso and coffee liqueur.", 11],
        ["Nordic Gin & Tonic / Pohjoinen G&T", "Cocktails", "Finnish gin, tonic and seasonal botanicals.", 12],
        ["Salmon Toast / Lohileipä", "Food", "Smoked salmon, dill and rye bread.", 12.5],
        ["House Lemonade / Talon limonadi", "Non-alcoholic", "Fresh lemon, herbs and sparkling water.", 6.5],
      ];
      for (const [name, category, description, price] of menuDefinitions) {
        await transaction.menuItem.create({
          data: {
            venueId: venue.id,
            name,
            category,
            description,
            price,
            priceCents: Math.round(price * 100),
          },
        });
      }

      const eventDefinitions = [
        ["Friday Jazz Sessions / Perjantain jazz", 5, "20:00", "Live jazz and late-night cocktails."],
        ["Nordic Cocktail Night / Pohjoinen cocktail-ilta", 12, "19:00", "A tasting flight inspired by Finnish ingredients."],
      ];
      for (const [title, daysAhead, time, description] of eventDefinitions) {
        const date = dateOffset(daysAhead);
        await transaction.event.create({
          data: {
            venueId: venue.id,
            title,
            description,
            date,
            time,
            startsAt: new Date(`${date}T${time}:00.000Z`),
            published: true,
          },
        });
      }

      const bookingDate = dateOffset(1);
      for (const [index, time] of ["18:00", "19:00", "20:00"].entries()) {
        await transaction.reservation.create({
          data: {
            venueId: venue.id,
            tableId: tables[index].id,
            guestName: ["Aino Virtanen", "Mikael Laine", "Sofia Korhonen"][index],
            guestEmail: `guest${index + 1}@example.test`,
            partySize: [2, 4, 3][index],
            date: bookingDate,
            time,
            status: "CONFIRMED",
            reservationAt: new Date(`${bookingDate}T${time}:00.000Z`),
            notes: index === 1 ? "Window seat" : null,
          },
        });
      }

      return venue;
    });
  } catch (error) {
    if (error.code === "P2002") {
      const existing = await prisma.venue.findUnique({ where: { slug: "barman-ravintola" } });
      if (existing) return existing;
    }
    throw error;
  }
}

function isVenueOffline(venue) {
  if (venue.slug === "barman-ravintola") return false;
  if (venue.plan === "UNPAID") return true;
  return ["TRIAL", "PILOT"].includes(venue.plan)
    && venue.trialEndsAt
    && venue.trialEndsAt.getTime() < Date.now();
}

function sendVenueOffline(res) {
  return res.status(402).json({ error: "VENUE_OFFLINE" });
}

app.get("/api/public/:slug", async (req, res) => {
  try {
    const venueRecord = await publicVenueBySlug(req.params.slug);
    if (!venueRecord) {
      return res.status(404).json({ error: "Venue not found." });
    }
    if (isVenueOffline(venueRecord)) return sendVenueOffline(res);

    const [menuItems, events] = await Promise.all([
      prisma.menuItem.findMany({
        where: { venueId: venueRecord.id, available: true },
        orderBy: { category: "asc" },
      }),
      prisma.event.findMany({
        where: { venueId: venueRecord.id, published: true, startsAt: { gte: new Date() } },
        orderBy: { startsAt: "asc" },
      }),
    ]);

    const venue = {
      id: venueRecord.id,
      name: venueRecord.name,
      slug: venueRecord.slug,
      headline: venueRecord.headline,
      subheadline: venueRecord.subheadline,
      address: venueRecord.address,
      openingHours: venueRecord.openingHours,
      externalWebsiteUrl: venueRecord.externalWebsiteUrl,
      heroImageUrl: venueRecord.heroImageUrl,
      accentColor: venueRecord.accentColor,
      bgColor: venueRecord.bgColor,
      sectionsConfig: venueRecord.sectionsConfig,
    };

    res.json({
      venue,
      menuItems,
      events,
      bar: {
        ...publicBar(venueRecord),
        menuItems,
        events,
      },
    });
  } catch (error) {
    handleError(res, error);
  }
});

app.get("/api/public/:slug/availability", async (req, res) => {
  try {
    const date = req.query.date;
    const partySize = Number(req.query.partySize);
    if (!validDateString(date) || !Number.isInteger(partySize) || partySize < 1 || partySize > 20) {
      return res.status(400).json({ error: "Provide a valid date and party size (1-20)." });
    }

    const venue = await publicVenueBySlug(req.params.slug);
    if (!venue) {
      return res.status(404).json({ error: "Venue not found." });
    }
    if (isVenueOffline(venue)) return sendVenueOffline(res);

    const [tables, reservations] = await Promise.all([
      prisma.table.findMany({
        where: { venueId: venue.id, capacity: { gte: partySize } },
        select: { id: true },
      }),
      prisma.reservation.findMany({
        where: { venueId: venue.id, date, status: { not: "CANCELLED" }, tableId: { not: null } },
        select: { tableId: true, time: true },
      }),
    ]);

    const slots = ["17:00", "17:30", "18:00", "18:30", "19:00", "19:30", "20:00", "20:30", "21:00", "21:30", "22:00"]
      .map((time) => {
        const start = timeInMinutes(time);
        const available = tables.some((table) => reservations.every((reservation) => (
          reservation.tableId !== table.id
          || !validTimeString(reservation.time)
          || start + 120 <= timeInMinutes(reservation.time)
          || timeInMinutes(reservation.time) + 120 <= start
        )));
        return { time, available };
      });

    res.json({ date, partySize, slots });
  } catch (error) {
    handleError(res, error);
  }
});

// PUBLIC RESERVATION FORM

app.post("/api/public/:slug/reservations", publicBookingRateLimiter, async (req, res) => {
  try {
    const name = trimmedString(req.body.guestName ?? req.body.customerName, 100);
    const rawEmail = req.body.guestEmail ?? req.body.customerEmail;
    const email = rawEmail ? normalizedEmail(rawEmail) : null;
    const phone = req.body.guestPhone ? trimmedString(req.body.guestPhone, 40) : null;
    const partySize = req.body.partySize ?? req.body.guestCount;
    const cleanNotes = optionalString(req.body.notes, 1000);
    let date = req.body.date;
    let time = req.body.time;

    if ((!validDateString(date) || !validTimeString(time)) && req.body.reservationAt !== undefined) {
      const legacyDate = validDate(req.body.reservationAt);
      if (legacyDate) {
        date = legacyDate.toISOString().slice(0, 10);
        time = `${String(legacyDate.getHours()).padStart(2, "0")}:${String(legacyDate.getMinutes()).padStart(2, "0")}`;
      }
    }

    if (
      !name
      || (rawEmail && !email)
      || (req.body.guestPhone && !phone)
      || (!email && !phone)
      || !validDateString(date)
      || !validTimeString(time)
      || !Number.isInteger(partySize)
      || partySize < 1
      || partySize > 20
      || cleanNotes === null
    ) {
      return res.status(400).json({ error: "Please provide a name, contact, valid date/time, and party size (1-20)." });
    }

    const startsAt = reservationDateTime(date, time);
    if (startsAt.getTime() <= Date.now()) {
      return res.status(400).json({ error: "Reservation date and time must be in the future." });
    }

    const venue = await publicVenueBySlug(req.params.slug);
    if (!venue) {
      return res.status(404).json({ error: "Venue not found." });
    }
    if (isVenueOffline(venue)) return sendVenueOffline(res);

    const [tables, reservations] = await Promise.all([
      prisma.table.findMany({
        where: { venueId: venue.id, capacity: { gte: partySize } },
        orderBy: [{ capacity: "asc" }, { name: "asc" }],
      }),
      prisma.reservation.findMany({
        where: { venueId: venue.id, date, status: { not: "CANCELLED" }, tableId: { not: null } },
        select: { tableId: true, time: true },
      }),
    ]);

    const requestedStart = timeInMinutes(time);
    const table = tables.find((candidate) => reservations.every((reservation) => (
      reservation.tableId !== candidate.id
      || !validTimeString(reservation.time)
      || requestedStart + 120 <= timeInMinutes(reservation.time)
      || timeInMinutes(reservation.time) + 120 <= requestedStart
    )));

    if (!table) {
      return res.status(409).json({ error: "No tables available for that time slot." });
    }

    const reservation = await prisma.reservation.create({
      data: {
        venueId: venue.id,
        tableId: table.id,
        guestName: name,
        guestEmail: email,
        guestPhone: phone,
        partySize,
        date,
        time,
        status: partySize <= 6 ? "CONFIRMED" : "PENDING",
        reservationAt: startsAt,
        notes: cleanNotes || null,
      },
      include: { table: true },
    });

    const responseReservation = reservationResponse(reservation);
    if (req.body.customerName !== undefined || req.body.reservationAt !== undefined || req.body.guestCount !== undefined) {
      return res.status(201).json({
        message: "Reservation request received.",
        reservation: responseReservation,
      });
    }

    res.status(201).json({ reservation: responseReservation, venueName: venue.name });
  } catch (error) {
    handleError(res, error);
  }
});

// MANAGEMENT: VENUE SETTINGS

app.get("/api/venue", requireAuth, async (req, res) => {
  try {
    const venue = await venueForSession(req);
    res.json({ venue });
  } catch (error) {
    handleError(res, error);
  }
});

app.put("/api/venue", requireAuth, async (req, res) => {
  try {
    const venue = await venueForSession(req);
    const data = {};
    for (const field of ["name", "slug", "headline", "subheadline", "address", "openingHours"]) {
      if (req.body[field] === undefined) continue;
      const maxLength = field === "name" ? 120 : field === "slug" ? 120 : 500;
      const value = trimmedString(req.body[field], maxLength);
      if (!value) {
        return res.status(400).json({ error: `${field} cannot be empty or too long.` });
      }
      data[field] = field === "slug" ? makeSlug(value) : value;
      if (field === "slug" && !data.slug) {
        return res.status(400).json({ error: "Please enter a valid venue slug." });
      }
    }

    for (const field of ["accentColor", "bgColor"]) {
      if (req.body[field] === undefined) continue;
      if (typeof req.body[field] !== "string" || !/^#[0-9a-f]{6}$/i.test(req.body[field])) {
        return res.status(400).json({ error: `${field} must be a six-digit hex color.` });
      }
      data[field] = req.body[field].toUpperCase();
    }

    if (req.body.heroImageUrl !== undefined) {
      const inlineJpeg = typeof req.body.heroImageUrl === "string"
        && req.body.heroImageUrl.length <= 850000
        && /^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(req.body.heroImageUrl);
      if (!validHttpUrl(req.body.heroImageUrl) && !inlineJpeg) {
        return res.status(400).json({ error: "Hero image must be an HTTP(S) URL or a compressed JPEG data URL." });
      }
      data.heroImageUrl = req.body.heroImageUrl || null;
    }

    if (req.body.externalWebsiteUrl !== undefined) {
      if (
        req.body.externalWebsiteUrl !== null
        && (typeof req.body.externalWebsiteUrl !== "string" || req.body.externalWebsiteUrl.length > 2048)
      ) {
        return res.status(400).json({ error: "externalWebsiteUrl must be an HTTP(S) URL or empty." });
      }
      const externalWebsiteUrl = typeof req.body.externalWebsiteUrl === "string"
        ? req.body.externalWebsiteUrl.trim()
        : "";
      if (externalWebsiteUrl && (
        !/^https?:\/\//i.test(externalWebsiteUrl)
        || !validHttpUrl(externalWebsiteUrl)
      )) {
        return res.status(400).json({ error: "externalWebsiteUrl must start with http:// or https://." });
      }
      data.externalWebsiteUrl = externalWebsiteUrl || null;
    }

    if (req.body.sectionsConfig !== undefined) {
      const sourceConfig = typeof req.body.sectionsConfig === "string"
        ? req.body.sectionsConfig
        : JSON.stringify(req.body.sectionsConfig);
      let parsedConfig;
      try {
        parsedConfig = JSON.parse(sourceConfig);
      } catch {
        return res.status(400).json({ error: "sectionsConfig must contain valid JSON." });
      }
      if (parsedConfig && !Array.isArray(parsedConfig) && typeof parsedConfig === "object") {
        if (parsedConfig.customCss !== undefined && typeof parsedConfig.customCss !== "string") {
          return res.status(400).json({ error: "customCss must be a string." });
        }
        if (typeof parsedConfig.customCss === "string") {
          parsedConfig.customCss = sanitizeCustomCss(parsedConfig.customCss);
        }
      }
      const config = JSON.stringify(parsedConfig);
      if (config.length > 10000) {
        return res.status(400).json({ error: "sectionsConfig is too large." });
      }
      data.sectionsConfig = config;
    }

    if (Object.keys(data).length === 0) {
      return res.status(400).json({ error: "Provide at least one field to update." });
    }

    const updatedVenue = await prisma.venue.update({ where: { id: venue.id }, data });
    res.json({ venue: updatedVenue });
  } catch (error) {
    handleError(res, error);
  }
});

// MANAGEMENT: LIVE RESERVATIONS

const reservationStatuses = ["PENDING", "CONFIRMED", "SEATED", "COMPLETED", "CANCELLED"];

app.get("/api/reservations", requireAuth, async (req, res) => {
  try {
    const venue = await venueForSession(req);
    const reservations = await prisma.reservation.findMany({
      where: { venueId: venue.id },
      orderBy: [{ date: "asc" }, { time: "asc" }],
      include: { table: true },
    });
    res.json({ reservations: reservations.map(reservationResponse) });
  } catch (error) {
    handleError(res, error);
  }
});

app.post("/api/reservations", requireAuth, async (req, res) => {
  try {
    const venue = await venueForSession(req);
    const guestName = trimmedString(req.body.guestName ?? req.body.customerName, 100);
    const rawEmail = req.body.guestEmail ?? req.body.customerEmail;
    const guestEmail = rawEmail ? normalizedEmail(rawEmail) : null;
    const guestPhone = req.body.guestPhone ? trimmedString(req.body.guestPhone, 40) : null;
    const partySize = req.body.partySize ?? req.body.guestCount;
    let { date, time } = req.body;
    if ((!validDateString(date) || !validTimeString(time)) && req.body.reservationAt !== undefined) {
      const legacyDate = validDate(req.body.reservationAt);
      if (legacyDate) {
        date = legacyDate.toISOString().slice(0, 10);
        time = legacyDate.toISOString().slice(11, 16);
      }
    }
    const status = req.body.status ?? "PENDING";
    const notes = optionalString(req.body.notes, 1000);
    const tableId = req.body.tableId === undefined || req.body.tableId === null
      ? null
      : positiveId(req.body.tableId);

    if (
      !guestName
      || (rawEmail && !guestEmail)
      || (req.body.guestPhone && !guestPhone)
      || !Number.isInteger(partySize)
      || partySize < 1
      || partySize > 20
      || !validDateString(date)
      || !validTimeString(time)
      || !reservationStatuses.includes(status)
      || notes === null
      || (req.body.tableId !== undefined && req.body.tableId !== null && !tableId)
    ) {
      return res.status(400).json({ error: "Provide valid guest, contact, date, time, party size, and status fields." });
    }

    if (tableId) {
      const table = await prisma.table.findFirst({ where: { id: tableId, venueId: venue.id } });
      if (!table) return res.status(404).json({ error: "Table not found." });
    }

    const reservation = await prisma.$transaction(async (transaction) => {
      const created = await transaction.reservation.create({
        data: {
          venueId: venue.id,
          tableId,
          guestName,
          guestEmail,
          guestPhone,
          partySize,
          date,
          time,
          status,
          notes: notes || null,
          reservationAt: reservationDateTime(date, time),
        },
        include: { table: true },
      });
      if (status === "SEATED" && tableId) {
        await transaction.table.update({ where: { id: tableId }, data: { status: "OCCUPIED" } });
      }
      return transaction.reservation.findUnique({
        where: { id: created.id },
        include: { table: true },
      });
    });

    res.status(201).json({ reservation: reservationResponse(reservation) });
  } catch (error) {
    handleError(res, error);
  }
});

app.patch("/api/reservations/:id", requireAuth, async (req, res) => {
  try {
    const venue = await venueForSession(req);
    const id = positiveId(req.params.id);
    if (!id) return res.status(400).json({ error: "Invalid reservation id." });

    const existing = await prisma.reservation.findFirst({ where: { id, venueId: venue.id } });
    if (!existing) return res.status(404).json({ error: "Reservation not found." });

    const data = {};
    if (req.body.status !== undefined) {
      if (!reservationStatuses.includes(req.body.status)) {
        return res.status(400).json({ error: "Invalid reservation status." });
      }
      data.status = req.body.status;
    }
    if (req.body.tableId !== undefined) {
      const tableId = req.body.tableId === null ? null : positiveId(req.body.tableId);
      if (req.body.tableId !== null && !tableId) {
        return res.status(400).json({ error: "Invalid table id." });
      }
      if (tableId && !(await prisma.table.findFirst({ where: { id: tableId, venueId: venue.id } }))) {
        return res.status(404).json({ error: "Table not found." });
      }
      data.tableId = tableId;
    }
    if (req.body.time !== undefined) {
      if (!validTimeString(req.body.time)) return res.status(400).json({ error: "Invalid reservation time." });
      data.time = req.body.time;
      data.reservationAt = reservationDateTime(existing.date, req.body.time);
    }
    if (req.body.partySize !== undefined) {
      if (!Number.isInteger(req.body.partySize) || req.body.partySize < 1 || req.body.partySize > 20) {
        return res.status(400).json({ error: "Party size must be between 1 and 20." });
      }
      data.partySize = req.body.partySize;
    }
    if (req.body.notes !== undefined) {
      data.notes = optionalString(req.body.notes, 1000);
      if (data.notes === null) return res.status(400).json({ error: "Invalid reservation notes." });
      if (data.notes === "") data.notes = null;
    }
    if (Object.keys(data).length === 0) {
      return res.status(400).json({ error: "Provide at least one field to update." });
    }

    const updated = await prisma.$transaction(async (transaction) => {
      const result = await transaction.reservation.update({
        where: { id },
        data,
        include: { table: true },
      });
      const nextTableId = data.tableId === undefined ? existing.tableId : data.tableId;
      const nextStatus = data.status ?? existing.status;
      if (existing.tableId && existing.tableId !== nextTableId) {
        await transaction.table.update({ where: { id: existing.tableId }, data: { status: "AVAILABLE" } });
      }
      if (nextTableId && nextStatus === "SEATED") {
        await transaction.table.update({ where: { id: nextTableId }, data: { status: "OCCUPIED" } });
      } else if (nextTableId && ["COMPLETED", "CANCELLED"].includes(nextStatus)) {
        await transaction.table.update({ where: { id: nextTableId }, data: { status: "AVAILABLE" } });
      }
      return transaction.reservation.findUnique({
        where: { id: result.id },
        include: { table: true },
      });
    });

    res.json({ reservation: reservationResponse(updated) });
  } catch (error) {
    handleError(res, error);
  }
});

app.delete("/api/reservations/:id", requireAuth, async (req, res) => {
  try {
    const venue = await venueForSession(req);
    const id = positiveId(req.params.id);
    if (!id) return res.status(400).json({ error: "Invalid reservation id." });
    const existing = await prisma.reservation.findFirst({ where: { id, venueId: venue.id } });
    if (!existing) return res.status(404).json({ error: "Reservation not found." });

    await prisma.$transaction(async (transaction) => {
      await transaction.reservation.delete({ where: { id } });
      if (existing.tableId && existing.status === "SEATED") {
        await transaction.table.update({ where: { id: existing.tableId }, data: { status: "AVAILABLE" } });
      }
    });
    res.json({ message: "Reservation deleted." });
  } catch (error) {
    handleError(res, error);
  }
});

// MANAGEMENT: LIVE TABLES

app.get("/api/tables", requireAuth, async (req, res) => {
  try {
    const venue = await venueForSession(req);
    const today = new Date().toISOString().slice(0, 10);
    const tables = await prisma.table.findMany({
      where: { venueId: venue.id },
      orderBy: { name: "asc" },
      include: {
        reservations: {
          where: { date: today, status: { in: ["PENDING", "CONFIRMED", "SEATED"] } },
          orderBy: { time: "asc" },
        },
      },
    });
    res.json({ tables });
  } catch (error) {
    handleError(res, error);
  }
});

app.post("/api/tables", requireAuth, async (req, res) => {
  try {
    const venue = await venueForSession(req);
    const name = trimmedString(req.body.name, 30);
    const capacity = req.body.capacity;
    const zone = req.body.zone === undefined ? "Main Floor" : trimmedString(req.body.zone, 80);
    if (!name || !Number.isInteger(capacity) || capacity < 1 || capacity > 30 || !zone) {
      return res.status(400).json({ error: "Provide a table name, 1-30 capacity, and a valid zone." });
    }
    const table = await prisma.table.create({ data: { venueId: venue.id, name, capacity, zone } });
    res.status(201).json({ table });
  } catch (error) {
    handleError(res, error);
  }
});

app.patch("/api/tables/:id", requireAuth, async (req, res) => {
  try {
    const venue = await venueForSession(req);
    const id = positiveId(req.params.id);
    if (!id) return res.status(400).json({ error: "Invalid table id." });
    const existing = await prisma.table.findFirst({ where: { id, venueId: venue.id } });
    if (!existing) return res.status(404).json({ error: "Table not found." });
    const data = {};
    if (req.body.status !== undefined) {
      if (!tableStatuses.includes(req.body.status)) return res.status(400).json({ error: "Invalid table status." });
      data.status = req.body.status;
    }
    if (req.body.name !== undefined) {
      data.name = trimmedString(req.body.name, 30);
      if (!data.name) return res.status(400).json({ error: "Table name cannot be empty." });
    }
    if (req.body.capacity !== undefined) {
      if (!Number.isInteger(req.body.capacity) || req.body.capacity < 1 || req.body.capacity > 30) {
        return res.status(400).json({ error: "Table capacity must be between 1 and 30." });
      }
      data.capacity = req.body.capacity;
    }
    if (req.body.zone !== undefined) {
      data.zone = trimmedString(req.body.zone, 80);
      if (!data.zone) return res.status(400).json({ error: "Table zone cannot be empty." });
    }
    if (!Object.keys(data).length) return res.status(400).json({ error: "Provide at least one field to update." });
    const table = await prisma.table.update({ where: { id }, data });
    res.json({ table });
  } catch (error) {
    handleError(res, error);
  }
});

app.delete("/api/tables/:id", requireAuth, async (req, res) => {
  try {
    const venue = await venueForSession(req);
    const id = positiveId(req.params.id);
    if (!id) return res.status(400).json({ error: "Invalid table id." });
    if (!(await prisma.table.findFirst({ where: { id, venueId: venue.id } }))) {
      return res.status(404).json({ error: "Table not found." });
    }
    await prisma.table.delete({ where: { id } });
    res.json({ message: "Table deleted." });
  } catch (error) {
    handleError(res, error);
  }
});

// MANAGEMENT: LIVE MENU AND EVENTS

app.get("/api/menu", requireAuth, async (req, res) => {
  try {
    const venue = await venueForSession(req);
    const menuItems = await prisma.menuItem.findMany({
      where: { venueId: venue.id },
      orderBy: [{ category: "asc" }, { name: "asc" }],
    });
    res.json({ menuItems });
  } catch (error) {
    handleError(res, error);
  }
});

app.post("/api/menu", requireAuth, async (req, res) => {
  try {
    const venue = await venueForSession(req);
    const name = trimmedString(req.body.name, 100);
    const description = optionalString(req.body.description, 1000);
    const category = req.body.category === undefined ? "Drinks" : trimmedString(req.body.category, 60);
    const price = req.body.price ?? (Number.isSafeInteger(req.body.priceCents) ? req.body.priceCents / 100 : NaN);
    if (!name || description === null || !category || typeof price !== "number" || !Number.isFinite(price) || price < 0) {
      return res.status(400).json({ error: "Provide a name and a valid non-negative price." });
    }
    const menuItem = await prisma.menuItem.create({
      data: { venueId: venue.id, name, description, category, price, priceCents: Math.round(price * 100) },
    });
    res.status(201).json({ menuItem });
  } catch (error) {
    handleError(res, error);
  }
});

app.patch("/api/menu/:id", requireAuth, async (req, res) => {
  try {
    const venue = await venueForSession(req);
    const id = positiveId(req.params.id);
    if (!id) return res.status(400).json({ error: "Invalid menu item id." });
    if (!(await prisma.menuItem.findFirst({ where: { id, venueId: venue.id } }))) {
      return res.status(404).json({ error: "Menu item not found." });
    }
    const data = {};
    for (const [field, maxLength] of [["name", 100], ["category", 60]]) {
      if (req.body[field] === undefined) continue;
      data[field] = trimmedString(req.body[field], maxLength);
      if (!data[field]) return res.status(400).json({ error: `${field} cannot be empty.` });
    }
    if (req.body.description !== undefined) {
      data.description = optionalString(req.body.description, 1000);
      if (data.description === null) return res.status(400).json({ error: "Invalid description." });
    }
    if (req.body.available !== undefined) {
      if (typeof req.body.available !== "boolean") return res.status(400).json({ error: "Availability must be true or false." });
      data.available = req.body.available;
    }
    if (req.body.price !== undefined) {
      if (typeof req.body.price !== "number" || !Number.isFinite(req.body.price) || req.body.price < 0) {
        return res.status(400).json({ error: "Invalid price." });
      }
      data.price = req.body.price;
      data.priceCents = Math.round(req.body.price * 100);
    } else if (req.body.priceCents !== undefined) {
      if (!Number.isSafeInteger(req.body.priceCents) || req.body.priceCents < 0) {
        return res.status(400).json({ error: "Invalid price." });
      }
      data.priceCents = req.body.priceCents;
      data.price = req.body.priceCents / 100;
    }
    if (!Object.keys(data).length) return res.status(400).json({ error: "Provide at least one field to update." });
    const menuItem = await prisma.menuItem.update({ where: { id }, data });
    res.json({ menuItem });
  } catch (error) {
    handleError(res, error);
  }
});

app.delete("/api/menu/:id", requireAuth, async (req, res) => {
  try {
    const venue = await venueForSession(req);
    const id = positiveId(req.params.id);
    if (!id) return res.status(400).json({ error: "Invalid menu item id." });
    if (!(await prisma.menuItem.findFirst({ where: { id, venueId: venue.id } }))) {
      return res.status(404).json({ error: "Menu item not found." });
    }
    await prisma.menuItem.delete({ where: { id } });
    res.json({ message: "Menu item deleted." });
  } catch (error) {
    handleError(res, error);
  }
});

app.get("/api/events", requireAuth, async (req, res) => {
  try {
    const venue = await venueForSession(req);
    const events = await prisma.event.findMany({ where: { venueId: venue.id }, orderBy: [{ date: "asc" }, { time: "asc" }] });
    res.json({ events });
  } catch (error) {
    handleError(res, error);
  }
});

app.post("/api/events", requireAuth, async (req, res) => {
  try {
    const venue = await venueForSession(req);
    const title = trimmedString(req.body.title, 150);
    const description = optionalString(req.body.description, 2000);
    let { date, time } = req.body;
    if ((!validDateString(date) || !validTimeString(time)) && req.body.startsAt !== undefined) {
      const startsAt = validDate(req.body.startsAt);
      if (startsAt) {
        date = startsAt.toISOString().slice(0, 10);
        time = startsAt.toISOString().slice(11, 16);
      }
    }
    if (
      !title
      || description === null
      || !validDateString(date)
      || !validTimeString(time)
      || (req.body.published !== undefined && typeof req.body.published !== "boolean")
      || !validHttpUrl(req.body.imageUrl)
    ) {
      return res.status(400).json({ error: "Provide an event title and valid date and time." });
    }
    const event = await prisma.event.create({
      data: {
        venueId: venue.id,
        title,
        description,
        date,
        time,
        startsAt: reservationDateTime(date, time),
        imageUrl: req.body.imageUrl || null,
        published: req.body.published === true,
      },
    });
    res.status(201).json({ event });
  } catch (error) {
    handleError(res, error);
  }
});

app.patch("/api/events/:id", requireAuth, async (req, res) => {
  try {
    const venue = await venueForSession(req);
    const id = positiveId(req.params.id);
    if (!id) return res.status(400).json({ error: "Invalid event id." });
    const existing = await prisma.event.findFirst({ where: { id, venueId: venue.id } });
    if (!existing) return res.status(404).json({ error: "Event not found." });
    const data = {};
    if (req.body.title !== undefined) {
      data.title = trimmedString(req.body.title, 150);
      if (!data.title) return res.status(400).json({ error: "Event title cannot be empty." });
    }
    if (req.body.description !== undefined) {
      data.description = optionalString(req.body.description, 2000);
      if (data.description === null) return res.status(400).json({ error: "Invalid event description." });
    }
    if (req.body.published !== undefined) {
      if (typeof req.body.published !== "boolean") return res.status(400).json({ error: "Published must be true or false." });
      data.published = req.body.published;
    }
    if (req.body.imageUrl !== undefined) {
      if (!validHttpUrl(req.body.imageUrl)) return res.status(400).json({ error: "Image URL must use HTTP or HTTPS." });
      data.imageUrl = req.body.imageUrl || null;
    }
    const date = req.body.date === undefined ? existing.date : req.body.date;
    const time = req.body.time === undefined ? existing.time : req.body.time;
    if (req.body.startsAt !== undefined && req.body.date === undefined && req.body.time === undefined) {
      const startsAt = validDate(req.body.startsAt);
      if (!startsAt) return res.status(400).json({ error: "Invalid event date." });
      data.date = startsAt.toISOString().slice(0, 10);
      data.time = startsAt.toISOString().slice(11, 16);
      data.startsAt = startsAt;
    } else if (req.body.date !== undefined || req.body.time !== undefined) {
      if (!validDateString(date)) return res.status(400).json({ error: "Invalid event date." });
      if (!validTimeString(time)) return res.status(400).json({ error: "Invalid event time." });
      data.date = date;
      data.time = time;
      data.startsAt = reservationDateTime(date, time);
    }
    if (!Object.keys(data).length) return res.status(400).json({ error: "Provide at least one field to update." });
    const event = await prisma.event.update({ where: { id }, data });
    res.json({ event });
  } catch (error) {
    handleError(res, error);
  }
});

app.delete("/api/events/:id", requireAuth, async (req, res) => {
  try {
    const venue = await venueForSession(req);
    const id = positiveId(req.params.id);
    if (!id) return res.status(400).json({ error: "Invalid event id." });
    if (!(await prisma.event.findFirst({ where: { id, venueId: venue.id } }))) {
      return res.status(404).json({ error: "Event not found." });
    }
    await prisma.event.delete({ where: { id } });
    res.json({ message: "Event deleted." });
  } catch (error) {
    handleError(res, error);
  }
});

// MANAGEMENT: BAR SETTINGS

app.get("/api/bar", requireAuth, async (req, res) => {
  try {
    const bar = await prisma.venue.findUnique({
      where: { id: req.session.barId },
    });

    if (!bar) {
      return res.status(404).json({ error: "Venue not found." });
    }

    res.json({ bar: publicBar(bar) });
  } catch (error) {
    handleError(res, error);
  }
});

app.patch("/api/bar", requireAuth, async (req, res) => {
  try {
    const data = {};

    if (req.body.name !== undefined) {
      data.name = trimmedString(req.body.name, 120);
      if (!data.name) return res.status(400).json({ error: "Bar name cannot be empty." });
    }

    if (req.body.slug !== undefined) {
      const requestedSlug = trimmedString(req.body.slug, 120);
      data.slug = requestedSlug ? makeSlug(requestedSlug) : "";
      if (!data.slug) return res.status(400).json({ error: "Please enter a valid venue slug." });
    }

    if (req.body.description !== undefined) {
      data.description = optionalString(req.body.description, 2000);
      if (data.description === null) {
        return res.status(400).json({ error: "Description is too long or invalid." });
      }
    }

    if (req.body.address !== undefined) {
      data.address = optionalString(req.body.address, 300);
      if (data.address === null) {
        return res.status(400).json({ error: "Address is too long or invalid." });
      }
    }

    for (const field of ["accentColor", "backgroundColor"]) {
      if (req.body[field] !== undefined) {
        if (typeof req.body[field] !== "string" || !/^#[0-9a-f]{6}$/i.test(req.body[field])) {
          return res.status(400).json({ error: `${field} must be a six-digit hex color.` });
        }
        data[field === "backgroundColor" ? "bgColor" : field] = req.body[field].toLowerCase();
      }
    }

    if (req.body.logoUrl !== undefined) {
      if (!validHttpUrl(req.body.logoUrl)) {
        return res.status(400).json({ error: "Logo URL must use HTTP or HTTPS." });
      }
      data.heroImageUrl = req.body.logoUrl || null;
    }

    if (Object.keys(data).length === 0) {
      return res.status(400).json({ error: "Provide at least one field to update." });
    }

    const bar = await prisma.venue.update({
      where: { id: req.session.barId },
      data,
    });

    res.json({ bar: publicBar(bar) });
  } catch (error) {
    handleError(res, error);
  }
});

// MANAGEMENT: FLOOR PLAN

const tableStatuses = ["AVAILABLE", "RESERVED", "OCCUPIED"];

app.get("/api/floor-plan", requireAuth, async (req, res) => {
  try {
    const tables = await prisma.table.findMany({
      where: { venueId: req.session.barId },
      orderBy: { name: "asc" },
    });

    res.json({ tables: tables.map((table) => ({ ...table, seats: table.capacity })) });
  } catch (error) {
    handleError(res, error);
  }
});

app.post("/api/floor-plan", requireAuth, async (req, res) => {
  try {
    const { name, seats, status = "AVAILABLE" } = req.body;
    const cleanName = trimmedString(name, 30);

    if (
      !cleanName
      || !Number.isInteger(seats)
      || seats < 1
      || seats > 30
      || !tableStatuses.includes(status)
    ) {
      return res.status(400).json({ error: "Provide a table name, 1-30 seats, and a valid status." });
    }

    const table = await prisma.table.create({
      data: {
        venueId: req.session.barId,
        name: cleanName,
        capacity: seats,
        status,
      },
    });

    res.status(201).json({ table: { ...table, seats: table.capacity } });
  } catch (error) {
    handleError(res, error);
  }
});

app.patch("/api/floor-plan/:id", requireAuth, async (req, res) => {
  try {
    const id = positiveId(req.params.id);
    if (!id) {
      return res.status(400).json({ error: "Invalid table id." });
    }

    const existing = await prisma.table.findFirst({
      where: { id, venueId: req.session.barId },
    });

    if (!existing) {
      return res.status(404).json({ error: "Table not found." });
    }

    const data = {};
    if (req.body.name !== undefined) {
      data.name = trimmedString(req.body.name, 30);
      if (!data.name) return res.status(400).json({ error: "Table name cannot be empty." });
    }

    if (req.body.seats !== undefined) {
      if (!Number.isInteger(req.body.seats) || req.body.seats < 1 || req.body.seats > 30) {
        return res.status(400).json({ error: "Table seats must be between 1 and 30." });
      }
      data.capacity = req.body.seats;
    }

    if (req.body.status !== undefined) {
      if (!tableStatuses.includes(req.body.status)) {
        return res.status(400).json({ error: "Invalid table status." });
      }
      data.status = req.body.status;
    }

    if (Object.keys(data).length === 0) {
      return res.status(400).json({ error: "Provide at least one field to update." });
    }

    const table = await prisma.table.update({ where: { id }, data });
    res.json({ table: { ...table, seats: table.capacity } });
  } catch (error) {
    handleError(res, error);
  }
});

app.delete("/api/floor-plan/:id", requireAuth, async (req, res) => {
  try {
    const id = positiveId(req.params.id);
    if (!id) {
      return res.status(400).json({ error: "Invalid table id." });
    }

    const existing = await prisma.table.findFirst({
      where: { id, venueId: req.session.barId },
    });

    if (!existing) {
      return res.status(404).json({ error: "Table not found." });
    }

    await prisma.table.delete({ where: { id } });
    res.json({ message: "Table deleted." });
  } catch (error) {
    handleError(res, error);
  }
});

if (process.env.NODE_ENV === "production") {
  const clientBuildDirectory = path.resolve(__dirname, "../../client/dist");
  app.use(express.static(clientBuildDirectory));
  app.get("/{*path}", (req, res, next) => {
    if (req.path === "/api" || req.path.startsWith("/api/")) return next();
    res.sendFile(path.join(clientBuildDirectory, "index.html"), (error) => {
      if (error) next(error);
    });
  });
}

app.use("/api", (req, res) => {
  res.status(404).json({ error: "API endpoint not found." });
});

app.use((error, req, res, next) => {
  if (res.headersSent) return next(error);

  if (error.type === "entity.parse.failed") {
    return res.status(400).json({ error: "Request body contains invalid JSON." });
  }

  if (error.type === "entity.too.large") {
    return res.status(413).json({ error: "Request body is too large." });
  }

  console.error(error);
  return res.status(500).json({ error: "Something went wrong on the server." });
});

app.locals.close = async () => {
  await prisma.$disconnect();
};

// SERVER

const PORT = Number(process.env.PORT || 3000);

if (!Number.isInteger(PORT) || PORT < 1 || PORT > 65535) {
  throw new Error("PORT must be an integer between 1 and 65535.");
}

if (require.main === module) {
  const server = app.listen(PORT, () => {
    console.log(`BARMAN API running on port ${PORT}`);
  });

  let shuttingDown = false;
  const shutdown = (signal) => {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log(`BARMAN API shutting down (${signal}).`);

    server.close((serverError) => {
      if (serverError) {
        console.error(serverError);
        process.exitCode = 1;
      }

      app.locals.close().catch((error) => {
        console.error(error);
        process.exitCode = 1;
      });
    });
  };

  process.once("SIGINT", () => shutdown("SIGINT"));
  process.once("SIGTERM", () => shutdown("SIGTERM"));
}

module.exports = app;
