/**
 * Orchestration du dimensionnement : charge les paramètres, appelle le moteur
 * pur adapté au système, et persiste le résultat avec ses hypothèses.
 */

import { prisma } from '@/lib/db';
import type { Prisma } from '@prisma/client';
import {
  loadClimateTable,
  loadCompatibilities,
  loadProducts,
  loadSizingCoefficients,
} from './snapshots';
import { getCrmSettings } from './settings';
import { calculateAirWaterSizing, type AirWaterSizingResult } from '@/lib/engines/sizing-air-water';
import { calculateAirAirSizing, type AirAirSizingResult } from '@/lib/engines/sizing-air-air';
import type { OpportuniteComplete } from './opportunites';

export interface ParametresDimensionnement {
  indoorSetpointC: number | null;
  /** Température extérieure de référence imposée, en °C × 10. */
  baseTempOverrideDeciC?: number | null;
  /** Coefficient G saisi directement, en W/(m³·K) × 1000. */
  coefficientOverrideMilli?: number | null;
}

export async function calculerAirEau(
  opportunite: OpportuniteComplete,
  parametres: ParametresDimensionnement,
): Promise<AirWaterSizingResult> {
  const [settings, climateTable, coefficients, catalog] = await Promise.all([
    getCrmSettings(),
    loadClimateTable(),
    loadSizingCoefficients(),
    loadProducts(['PAC_AIR_EAU_GROUPE_EXTERIEUR']),
  ]);

  return calculateAirWaterSizing({
    department: opportunite.property.department,
    climateZoneCode: opportunite.property.climateZoneCode,
    heatedAreaM2: opportunite.property.heatedAreaM2,
    ceilingHeightCm: opportunite.property.ceilingHeightCm,
    insulationLevel: opportunite.property.insulationLevel,
    indoorSetpointC: parametres.indoorSetpointC,
    baseTempOverrideDeciC: parametres.baseTempOverrideDeciC ?? null,
    flowTempC: opportunite.property.targetFlowTempC,
    emitterType: opportunite.property.emitterType,
    powerSupply: opportunite.property.electrical?.powerSupply ?? null,
    includesDomesticHotWater: opportunite.property.domesticHotWater !== 'AUCUN',
    safetyMarginBps: settings.airWaterSafetyMarginBps,
    coefficientOverrideMilli: parametres.coefficientOverrideMilli ?? null,
    coverageAlertBps: settings.sizingCoverageAlertBps,
    climateTable,
    coefficients,
    catalog,
  });
}

export async function calculerAirAir(
  opportunite: OpportuniteComplete,
  parametres: ParametresDimensionnement,
): Promise<AirAirSizingResult> {
  const [settings, climateTable, coefficients, catalog, compatibilities] = await Promise.all([
    getCrmSettings(),
    loadClimateTable(),
    loadSizingCoefficients(),
    loadProducts([
      'PAC_AIR_AIR_MONOSPLIT',
      'PAC_AIR_AIR_GROUPE_EXTERIEUR',
      'PAC_AIR_AIR_UNITE_INTERIEURE',
    ]),
    loadCompatibilities(),
  ]);

  const rooms = (opportunite.visit?.rooms ?? []).map((room) => ({
    id: room.id,
    name: room.name,
    areaM2Scaled: room.areaCm2Scaled,
    ceilingHeightCm: room.ceilingHeightCm,
    insulationLevel: room.insulationLevel,
    selectedProductId: room.selectedProductId,
  }));

  return calculateAirAirSizing({
    department: opportunite.property.department,
    climateZoneCode: opportunite.property.climateZoneCode,
    defaultInsulationLevel: opportunite.property.insulationLevel,
    indoorSetpointC: parametres.indoorSetpointC,
    baseTempOverrideDeciC: parametres.baseTempOverrideDeciC ?? null,
    marginBps: settings.airAirMarginBps,
    rooms,
    climateTable,
    coefficients,
    catalog,
    compatibilities,
  });
}

/** Enregistre un calcul Air/Eau avec ses hypothèses et ses candidats. */
export async function persisterAirEau(
  opportuniteId: string,
  resultat: AirWaterSizingResult,
): Promise<string> {
  const sizing = await prisma.sizingCalculation.create({
    data: {
      opportunityId: opportuniteId,
      systemType: 'AIR_EAU',
      method: resultat.method,
      assumptions: resultat.assumptions as unknown as Prisma.InputJsonValue,
      heatLossW: resultat.heatLossW,
      requiredPowerW: resultat.requiredPowerW,
      status: resultat.status,
      warnings: resultat.warnings as unknown as Prisma.InputJsonValue,
      results: {
        create: resultat.candidates.slice(0, 5).map((candidate, index) => ({
          proposedProductId: candidate.product.id,
          proposedRef: candidate.product.commercialRef,
          proposedPowerW: candidate.product.heatingPowerW,
          availablePowerW: candidate.availablePowerW,
          coverageRatioBps: candidate.coverageRatioBps,
          status: candidate.suitable ? resultat.status : 'VALIDATION_TECHNIQUE_REQUISE',
          note: candidate.note,
          position: index,
        })),
      },
    },
  });
  return sizing.id;
}

/** Enregistre un calcul Air/Air pièce par pièce. */
export async function persisterAirAir(
  opportuniteId: string,
  resultat: AirAirSizingResult,
): Promise<string> {
  const sizing = await prisma.sizingCalculation.create({
    data: {
      opportunityId: opportuniteId,
      systemType: 'AIR_AIR',
      method: resultat.method,
      assumptions: resultat.assumptions as unknown as Prisma.InputJsonValue,
      heatLossW: null,
      requiredPowerW: resultat.totalRequiredPowerW,
      status: resultat.status,
      warnings: resultat.warnings as unknown as Prisma.InputJsonValue,
      results: {
        create: resultat.rooms.map((room, index) => {
          const retenu = room.selectedProduct ?? room.proposedProduct;
          return {
            roomName: room.roomName,
            proposedProductId: retenu?.id ?? null,
            proposedRef: retenu?.commercialRef ?? null,
            proposedPowerW: retenu?.heatingPowerW ?? null,
            availablePowerW: null,
            coverageRatioBps:
              room.requiredPowerW && retenu?.heatingPowerW
                ? Math.round((retenu.heatingPowerW / room.requiredPowerW) * 10_000)
                : null,
            status: room.status,
            note: room.note,
            position: index,
          };
        }),
      },
    },
  });

  // Report des puissances calculées sur chaque pièce, pour l'affichage direct.
  await Promise.all(
    resultat.rooms.map((room) =>
      prisma.room.update({
        where: { id: room.roomId },
        data: {
          computedPowerW: room.computedPowerW,
          requiredPowerW: room.requiredPowerW,
          proposedProductId: room.proposedProduct?.id ?? null,
        },
      }),
    ),
  );

  return sizing.id;
}
