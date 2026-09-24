UPDATE "User"
SET "level" = FLOOR(GREATEST("xp", 0) / 100.0)::int + 1;
