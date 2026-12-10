// Integration tests use a dedicated database. Never point this at production.
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL || "postgresql://taskflow:taskflow@localhost:5432/taskflow_test?schema=public";
process.env.DIRECT_URL = process.env.DATABASE_URL;
process.env.APP_URL = process.env.APP_URL || "http://localhost:3000";
process.env.STORAGE_LOCAL_DIR = process.env.STORAGE_LOCAL_DIR || "storage/test-uploads";
