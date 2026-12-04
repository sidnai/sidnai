-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "ExistingHeating" ADD VALUE 'CHAUDIERE_GPL';
ALTER TYPE "ExistingHeating" ADD VALUE 'CHAUDIERE_CHARBON';

-- AlterTable
ALTER TABLE "Prospect" ADD COLUMN     "verdict" TEXT;

-- Reprise : les demandes arrivées par un QR code de courrier (code zone
-- renseigné) avant la résolution du canal étaient enregistrées en SITE.
UPDATE "Prospect" SET canal='COURRIER_DPE' WHERE "codeZone" IS NOT NULL AND canal='SITE';
