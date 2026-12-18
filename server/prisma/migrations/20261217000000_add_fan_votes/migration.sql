CREATE TABLE "FanVote" (
    "id" SERIAL NOT NULL,
    "incidentId" INTEGER NOT NULL,
    "voterKey" TEXT NOT NULL,
    "choice" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FanVote_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "FanVote_incidentId_idx" ON "FanVote"("incidentId");
CREATE UNIQUE INDEX "FanVote_incidentId_voterKey_key" ON "FanVote"("incidentId", "voterKey");

ALTER TABLE "FanVote" ADD CONSTRAINT "FanVote_incidentId_fkey"
FOREIGN KEY ("incidentId") REFERENCES "VarIncident"("id") ON DELETE CASCADE ON UPDATE CASCADE;
