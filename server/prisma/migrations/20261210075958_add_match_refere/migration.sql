-- AlterTable
ALTER TABLE "Match" ADD COLUMN     "awayRed" INTEGER,
ADD COLUMN     "awayYellow" INTEGER,
ADD COLUMN     "homeRed" INTEGER,
ADD COLUMN     "homeYellow" INTEGER,
ADD COLUMN     "referee" TEXT;

-- CreateIndex
CREATE INDEX "Match_referee_idx" ON "Match"("referee");
