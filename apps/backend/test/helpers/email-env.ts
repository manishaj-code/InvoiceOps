// Imported before AppModule: the environment is validated at import time.
process.env.EMAIL_INTAKE_ENCRYPTION_KEY = Buffer.alloc(32, 7).toString(
  'base64',
);
process.env.ALLOW_EMAIL_INTAKE = 'yes';
