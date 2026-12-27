# BARMAN API

The API is served under `/api` (default origin `http://localhost:3000`). Requests and responses use JSON. Authenticated endpoints use the `barman.sid` HTTP-only session cookie; clients on another origin must send credentials and the origin must be listed in `CLIENT_URL`.

## Health and authentication

| Method | Path | Auth | Result |
| --- | --- | --- | --- |
| GET | `/health` | No | API status |
| GET | `/health/database` | No | Database connectivity status |
| POST | `/auth/register` or `/register` | No | Creates an owner and venue, then starts a session (201) |
| POST | `/auth/login` or `/login` | No | Starts a session (200) |
| GET | `/auth/me` | Yes | Returns the current user and venue |
| POST | `/auth/logout` | No | Destroys the session |

Registration accepts `name`, `email`, `password`, `barName`, and an optional `promoCode`. A matching configured `PROMO_CODE` starts a 60-day `PILOT`; other registrations receive a 14-day `TRIAL`. Login accepts `email` and `password`. Password hashes are never returned. Login and registration requests are limited to 15 per IP per 15 minutes.

## Public venue and booking

| Method | Path | Auth | Result |
| --- | --- | --- | --- |
| GET | `/public/:slug` | No | Returns `{ venue, menuItems, events }`; `default` or an unknown slug falls back to the first venue |
| GET | `/public/:slug/availability?date=YYYY-MM-DD&partySize=2` | No | Returns available 30-minute slots based on a 120-minute booking window |
| POST | `/public/:slug/reservations` | No | Books an available table (201); returns 409 when no table is available |

Public booking requires `guestName`, at least one of `guestEmail` or `guestPhone`, `partySize` (1-20), `date` (`YYYY-MM-DD`), and `time` (`HH:mm`). `notes` is optional. Groups of six or fewer are confirmed automatically; larger groups remain pending. Public booking is limited to 10 requests per IP per 15 minutes.

## Authenticated venue management

All management endpoints require a logged-in session and scope reads and writes to that session's venue.

| Resource | Methods and paths |
| --- | --- |
| Venue settings | `GET /venue`, `PUT /venue` |
| Reservations | `GET /reservations`, `POST /reservations`, `PATCH /reservations/:id`, `DELETE /reservations/:id` |
| Tables | `GET /tables`, `POST /tables`, `PATCH /tables/:id`, `DELETE /tables/:id` |
| Menu | `GET /menu`, `POST /menu`, `PATCH /menu/:id`, `DELETE /menu/:id` |
| Events | `GET /events`, `POST /events`, `PATCH /events/:id`, `DELETE /events/:id` |

Venue updates accept `name`, `slug`, `headline`, `subheadline`, `address`, `openingHours`, `heroImageUrl`, `accentColor`, `bgColor`, and `sectionsConfig`. Custom CSS in `sectionsConfig` has HTML delimiters, `javascript:`, and `@import` stripped before storage.

Reservation creation accepts `guestName`, optional `guestEmail` and `guestPhone` (at least one required), `partySize` (1-20), `date`, `time`, optional `tableId`, `status`, and `notes`. Statuses are `PENDING`, `CONFIRMED`, `SEATED`, `COMPLETED`, and `CANCELLED`. A seated reservation occupies its table; completion or cancellation releases it.

Table creation accepts `name`, `capacity` (1-30), and optional `zone`. Status values are `AVAILABLE`, `RESERVED`, and `OCCUPIED`.

Menu creation accepts `name`, `price` (euros, non-negative), and optional `description` and `category`; `PATCH` also accepts `available`.

Event creation accepts `title`, `date`, `time`, and optional `description` and `published`.

Collections use `{ "reservations": [...] }`, `{ "tables": [...] }`, `{ "menuItems": [...] }`, or `{ "events": [...] }`. Create and update responses wrap the affected item in its resource key.

## Compatibility routes

The existing `/bar` and `/floor-plan` management routes and the older reservation, menu, event, and public-booking field names remain supported for existing clients. Registration and login continue to use the existing session cookie.

## Errors and persistence

Errors use `{ "error": "..." }`. Common status codes are 400 for invalid input, 401 for missing/invalid sessions, 404 for missing resources, 409 for duplicate values or unavailable booking slots, 413 for oversized request bodies, and 429 for rate limiting. Unknown `/api` routes return JSON 404 responses.

PostgreSQL is the production database. Run `npx prisma generate` and `npx prisma db push` from `server/` after configuring `DATABASE_URL`. Session rows are stored in the same PostgreSQL database. In production the server also serves `client/dist`, including SPA routes on refresh. The root `render.yaml` provides a single Node web service connected to Render PostgreSQL.
