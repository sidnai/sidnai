-- CreateEnum
CREATE TYPE "Role" AS ENUM ('COMMERCIAL', 'ADMINISTRATIF', 'TECHNIQUE', 'ADMINISTRATEUR');

-- CreateEnum
CREATE TYPE "Civility" AS ENUM ('M', 'MME', 'M_ET_MME');

-- CreateEnum
CREATE TYPE "PropertyType" AS ENUM ('MAISON', 'APPARTEMENT');

-- CreateEnum
CREATE TYPE "InsulationLevel" AS ENUM ('TRES_BONNE', 'BONNE', 'MOYENNE', 'FAIBLE', 'TRES_FAIBLE', 'INCONNU');

-- CreateEnum
CREATE TYPE "ExistingHeating" AS ENUM ('CHAUDIERE_FIOUL', 'CHAUDIERE_GAZ', 'CHAUDIERE_BOIS', 'ELECTRIQUE', 'POMPE_A_CHALEUR', 'AUTRE', 'AUCUN');

-- CreateEnum
CREATE TYPE "EmitterType" AS ENUM ('RADIATEURS_HAUTE_TEMPERATURE', 'RADIATEURS_BASSE_TEMPERATURE', 'PLANCHER_CHAUFFANT', 'VENTILO_CONVECTEURS', 'MIXTE', 'AUCUN');

-- CreateEnum
CREATE TYPE "DomesticHotWater" AS ENUM ('BALLON_ELECTRIQUE', 'PRODUCTION_CHAUDIERE', 'BALLON_THERMODYNAMIQUE', 'AUTRE', 'AUCUN');

-- CreateEnum
CREATE TYPE "PowerSupply" AS ENUM ('MONOPHASE', 'TRIPHASE');

-- CreateEnum
CREATE TYPE "OutdoorUnitSupport" AS ENUM ('DALLE_EXISTANTE', 'DALLE_A_CREER', 'EQUERRES_MURALES', 'SUPPORTS_AU_SOL', 'AUTRE');

-- CreateEnum
CREATE TYPE "SystemType" AS ENUM ('AIR_EAU', 'AIR_AIR');

-- CreateEnum
CREATE TYPE "OpportunityStatus" AS ENUM ('NOUVEAU', 'RDV_EN_COURS', 'SIMULATION_EFFECTUEE', 'DEVIS_GENERE', 'DEVIS_ENVOYE', 'SIGNE', 'DOSSIER_ADMINISTRATIF', 'VALIDATION_TECHNIQUE', 'INSTALLATION_PLANIFIEE', 'INSTALLE', 'PERDU', 'ANNULE');

-- CreateEnum
CREATE TYPE "PhotoCategory" AS ENUM ('COMPTEUR_LINKY', 'TABLEAU_ELECTRIQUE', 'CHAUFFAGE_EXISTANT', 'CHAUDIERE_PAC_EXISTANTE', 'EMPLACEMENT_GROUPE_EXTERIEUR', 'EMPLACEMENT_UNITE_INTERIEURE', 'BALLON_EXISTANT', 'RACCORDEMENTS', 'FACADE', 'ACCES_CHANTIER', 'AUTRE');

-- CreateEnum
CREATE TYPE "DocumentCategory" AS ENUM ('PIECE_IDENTITE', 'AVIS_IMPOSITION', 'FICHE_PAIE', 'JUSTIFICATIF_DOMICILE', 'FACTURE_ENERGIE', 'DOCUMENT_AIDES', 'DEVIS_SIGNE', 'NOTE_DIMENSIONNEMENT', 'RAPPORT_VISITE', 'AUTRE');

-- CreateEnum
CREATE TYPE "DocumentStatus" AS ENUM ('MANQUANT', 'RECU', 'A_VERIFIER', 'VALIDE', 'REJETE');

-- CreateEnum
CREATE TYPE "ProductFamily" AS ENUM ('PAC_AIR_EAU_GROUPE_EXTERIEUR', 'PAC_AIR_EAU_UNITE_INTERIEURE', 'PAC_AIR_AIR_MONOSPLIT', 'PAC_AIR_AIR_GROUPE_EXTERIEUR', 'PAC_AIR_AIR_UNITE_INTERIEURE', 'BALLON', 'ACCESSOIRE');

-- CreateEnum
CREATE TYPE "PriceKind" AS ENUM ('BASE', 'OPTION', 'SERVICE');

-- CreateEnum
CREATE TYPE "AidType" AS ENUM ('MPR', 'CEE');

-- CreateEnum
CREATE TYPE "IncomeProfile" AS ENUM ('BLEU', 'JAUNE', 'VIOLET', 'ROSE');

-- CreateEnum
CREATE TYPE "SizingStatus" AS ENUM ('CONFORME', 'VALIDATION_TECHNIQUE_REQUISE', 'PARAMETRAGE_REQUIS');

-- CreateEnum
CREATE TYPE "QuoteStatus" AS ENUM ('BROUILLON', 'GENERE', 'ENVOYE', 'SIGNE', 'EXPIRE', 'ANNULE');

-- CreateEnum
CREATE TYPE "PaymentMethod" AS ENUM ('VIREMENT', 'CHEQUE', 'ESPECES');

-- CreateEnum
CREATE TYPE "QuoteLineKind" AS ENUM ('MATERIEL', 'PRESTATION', 'OPTION', 'ACCESSOIRE', 'SERVICE');

-- CreateEnum
CREATE TYPE "TaskType" AS ENUM ('BACK_OFFICE_AIDES', 'VALIDATION_TECHNIQUE', 'COLLECTE_DOCUMENTS', 'PLANIFICATION_INSTALLATION', 'RAPPEL_ENTRETIEN', 'AUTRE');

-- CreateEnum
CREATE TYPE "TaskStatus" AS ENUM ('A_FAIRE', 'EN_COURS', 'TERMINEE', 'ANNULEE');

-- CreateEnum
CREATE TYPE "SettingType" AS ENUM ('STRING', 'INT', 'BOOLEAN', 'JSON');

-- CreateTable
CREATE TABLE "User" (
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "firstName" TEXT NOT NULL,
    "lastName" TEXT NOT NULL,
    "phone" TEXT,
    "role" "Role" NOT NULL DEFAULT 'COMMERCIAL',
    "active" BOOLEAN NOT NULL DEFAULT true,
    "technicalApprovalLabel" TEXT,
    "canSignSizingNote" BOOLEAN NOT NULL DEFAULT false,
    "lastLoginAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Session" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "userAgent" TEXT,
    "ipAddress" TEXT,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "revokedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Session_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Customer" (
    "id" TEXT NOT NULL,
    "civility" "Civility" NOT NULL,
    "firstName" TEXT NOT NULL,
    "lastName" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "email" TEXT,
    "addressLine1" TEXT NOT NULL,
    "addressLine2" TEXT,
    "postalCode" TEXT NOT NULL,
    "city" TEXT NOT NULL,
    "department" TEXT NOT NULL,
    "consentGivenAt" TIMESTAMP(3),
    "consentText" TEXT,
    "ownerId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "archivedAt" TIMESTAMP(3),

    CONSTRAINT "Customer_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Household" (
    "id" TEXT NOT NULL,
    "customerId" TEXT NOT NULL,
    "peopleCount" INTEGER NOT NULL,
    "taxableIncomeCents" INTEGER NOT NULL,
    "ileDeFrance" BOOLEAN NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Household_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Property" (
    "id" TEXT NOT NULL,
    "customerId" TEXT NOT NULL,
    "addressLine1" TEXT NOT NULL,
    "addressLine2" TEXT,
    "postalCode" TEXT NOT NULL,
    "city" TEXT NOT NULL,
    "department" TEXT NOT NULL,
    "propertyType" "PropertyType",
    "primaryResidence" BOOLEAN,
    "livingAreaM2" INTEGER,
    "heatedAreaM2" INTEGER,
    "ceilingHeightCm" INTEGER,
    "constructionYear" INTEGER,
    "insulationLevel" "InsulationLevel",
    "existingHeating" "ExistingHeating",
    "emitterType" "EmitterType",
    "targetFlowTempC" INTEGER,
    "domesticHotWater" "DomesticHotWater",
    "climateZoneCode" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Property_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ElectricalInstallation" (
    "id" TEXT NOT NULL,
    "propertyId" TEXT NOT NULL,
    "powerSupply" "PowerSupply",
    "subscribedPowerKva" INTEGER,
    "pdlPrm" TEXT,
    "linkyMeter" BOOLEAN,
    "meterSerialNumber" TEXT,
    "panelObservations" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ElectricalInstallation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Opportunity" (
    "id" TEXT NOT NULL,
    "reference" TEXT NOT NULL,
    "customerId" TEXT NOT NULL,
    "propertyId" TEXT NOT NULL,
    "ownerId" TEXT NOT NULL,
    "systemType" "SystemType",
    "status" "OpportunityStatus" NOT NULL DEFAULT 'NOUVEAU',
    "provisionalInstallDate" TIMESTAMP(3),
    "provisionalDateNote" TEXT,
    "lostReason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Opportunity_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OpportunityStatusHistory" (
    "id" TEXT NOT NULL,
    "opportunityId" TEXT NOT NULL,
    "fromStatus" "OpportunityStatus",
    "toStatus" "OpportunityStatus" NOT NULL,
    "changedById" TEXT,
    "comment" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "OpportunityStatusHistory_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TechnicalVisit" (
    "id" TEXT NOT NULL,
    "opportunityId" TEXT NOT NULL,
    "visitedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "technicianId" TEXT,
    "outdoorUnitLocation" TEXT,
    "outdoorUnitSupport" "OutdoorUnitSupport",
    "outdoorUnitSupportNote" TEXT,
    "accessConstraints" TEXT,
    "pipeRoutingNotes" TEXT,
    "comments" TEXT,
    "aiSummary" TEXT,
    "aiSummaryGeneratedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TechnicalVisit_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Room" (
    "id" TEXT NOT NULL,
    "visitId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "areaCm2Scaled" INTEGER NOT NULL,
    "ceilingHeightCm" INTEGER NOT NULL,
    "insulationLevel" "InsulationLevel",
    "computedPowerW" INTEGER,
    "requiredPowerW" INTEGER,
    "proposedProductId" TEXT,
    "selectedProductId" TEXT,
    "position" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Room_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Photo" (
    "id" TEXT NOT NULL,
    "visitId" TEXT NOT NULL,
    "category" "PhotoCategory" NOT NULL,
    "caption" TEXT,
    "storageKey" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "sizeBytes" INTEGER NOT NULL,
    "width" INTEGER,
    "height" INTEGER,
    "annotations" JSONB,
    "uploadedById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Photo_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Document" (
    "id" TEXT NOT NULL,
    "customerId" TEXT NOT NULL,
    "opportunityId" TEXT,
    "category" "DocumentCategory" NOT NULL,
    "status" "DocumentStatus" NOT NULL DEFAULT 'RECU',
    "label" TEXT,
    "storageKey" TEXT,
    "fileName" TEXT,
    "mimeType" TEXT,
    "sizeBytes" INTEGER,
    "contentHash" TEXT,
    "reviewNote" TEXT,
    "reviewedAt" TIMESTAMP(3),
    "reviewedById" TEXT,
    "uploadedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Document_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Product" (
    "id" TEXT NOT NULL,
    "family" "ProductFamily" NOT NULL,
    "brand" TEXT NOT NULL,
    "range" TEXT NOT NULL,
    "model" TEXT NOT NULL,
    "commercialRef" TEXT NOT NULL,
    "manufacturerRef" TEXT,
    "articleCode" TEXT,
    "photoStorageKey" TEXT,
    "photoPath" TEXT,
    "heatingPowerW" INTEGER,
    "coolingPowerW" INTEGER,
    "powerSupply" "PowerSupply",
    "refrigerant" TEXT,
    "maxIndoorUnits" INTEGER,
    "specifications" JSONB,
    "sourceDocument" TEXT,
    "sourceVersion" TEXT,
    "documentationPath" TEXT,
    "notes" TEXT,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Product_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ProductCompatibility" (
    "id" TEXT NOT NULL,
    "parentId" TEXT NOT NULL,
    "childId" TEXT NOT NULL,
    "note" TEXT,

    CONSTRAINT "ProductCompatibility_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ProductPerformancePoint" (
    "id" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "outdoorTempDeciC" INTEGER NOT NULL,
    "flowTempC" INTEGER NOT NULL,
    "availablePowerW" INTEGER NOT NULL,
    "cop" INTEGER,
    "sourceDocument" TEXT,

    CONSTRAINT "ProductPerformancePoint_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PriceRule" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "kind" "PriceKind" NOT NULL,
    "systemType" "SystemType",
    "amountCents" INTEGER NOT NULL,
    "vatRateBps" INTEGER,
    "conditions" JSONB,
    "description" TEXT,
    "validFrom" TIMESTAMP(3) NOT NULL,
    "validUntil" TIMESTAMP(3),
    "active" BOOLEAN NOT NULL DEFAULT true,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PriceRule_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Discount" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "amountCents" INTEGER NOT NULL,
    "validityDays" INTEGER NOT NULL,
    "systemType" "SystemType",
    "description" TEXT,
    "validFrom" TIMESTAMP(3) NOT NULL,
    "validUntil" TIMESTAMP(3),
    "active" BOOLEAN NOT NULL DEFAULT true,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Discount_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AidScheme" (
    "id" TEXT NOT NULL,
    "type" "AidType" NOT NULL,
    "code" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "operator" TEXT,
    "campaign" TEXT,
    "systemType" "SystemType",
    "sourceReference" TEXT,
    "validFrom" TIMESTAMP(3) NOT NULL,
    "validUntil" TIMESTAMP(3),
    "active" BOOLEAN NOT NULL DEFAULT true,
    "version" INTEGER NOT NULL DEFAULT 1,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AidScheme_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AidThreshold" (
    "id" TEXT NOT NULL,
    "schemeId" TEXT NOT NULL,
    "peopleCount" INTEGER,
    "isIncrement" BOOLEAN NOT NULL DEFAULT false,
    "ileDeFrance" BOOLEAN NOT NULL,
    "bleuMaxCents" INTEGER NOT NULL,
    "jauneMaxCents" INTEGER NOT NULL,
    "violetMaxCents" INTEGER NOT NULL,

    CONSTRAINT "AidThreshold_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AidAmount" (
    "id" TEXT NOT NULL,
    "schemeId" TEXT NOT NULL,
    "profile" "IncomeProfile" NOT NULL,
    "amountCents" INTEGER NOT NULL,
    "minAreaM2" INTEGER,
    "maxAreaM2" INTEGER,
    "reductionBelowAreaCents" INTEGER,
    "reductionBelowAreaM2" INTEGER,
    "note" TEXT,

    CONSTRAINT "AidAmount_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AidCalculation" (
    "id" TEXT NOT NULL,
    "opportunityId" TEXT NOT NULL,
    "peopleCount" INTEGER NOT NULL,
    "taxableIncomeCents" INTEGER NOT NULL,
    "ileDeFrance" BOOLEAN NOT NULL,
    "heatedAreaM2" INTEGER,
    "systemType" "SystemType" NOT NULL,
    "profile" "IncomeProfile" NOT NULL,
    "mprAmountCents" INTEGER NOT NULL,
    "ceeAmountCents" INTEGER NOT NULL,
    "totalAidsCents" INTEGER NOT NULL,
    "warnings" JSONB NOT NULL,
    "schemeSnapshot" JSONB NOT NULL,
    "computedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AidCalculation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ClimateBaseTemperature" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "departments" TEXT[],
    "baseTempDeciC" INTEGER NOT NULL,
    "technicallyValidated" BOOLEAN NOT NULL DEFAULT false,
    "validatedBy" TEXT,
    "validatedAt" TIMESTAMP(3),
    "sourceReference" TEXT,
    "allowedForAirWater" BOOLEAN NOT NULL DEFAULT false,
    "allowedForAirAir" BOOLEAN NOT NULL DEFAULT true,
    "validFrom" TIMESTAMP(3) NOT NULL,
    "validUntil" TIMESTAMP(3),
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ClimateBaseTemperature_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SizingCoefficient" (
    "id" TEXT NOT NULL,
    "systemType" "SystemType" NOT NULL,
    "insulationLevel" "InsulationLevel" NOT NULL,
    "coefficientMilli" INTEGER NOT NULL,
    "technicallyValidated" BOOLEAN NOT NULL DEFAULT false,
    "validatedBy" TEXT,
    "validatedAt" TIMESTAMP(3),
    "sourceReference" TEXT,
    "validFrom" TIMESTAMP(3) NOT NULL,
    "validUntil" TIMESTAMP(3),
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SizingCoefficient_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SizingCalculation" (
    "id" TEXT NOT NULL,
    "opportunityId" TEXT NOT NULL,
    "systemType" "SystemType" NOT NULL,
    "method" TEXT NOT NULL,
    "assumptions" JSONB NOT NULL,
    "heatLossW" INTEGER,
    "requiredPowerW" INTEGER,
    "status" "SizingStatus" NOT NULL,
    "warnings" JSONB NOT NULL,
    "validatedById" TEXT,
    "validatedAt" TIMESTAMP(3),
    "computedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SizingCalculation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SizingResult" (
    "id" TEXT NOT NULL,
    "sizingId" TEXT NOT NULL,
    "roomName" TEXT,
    "proposedProductId" TEXT,
    "proposedRef" TEXT,
    "proposedPowerW" INTEGER,
    "availablePowerW" INTEGER,
    "coverageRatioBps" INTEGER,
    "status" "SizingStatus" NOT NULL,
    "note" TEXT,
    "position" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "SizingResult_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Quote" (
    "id" TEXT NOT NULL,
    "number" TEXT NOT NULL,
    "opportunityId" TEXT NOT NULL,
    "status" "QuoteStatus" NOT NULL DEFAULT 'BROUILLON',
    "currentVersionId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Quote_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "QuoteVersion" (
    "id" TEXT NOT NULL,
    "quoteId" TEXT NOT NULL,
    "versionNumber" INTEGER NOT NULL,
    "supersedesId" TEXT,
    "issuedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "discountExpiresAt" TIMESTAMP(3),
    "systemType" "SystemType" NOT NULL,
    "catalogPriceCents" INTEGER NOT NULL,
    "discountLabel" TEXT,
    "discountAmountCents" INTEGER NOT NULL DEFAULT 0,
    "priceAfterDiscountCents" INTEGER NOT NULL,
    "mprAmountCents" INTEGER NOT NULL DEFAULT 0,
    "ceeAmountCents" INTEGER NOT NULL DEFAULT 0,
    "remainingCostCents" INTEGER NOT NULL,
    "paymentMethod" "PaymentMethod",
    "paymentNote" TEXT,
    "snapshot" JSONB NOT NULL,
    "checks" JSONB,
    "warnings" JSONB,
    "pdfStorageKey" TEXT,
    "pdfHash" TEXT,
    "locked" BOOLEAN NOT NULL DEFAULT false,
    "frozenAt" TIMESTAMP(3),
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "QuoteVersion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "QuoteLine" (
    "id" TEXT NOT NULL,
    "versionId" TEXT NOT NULL,
    "kind" "QuoteLineKind" NOT NULL,
    "label" TEXT NOT NULL,
    "description" TEXT,
    "productId" TEXT,
    "reference" TEXT,
    "quantity" INTEGER NOT NULL DEFAULT 1,
    "unitPriceCents" INTEGER NOT NULL DEFAULT 0,
    "totalCents" INTEGER NOT NULL DEFAULT 0,
    "includedInBase" BOOLEAN NOT NULL DEFAULT false,
    "position" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "QuoteLine_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Signature" (
    "id" TEXT NOT NULL,
    "versionId" TEXT NOT NULL,
    "signerName" TEXT NOT NULL,
    "signerEmail" TEXT,
    "signatureImageKey" TEXT,
    "signedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "ipAddress" TEXT,
    "userAgent" TEXT,
    "documentHash" TEXT NOT NULL,
    "provider" TEXT NOT NULL DEFAULT 'INTERNE',
    "providerReference" TEXT,
    "evidence" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Signature_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Installation" (
    "id" TEXT NOT NULL,
    "opportunityId" TEXT NOT NULL,
    "provisionalDate" TIMESTAMP(3),
    "confirmedDate" TIMESTAMP(3),
    "commissioningDate" TIMESTAMP(3),
    "technicianNotes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Installation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Task" (
    "id" TEXT NOT NULL,
    "opportunityId" TEXT,
    "type" "TaskType" NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "assigneeRole" "Role",
    "assigneeId" TEXT,
    "dueDate" TIMESTAMP(3),
    "status" "TaskStatus" NOT NULL DEFAULT 'A_FAIRE',
    "completedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Task_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MaintenanceReminder" (
    "id" TEXT NOT NULL,
    "installationId" TEXT NOT NULL,
    "dueDate" TIMESTAMP(3) NOT NULL,
    "year" INTEGER NOT NULL,
    "status" "TaskStatus" NOT NULL DEFAULT 'A_FAIRE',
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MaintenanceReminder_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Setting" (
    "id" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "type" "SettingType" NOT NULL,
    "value" TEXT NOT NULL,
    "description" TEXT,
    "requiresValidation" BOOLEAN NOT NULL DEFAULT false,
    "updatedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Setting_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TextTemplate" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "requiresLegalValidation" BOOLEAN NOT NULL DEFAULT false,
    "validatedBy" TEXT,
    "validatedAt" TIMESTAMP(3),
    "validFrom" TIMESTAMP(3) NOT NULL,
    "validUntil" TIMESTAMP(3),
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TextTemplate_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AuditLog" (
    "id" TEXT NOT NULL,
    "userId" TEXT,
    "action" TEXT NOT NULL,
    "entity" TEXT NOT NULL,
    "entityId" TEXT,
    "before" JSONB,
    "after" JSONB,
    "reason" TEXT,
    "ipAddress" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AuditLog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SyncOperation" (
    "id" TEXT NOT NULL,
    "clientOpId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "entity" TEXT NOT NULL,
    "operation" TEXT NOT NULL,
    "payload" JSONB NOT NULL,
    "appliedAt" TIMESTAMP(3),
    "error" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SyncOperation_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "User_email_key" ON "User"("email");

-- CreateIndex
CREATE INDEX "User_role_active_idx" ON "User"("role", "active");

-- CreateIndex
CREATE UNIQUE INDEX "Session_tokenHash_key" ON "Session"("tokenHash");

-- CreateIndex
CREATE INDEX "Session_userId_idx" ON "Session"("userId");

-- CreateIndex
CREATE INDEX "Customer_ownerId_idx" ON "Customer"("ownerId");

-- CreateIndex
CREATE INDEX "Customer_lastName_postalCode_idx" ON "Customer"("lastName", "postalCode");

-- CreateIndex
CREATE UNIQUE INDEX "Household_customerId_key" ON "Household"("customerId");

-- CreateIndex
CREATE INDEX "Property_customerId_idx" ON "Property"("customerId");

-- CreateIndex
CREATE UNIQUE INDEX "ElectricalInstallation_propertyId_key" ON "ElectricalInstallation"("propertyId");

-- CreateIndex
CREATE UNIQUE INDEX "Opportunity_reference_key" ON "Opportunity"("reference");

-- CreateIndex
CREATE INDEX "Opportunity_ownerId_status_idx" ON "Opportunity"("ownerId", "status");

-- CreateIndex
CREATE INDEX "Opportunity_customerId_idx" ON "Opportunity"("customerId");

-- CreateIndex
CREATE INDEX "OpportunityStatusHistory_opportunityId_createdAt_idx" ON "OpportunityStatusHistory"("opportunityId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "TechnicalVisit_opportunityId_key" ON "TechnicalVisit"("opportunityId");

-- CreateIndex
CREATE INDEX "Room_visitId_position_idx" ON "Room"("visitId", "position");

-- CreateIndex
CREATE INDEX "Photo_visitId_category_idx" ON "Photo"("visitId", "category");

-- CreateIndex
CREATE INDEX "Document_customerId_category_idx" ON "Document"("customerId", "category");

-- CreateIndex
CREATE INDEX "Document_opportunityId_idx" ON "Document"("opportunityId");

-- CreateIndex
CREATE UNIQUE INDEX "Product_articleCode_key" ON "Product"("articleCode");

-- CreateIndex
CREATE INDEX "Product_family_active_idx" ON "Product"("family", "active");

-- CreateIndex
CREATE INDEX "Product_brand_range_idx" ON "Product"("brand", "range");

-- CreateIndex
CREATE UNIQUE INDEX "ProductCompatibility_parentId_childId_key" ON "ProductCompatibility"("parentId", "childId");

-- CreateIndex
CREATE INDEX "ProductPerformancePoint_productId_idx" ON "ProductPerformancePoint"("productId");

-- CreateIndex
CREATE UNIQUE INDEX "ProductPerformancePoint_productId_outdoorTempDeciC_flowTemp_key" ON "ProductPerformancePoint"("productId", "outdoorTempDeciC", "flowTempC");

-- CreateIndex
CREATE INDEX "PriceRule_code_active_validFrom_idx" ON "PriceRule"("code", "active", "validFrom");

-- CreateIndex
CREATE INDEX "Discount_code_active_validFrom_idx" ON "Discount"("code", "active", "validFrom");

-- CreateIndex
CREATE INDEX "AidScheme_type_active_validFrom_idx" ON "AidScheme"("type", "active", "validFrom");

-- CreateIndex
CREATE UNIQUE INDEX "AidThreshold_schemeId_peopleCount_isIncrement_ileDeFrance_key" ON "AidThreshold"("schemeId", "peopleCount", "isIncrement", "ileDeFrance");

-- CreateIndex
CREATE UNIQUE INDEX "AidAmount_schemeId_profile_minAreaM2_maxAreaM2_key" ON "AidAmount"("schemeId", "profile", "minAreaM2", "maxAreaM2");

-- CreateIndex
CREATE INDEX "AidCalculation_opportunityId_computedAt_idx" ON "AidCalculation"("opportunityId", "computedAt");

-- CreateIndex
CREATE INDEX "ClimateBaseTemperature_code_active_idx" ON "ClimateBaseTemperature"("code", "active");

-- CreateIndex
CREATE UNIQUE INDEX "SizingCoefficient_systemType_insulationLevel_validFrom_key" ON "SizingCoefficient"("systemType", "insulationLevel", "validFrom");

-- CreateIndex
CREATE INDEX "SizingCalculation_opportunityId_computedAt_idx" ON "SizingCalculation"("opportunityId", "computedAt");

-- CreateIndex
CREATE INDEX "SizingResult_sizingId_position_idx" ON "SizingResult"("sizingId", "position");

-- CreateIndex
CREATE UNIQUE INDEX "Quote_number_key" ON "Quote"("number");

-- CreateIndex
CREATE UNIQUE INDEX "Quote_currentVersionId_key" ON "Quote"("currentVersionId");

-- CreateIndex
CREATE INDEX "Quote_opportunityId_idx" ON "Quote"("opportunityId");

-- CreateIndex
CREATE INDEX "QuoteVersion_quoteId_idx" ON "QuoteVersion"("quoteId");

-- CreateIndex
CREATE UNIQUE INDEX "QuoteVersion_quoteId_versionNumber_key" ON "QuoteVersion"("quoteId", "versionNumber");

-- CreateIndex
CREATE INDEX "QuoteLine_versionId_position_idx" ON "QuoteLine"("versionId", "position");

-- CreateIndex
CREATE UNIQUE INDEX "Signature_versionId_key" ON "Signature"("versionId");

-- CreateIndex
CREATE UNIQUE INDEX "Installation_opportunityId_key" ON "Installation"("opportunityId");

-- CreateIndex
CREATE INDEX "Task_status_dueDate_idx" ON "Task"("status", "dueDate");

-- CreateIndex
CREATE INDEX "Task_opportunityId_idx" ON "Task"("opportunityId");

-- CreateIndex
CREATE INDEX "MaintenanceReminder_dueDate_status_idx" ON "MaintenanceReminder"("dueDate", "status");

-- CreateIndex
CREATE UNIQUE INDEX "Setting_key_key" ON "Setting"("key");

-- CreateIndex
CREATE INDEX "Setting_category_idx" ON "Setting"("category");

-- CreateIndex
CREATE INDEX "TextTemplate_code_active_validFrom_idx" ON "TextTemplate"("code", "active", "validFrom");

-- CreateIndex
CREATE INDEX "AuditLog_entity_entityId_createdAt_idx" ON "AuditLog"("entity", "entityId", "createdAt");

-- CreateIndex
CREATE INDEX "AuditLog_userId_createdAt_idx" ON "AuditLog"("userId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "SyncOperation_clientOpId_key" ON "SyncOperation"("clientOpId");

-- CreateIndex
CREATE INDEX "SyncOperation_userId_appliedAt_idx" ON "SyncOperation"("userId", "appliedAt");

-- AddForeignKey
ALTER TABLE "Session" ADD CONSTRAINT "Session_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Customer" ADD CONSTRAINT "Customer_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Household" ADD CONSTRAINT "Household_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Property" ADD CONSTRAINT "Property_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ElectricalInstallation" ADD CONSTRAINT "ElectricalInstallation_propertyId_fkey" FOREIGN KEY ("propertyId") REFERENCES "Property"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Opportunity" ADD CONSTRAINT "Opportunity_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Opportunity" ADD CONSTRAINT "Opportunity_propertyId_fkey" FOREIGN KEY ("propertyId") REFERENCES "Property"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Opportunity" ADD CONSTRAINT "Opportunity_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OpportunityStatusHistory" ADD CONSTRAINT "OpportunityStatusHistory_opportunityId_fkey" FOREIGN KEY ("opportunityId") REFERENCES "Opportunity"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TechnicalVisit" ADD CONSTRAINT "TechnicalVisit_opportunityId_fkey" FOREIGN KEY ("opportunityId") REFERENCES "Opportunity"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TechnicalVisit" ADD CONSTRAINT "TechnicalVisit_technicianId_fkey" FOREIGN KEY ("technicianId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Room" ADD CONSTRAINT "Room_visitId_fkey" FOREIGN KEY ("visitId") REFERENCES "TechnicalVisit"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Room" ADD CONSTRAINT "Room_proposedProductId_fkey" FOREIGN KEY ("proposedProductId") REFERENCES "Product"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Room" ADD CONSTRAINT "Room_selectedProductId_fkey" FOREIGN KEY ("selectedProductId") REFERENCES "Product"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Photo" ADD CONSTRAINT "Photo_visitId_fkey" FOREIGN KEY ("visitId") REFERENCES "TechnicalVisit"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Photo" ADD CONSTRAINT "Photo_uploadedById_fkey" FOREIGN KEY ("uploadedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Document" ADD CONSTRAINT "Document_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Document" ADD CONSTRAINT "Document_opportunityId_fkey" FOREIGN KEY ("opportunityId") REFERENCES "Opportunity"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Document" ADD CONSTRAINT "Document_uploadedById_fkey" FOREIGN KEY ("uploadedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProductCompatibility" ADD CONSTRAINT "ProductCompatibility_parentId_fkey" FOREIGN KEY ("parentId") REFERENCES "Product"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProductCompatibility" ADD CONSTRAINT "ProductCompatibility_childId_fkey" FOREIGN KEY ("childId") REFERENCES "Product"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProductPerformancePoint" ADD CONSTRAINT "ProductPerformancePoint_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AidThreshold" ADD CONSTRAINT "AidThreshold_schemeId_fkey" FOREIGN KEY ("schemeId") REFERENCES "AidScheme"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AidAmount" ADD CONSTRAINT "AidAmount_schemeId_fkey" FOREIGN KEY ("schemeId") REFERENCES "AidScheme"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AidCalculation" ADD CONSTRAINT "AidCalculation_opportunityId_fkey" FOREIGN KEY ("opportunityId") REFERENCES "Opportunity"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SizingCalculation" ADD CONSTRAINT "SizingCalculation_opportunityId_fkey" FOREIGN KEY ("opportunityId") REFERENCES "Opportunity"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SizingResult" ADD CONSTRAINT "SizingResult_sizingId_fkey" FOREIGN KEY ("sizingId") REFERENCES "SizingCalculation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Quote" ADD CONSTRAINT "Quote_opportunityId_fkey" FOREIGN KEY ("opportunityId") REFERENCES "Opportunity"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QuoteVersion" ADD CONSTRAINT "QuoteVersion_quoteId_fkey" FOREIGN KEY ("quoteId") REFERENCES "Quote"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QuoteLine" ADD CONSTRAINT "QuoteLine_versionId_fkey" FOREIGN KEY ("versionId") REFERENCES "QuoteVersion"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QuoteLine" ADD CONSTRAINT "QuoteLine_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Signature" ADD CONSTRAINT "Signature_versionId_fkey" FOREIGN KEY ("versionId") REFERENCES "QuoteVersion"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Installation" ADD CONSTRAINT "Installation_opportunityId_fkey" FOREIGN KEY ("opportunityId") REFERENCES "Opportunity"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Task" ADD CONSTRAINT "Task_opportunityId_fkey" FOREIGN KEY ("opportunityId") REFERENCES "Opportunity"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Task" ADD CONSTRAINT "Task_assigneeId_fkey" FOREIGN KEY ("assigneeId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MaintenanceReminder" ADD CONSTRAINT "MaintenanceReminder_installationId_fkey" FOREIGN KEY ("installationId") REFERENCES "Installation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AuditLog" ADD CONSTRAINT "AuditLog_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
