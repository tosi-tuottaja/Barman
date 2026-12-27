const session = require("express-session");

const defaultTtlMs = 7 * 24 * 60 * 60 * 1000;

function expiryFor(sessionData) {
  const cookieExpiry = sessionData.cookie?.expires;
  const expiry = cookieExpiry ? new Date(cookieExpiry) : new Date(Date.now() + defaultTtlMs);
  return Number.isNaN(expiry.getTime()) ? new Date(Date.now() + defaultTtlMs) : expiry;
}

class PrismaSessionStore extends session.Store {
  constructor({ prisma }) {
    super();
    this.prisma = prisma;
    this.lastCleanupAt = 0;
  }

  cleanupExpiredSessions() {
    const now = Date.now();
    if (now - this.lastCleanupAt < 60 * 60 * 1000) return;
    this.lastCleanupAt = now;
    this.prisma.storedSession.deleteMany({ where: { expiresAt: { lte: new Date(now) } } })
      .catch((error) => {
        this.lastCleanupAt = 0;
        console.error("Could not remove expired sessions.", error);
      });
  }

  get(sessionId, callback) {
    this.prisma.storedSession.findUnique({ where: { id: sessionId } })
      .then(async (storedSession) => {
        if (!storedSession) {
          callback(null, null);
          return;
        }
        if (storedSession.expiresAt <= new Date()) {
          await this.prisma.storedSession.deleteMany({ where: { id: sessionId } });
          callback(null, null);
          return;
        }
        callback(null, JSON.parse(storedSession.data));
      })
      .catch(callback);
  }

  set(sessionId, sessionData, callback = () => {}) {
    this.cleanupExpiredSessions();
    const expiresAt = expiryFor(sessionData);
    this.prisma.storedSession.upsert({
      where: { id: sessionId },
      create: { id: sessionId, data: JSON.stringify(sessionData), expiresAt },
      update: { data: JSON.stringify(sessionData), expiresAt },
    })
      .then(() => callback())
      .catch(callback);
  }

  touch(sessionId, sessionData, callback = () => {}) {
    this.cleanupExpiredSessions();
    this.prisma.storedSession.updateMany({
      where: { id: sessionId },
      data: { expiresAt: expiryFor(sessionData) },
    })
      .then(() => callback())
      .catch(callback);
  }

  destroy(sessionId, callback = () => {}) {
    this.prisma.storedSession.deleteMany({ where: { id: sessionId } })
      .then(() => callback())
      .catch(callback);
  }

  clear(callback = () => {}) {
    this.prisma.storedSession.deleteMany()
      .then(() => callback())
      .catch(callback);
  }

  length(callback) {
    this.prisma.storedSession.count()
      .then((count) => callback(null, count))
      .catch(callback);
  }
}

module.exports = PrismaSessionStore;
