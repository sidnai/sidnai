-- CreateEnum
CREATE TYPE "ProspectStatus" AS ENUM ('NOUVEAU', 'RAPPELE', 'QUALIFIE', 'SIGNE', 'NON_ELIGIBLE', 'OPPOSITION');

-- CreateTable
CREATE TABLE "Prospect" (
    "id" TEXT NOT NULL,
    "codeZone" TEXT,
    "nom" TEXT NOT NULL,
    "telephone" TEXT NOT NULL,
    "email" TEXT,
    "codePostal" TEXT NOT NULL,
    "department" TEXT NOT NULL,
    "ileDeFrance" BOOLEAN NOT NULL,
    "peopleCount" INTEGER NOT NULL,
    "proprietaireOccupant" BOOLEAN NOT NULL,
    "maison" BOOLEAN NOT NULL,
    "existingHeating" "ExistingHeating" NOT NULL,
    "profilEstime" "IncomeProfile" NOT NULL,
    "consentGivenAt" TIMESTAMP(3) NOT NULL,
    "consentText" TEXT NOT NULL,
    "status" "ProspectStatus" NOT NULL DEFAULT 'NOUVEAU',
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Prospect_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Prospect_status_createdAt_idx" ON "Prospect"("status", "createdAt");

-- CreateIndex
CREATE INDEX "Prospect_codeZone_idx" ON "Prospect"("codeZone");
