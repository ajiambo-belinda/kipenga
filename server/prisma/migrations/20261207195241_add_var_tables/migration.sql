-- CreateTable
CREATE TABLE "VarFixture" (
    "id" SERIAL NOT NULL,
    "externalId" INTEGER NOT NULL,
    "leagueExternalId" INTEGER NOT NULL,
    "season" INTEGER NOT NULL,
    "kickoffAt" TIMESTAMP(3) NOT NULL,
    "homeTeam" TEXT NOT NULL,
    "awayTeam" TEXT NOT NULL,
    "homeGoals" INTEGER,
    "awayGoals" INTEGER,
    "eventsFetchedAt" TIMESTAMP(3),

    CONSTRAINT "VarFixture_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "VarIncident" (
    "id" SERIAL NOT NULL,
    "fixtureId" INTEGER NOT NULL,
    "minute" INTEGER NOT NULL,
    "extra" INTEGER,
    "teamName" TEXT,
    "detail" TEXT NOT NULL,

    CONSTRAINT "VarIncident_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "VarFixture_externalId_key" ON "VarFixture"("externalId");

-- CreateIndex
CREATE INDEX "VarFixture_leagueExternalId_season_idx" ON "VarFixture"("leagueExternalId", "season");

-- CreateIndex
CREATE INDEX "VarFixture_eventsFetchedAt_idx" ON "VarFixture"("eventsFetchedAt");

-- CreateIndex
CREATE INDEX "VarIncident_fixtureId_idx" ON "VarIncident"("fixtureId");

-- CreateIndex
CREATE INDEX "VarIncident_detail_idx" ON "VarIncident"("detail");

-- AddForeignKey
ALTER TABLE "VarIncident" ADD CONSTRAINT "VarIncident_fixtureId_fkey" FOREIGN KEY ("fixtureId") REFERENCES "VarFixture"("id") ON DELETE CASCADE ON UPDATE CASCADE;
