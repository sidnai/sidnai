-- CreateEnum
CREATE TYPE "ZoneStatut" AS ENUM ('A_TRAITER', 'PLANIFIEE', 'DISTRIBUEE', 'EXCLUE');

-- CreateEnum
CREATE TYPE "VagueCanal" AS ENUM ('BOITAGE', 'COURRIER');

-- CreateEnum
CREATE TYPE "VagueStatut" AS ENUM ('BROUILLON', 'VALIDEE', 'DISTRIBUEE', 'CLOTUREE');

-- AlterTable
ALTER TABLE "Prospect" ADD COLUMN     "convertiLe" TIMESTAMP(3),
ADD COLUMN     "customerId" TEXT,
ADD COLUMN     "opportunityId" TEXT;

-- CreateTable
CREATE TABLE "ZoneProspection" (
    "codeZone" TEXT NOT NULL,
    "rangNational" INTEGER NOT NULL,
    "departement" TEXT NOT NULL,
    "commune" TEXT NOT NULL,
    "codePostal" TEXT NOT NULL,
    "rue" TEXT NOT NULL,
    "logements" INTEGER NOT NULL,
    "fioul" INTEGER NOT NULL,
    "gaz" INTEGER NOT NULL,
    "autresFossiles" INTEGER NOT NULL,
    "etiquetteG" INTEGER NOT NULL,
    "etiquetteF" INTEGER NOT NULL,
    "etiquetteE" INTEGER NOT NULL,
    "scoreMoyen" DOUBLE PRECISION NOT NULL,
    "potentiel" DOUBLE PRECISION NOT NULL,
    "niveauVieMoyen" INTEGER,
    "partMenagesPauvres" DOUBLE PRECISION,
    "partProprietaires" DOUBLE PRECISION,
    "statut" "ZoneStatut" NOT NULL DEFAULT 'A_TRAITER',
    "envois" INTEGER,
    "vagueId" TEXT,
    "distribueeLe" TIMESTAMP(3),
    "importeLe" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ZoneProspection_pkey" PRIMARY KEY ("codeZone")
);

-- CreateTable
CREATE TABLE "AdresseProspection" (
    "id" TEXT NOT NULL,
    "cle" TEXT NOT NULL,
    "codeZone" TEXT,
    "departement" TEXT NOT NULL,
    "adresse" TEXT NOT NULL,
    "codePostal" TEXT NOT NULL,
    "commune" TEXT NOT NULL,
    "energie" TEXT NOT NULL,
    "etiquette" TEXT NOT NULL,
    "dateDpe" TIMESTAMP(3),
    "score" DOUBLE PRECISION NOT NULL,
    "importeLe" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AdresseProspection_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OppositionAdresse" (
    "cle" TEXT NOT NULL,
    "motif" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "OppositionAdresse_pkey" PRIMARY KEY ("cle")
);

-- CreateTable
CREATE TABLE "Vague" (
    "id" TEXT NOT NULL,
    "nom" TEXT NOT NULL,
    "canal" "VagueCanal" NOT NULL,
    "statut" "VagueStatut" NOT NULL DEFAULT 'BROUILLON',
    "prevueLe" TIMESTAMP(3),
    "distribueeLe" TIMESTAMP(3),
    "notes" TEXT,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Vague_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ZoneProspection_departement_potentiel_idx" ON "ZoneProspection"("departement", "potentiel");

-- CreateIndex
CREATE INDEX "ZoneProspection_statut_potentiel_idx" ON "ZoneProspection"("statut", "potentiel");

-- CreateIndex
CREATE INDEX "ZoneProspection_vagueId_idx" ON "ZoneProspection"("vagueId");

-- CreateIndex
CREATE UNIQUE INDEX "AdresseProspection_cle_key" ON "AdresseProspection"("cle");

-- CreateIndex
CREATE INDEX "AdresseProspection_departement_score_idx" ON "AdresseProspection"("departement", "score");

-- CreateIndex
CREATE INDEX "AdresseProspection_codeZone_idx" ON "AdresseProspection"("codeZone");

-- AddForeignKey
ALTER TABLE "ZoneProspection" ADD CONSTRAINT "ZoneProspection_vagueId_fkey" FOREIGN KEY ("vagueId") REFERENCES "Vague"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AdresseProspection" ADD CONSTRAINT "AdresseProspection_codeZone_fkey" FOREIGN KEY ("codeZone") REFERENCES "ZoneProspection"("codeZone") ON DELETE SET NULL ON UPDATE CASCADE;
