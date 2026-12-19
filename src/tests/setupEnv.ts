process.env.NODE_ENV = 'test';
delete process.env.PORT;
process.env.DATABASE_URL = process.env.DATABASE_URL || 'mongodb://127.0.0.1:27017/greenbasket-test';
process.env.JWT_ACCESS_SECRET = process.env.JWT_ACCESS_SECRET || 'test-access-secret-at-least-16-chars';
process.env.JWT_REFRESH_SECRET = process.env.JWT_REFRESH_SECRET || 'test-refresh-secret-at-least-16-chars';
process.env.CLIENT_URL = process.env.CLIENT_URL || 'http://localhost:3000';
process.env.SERVER_URL = process.env.SERVER_URL || 'http://localhost:9000';
process.env.SSLCOMMERZ_STORE_ID = process.env.SSLCOMMERZ_STORE_ID || 'teststore';
process.env.SSLCOMMERZ_STORE_PASSWORD = process.env.SSLCOMMERZ_STORE_PASSWORD || 'test-store-password';
