const { PrismaClient } = process.env.BARMAN_TEST_SQLITE === "1"
  ? require("../test/generated-client")
  : require("@prisma/client");

const prisma = new PrismaClient();

module.exports = prisma;