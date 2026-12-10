-- New brand palette: maroon accent replaces the old indigo default.
ALTER TABLE "Organization" ALTER COLUMN "primaryColor" SET DEFAULT '#76243f';

-- Organizations still on the old default follow the new palette.
-- Organizations that picked their own color are left unchanged.
UPDATE "Organization" SET "primaryColor" = '#76243f' WHERE lower("primaryColor") = '#4f46e5';
