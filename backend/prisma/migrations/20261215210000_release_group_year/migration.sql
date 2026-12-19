ALTER TABLE "release_group"
  ADD COLUMN "first_release_year" SMALLINT,
  ADD CONSTRAINT "release_group_first_release_year_check" CHECK ("first_release_year" BETWEEN 1 AND 9999);
