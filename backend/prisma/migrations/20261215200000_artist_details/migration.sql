BEGIN;

ALTER TABLE "artist"
    ADD COLUMN "birth_year" SMALLINT,
    ADD COLUMN "death_year" SMALLINT,
    ADD CONSTRAINT "artist_life_years_check" CHECK (
        ("birth_year" IS NULL OR "birth_year" > 0) AND
        ("death_year" IS NULL OR "death_year" > 0) AND
        ("birth_year" IS NULL OR "death_year" IS NULL OR "birth_year" <= "death_year")
    );

CREATE TABLE "release_group_artist" (
    "release_group_id" INTEGER NOT NULL,
    "artist_id" INTEGER NOT NULL,
    "source_code" TEXT NOT NULL,
    "observed_at" TIMESTAMPTZ(6) NOT NULL,
    CONSTRAINT "release_group_artist_pkey" PRIMARY KEY ("release_group_id", "artist_id", "source_code"),
    CONSTRAINT "release_group_artist_release_group_id_fkey" FOREIGN KEY ("release_group_id") REFERENCES "release_group"("id") ON DELETE RESTRICT ON UPDATE NO ACTION,
    CONSTRAINT "release_group_artist_artist_id_fkey" FOREIGN KEY ("artist_id") REFERENCES "artist"("id") ON DELETE RESTRICT ON UPDATE NO ACTION,
    CONSTRAINT "release_group_artist_source_code_fkey" FOREIGN KEY ("source_code") REFERENCES "data_source"("code") ON DELETE RESTRICT ON UPDATE NO ACTION
);

CREATE INDEX "release_group_artist_artist_id_release_group_id_idx" ON "release_group_artist"("artist_id", "release_group_id");

COMMIT;
