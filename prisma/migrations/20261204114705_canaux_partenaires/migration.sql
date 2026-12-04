-- CreateEnum
CREATE TYPE "CanalLead" AS ENUM ('COURRIER_DPE', 'ACHETEURS_DVF', 'PARTENAIRE', 'CSE', 'ASSOCIATION', 'THERMOGRAPHIE', 'PRESSE', 'PARRAINAGE', 'SITE', 'AUTRE');

-- CreateEnum
CREATE TYPE "TypePartenaire" AS ENUM ('DISTRIBUTEUR_FIOUL', 'RAMONEUR', 'CHAUFFAGISTE', 'CSE', 'ASSOCIATION', 'PRESSE', 'COLLECTIVITE', 'CLIENT_PARRAIN', 'AUTRE');

-- CreateEnum
CREATE TYPE "SourceAdresse" AS ENUM ('DPE_FILOSOFI', 'ACHAT_DVF');

-- AlterTable
ALTER TABLE "AdresseProspection" ADD COLUMN     "dateAchat" TIMESTAMP(3),
ADD COLUMN     "source" "SourceAdresse" NOT NULL DEFAULT 'DPE_FILOSOFI',
ADD COLUMN     "vagueId" TEXT;

-- AlterTable
ALTER TABLE "Prospect" ADD COLUMN     "canal" "CanalLead" NOT NULL DEFAULT 'SITE',
ADD COLUMN     "partenaireId" TEXT,
ADD COLUMN     "priorite" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "rappelAvant" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "Partenaire" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "nom" TEXT NOT NULL,
    "type" "TypePartenaire" NOT NULL,
    "contactNom" TEXT,
    "telephone" TEXT,
    "email" TEXT,
    "adresse" TEXT,
    "conventionSigneeLe" TIMESTAMP(3),
    "conditions" TEXT,
    "customerId" TEXT,
    "actif" BOOLEAN NOT NULL DEFAULT true,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Partenaire_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Partenaire_code_key" ON "Partenaire"("code");

-- CreateIndex
CREATE INDEX "Partenaire_type_actif_idx" ON "Partenaire"("type", "actif");

-- CreateIndex
CREATE INDEX "AdresseProspection_source_dateAchat_idx" ON "AdresseProspection"("source", "dateAchat");

-- CreateIndex
CREATE INDEX "AdresseProspection_vagueId_idx" ON "AdresseProspection"("vagueId");

-- CreateIndex
CREATE INDEX "Prospect_canal_idx" ON "Prospect"("canal");

-- CreateIndex
CREATE INDEX "Prospect_partenaireId_idx" ON "Prospect"("partenaireId");

-- AddForeignKey
ALTER TABLE "Prospect" ADD CONSTRAINT "Prospect_partenaireId_fkey" FOREIGN KEY ("partenaireId") REFERENCES "Partenaire"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AdresseProspection" ADD CONSTRAINT "AdresseProspection_vagueId_fkey" FOREIGN KEY ("vagueId") REFERENCES "Vague"("id") ON DELETE SET NULL ON UPDATE CASCADE;
