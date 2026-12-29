// Guard shared by the test-migration script and integration tests: tests write
// and truncate data, so they may only ever target a test database.
const TEST_SCHEMA = 'invoiceops_test';
const LOCAL_TEST_PORT = '54329';

function assertTestDatabaseUrl(value) {
  if (!value) {
    throw new Error('DATABASE_URL_TEST is not set');
  }
  const url = new URL(value);
  const isTestSchema = url.searchParams.get('schema') === TEST_SCHEMA;
  const isLocalTestDb =
    ['localhost', '127.0.0.1'].includes(url.hostname) &&
    url.port === LOCAL_TEST_PORT;
  if (!isTestSchema && !isLocalTestDb) {
    throw new Error(
      `DATABASE_URL_TEST must use ?schema=${TEST_SCHEMA} or the local test database on port ${LOCAL_TEST_PORT}`,
    );
  }
  return value;
}

module.exports = { assertTestDatabaseUrl, TEST_SCHEMA };
