-- CreateTable
CREATE TABLE "WatchlistItem" (
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "note" TEXT,
    "symbolProfileId" TEXT NOT NULL,
    "targetPrice" DOUBLE PRECISION,
    "userId" TEXT NOT NULL,

    CONSTRAINT "WatchlistItem_pkey" PRIMARY KEY ("userId","symbolProfileId")
);

-- CreateIndex
CREATE INDEX "WatchlistItem_symbolProfileId_idx" ON "WatchlistItem"("symbolProfileId");

-- AddForeignKey
ALTER TABLE "WatchlistItem" ADD CONSTRAINT "WatchlistItem_symbolProfileId_fkey" FOREIGN KEY ("symbolProfileId") REFERENCES "SymbolProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WatchlistItem" ADD CONSTRAINT "WatchlistItem_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- MigrateData: "A" references "SymbolProfile", "B" references "User"
INSERT INTO "WatchlistItem" ("symbolProfileId", "userId")
SELECT "A", "B" FROM "_UserWatchlist";

-- DropForeignKey
ALTER TABLE "_UserWatchlist" DROP CONSTRAINT "_UserWatchlist_A_fkey";

-- DropForeignKey
ALTER TABLE "_UserWatchlist" DROP CONSTRAINT "_UserWatchlist_B_fkey";

-- DropTable
DROP TABLE "_UserWatchlist";
