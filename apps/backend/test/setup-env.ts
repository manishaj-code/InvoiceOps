// HTTP tests never touch a real database: PrismaService is replaced in each test.
process.env.NODE_ENV = 'test';
process.env.DATABASE_URL = 'postgresql://test:test@localhost:54329/unused';
process.env.CORS_ORIGINS = 'http://localhost:5173';
process.env.JWT_SECRET = 'test-only-jwt-secret-0123456789abcdef';
process.env.WORKER_ENABLED = 'false';
// Prisma loads .env on import; keep HTTP tests away from real storage.
process.env.SUPABASE_URL = '';
