// Reads a required environment variable and fails with the variable name only.
// The value is never included in the message, so a missing secret cannot leak into a log,
// a trace or the uploaded report.
export function requireEnv(name: string): string {
  const value = process.env[name];
  if (value === undefined || value === '') {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value;
}

export function testAccount(): { email: string; password: string } {
  return {
    email: requireEnv('TEST_USER_EMAIL'),
    password: requireEnv('TEST_USER_PASSWORD'),
  };
}
