const { spawnSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");

const serverDirectory = path.resolve(__dirname, "..");
const testRunId = `${process.pid}-${Date.now()}`;
const databaseName = `backend-test-${testRunId}.db`;
const testSchemaPath = path.join(__dirname, "schema.test.prisma");
const generatedClientDirectory = path.join(__dirname, "generated-client");
const databaseFiles = [
  databaseName,
  `${databaseName}-journal`,
  `${databaseName}-shm`,
  `${databaseName}-wal`,
].map((file) => path.join(serverDirectory, file));

const environment = {
  ...process.env,
  DATABASE_URL: `file:${path.join(serverDirectory, databaseName).replace(/\\/g, "/")}`,
  SESSION_SECRET: "test-session-secret-with-more-than-thirty-two-characters",
  PROMO_CODE: "test-pilot-code",
  BARMAN_TEST_SQLITE: "1",
  NODE_ENV: "test",
};

function runNodeScript(args) {
  const result = spawnSync(process.execPath, args, {
    cwd: serverDirectory,
    env: environment,
    stdio: "inherit",
  });

  if (result.error) throw result.error;
  return result.status ?? 1;
}

function cleanup() {
  for (const file of databaseFiles) {
    fs.rmSync(file, { force: true });
  }
  fs.rmSync(testSchemaPath, { force: true });
  fs.rmSync(generatedClientDirectory, { recursive: true, force: true });
}

let exitCode = 1;

try {
  cleanup();

  const productionSchemaPath = path.join(serverDirectory, "prisma", "schema.prisma");
  const productionSchema = fs.readFileSync(productionSchemaPath, "utf8");
  const testSchema = productionSchema
    .replace('provider = "postgresql"', 'provider = "sqlite"')
    .replace(
      'provider = "prisma-client-js"\n}',
      'provider = "prisma-client-js"\n  output   = "./generated-client"\n}',
    );
  if (testSchema === productionSchema) {
    throw new Error("Unable to derive the isolated SQLite test schema.");
  }
  fs.writeFileSync(testSchemaPath, testSchema);

  const prismaCliPath = path.join(serverDirectory, "node_modules", "prisma", "build", "index.js");
  exitCode = runNodeScript([prismaCliPath, "generate", "--schema", testSchemaPath]);

  if (exitCode === 0) {
    exitCode = runNodeScript([prismaCliPath, "db", "push", "--schema", testSchemaPath, "--force-reset"]);
  }

  if (exitCode === 0) {
    exitCode = runNodeScript(["--test", "test/app.test.js", "test/booking-time.test.js"]);
  }
} catch (error) {
  console.error(error);
} finally {
  cleanup();
}

process.exitCode = exitCode;
