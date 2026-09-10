/**
 * Lecture typée des paramètres administrables.
 * Aucun appelant ne doit coder une valeur en dur : tout passe par ici.
 */

import { prisma } from '@/lib/db';

export type SettingsMap = Map<string, string>;

export async function loadSettings(): Promise<SettingsMap> {
  const rows = await prisma.setting.findMany();
  return new Map(rows.map((row) => [row.key, row.value] as const));
}

export function settingInt(settings: SettingsMap, key: string, fallback: number): number {
  const raw = settings.get(key);
  if (raw === undefined || raw.trim() === '') return fallback;
  const value = Number.parseInt(raw, 10);
  return Number.isFinite(value) ? value : fallback;
}

export function settingBool(settings: SettingsMap, key: string, fallback = false): boolean {
  const raw = settings.get(key);
  if (raw === undefined) return fallback;
  return raw === 'true' || raw === '1';
}

export function settingString(settings: SettingsMap, key: string): string | null {
  const raw = settings.get(key);
  return raw === undefined || raw.trim() === '' ? null : raw;
}

/** Paramètres du parcours commercial, résolus une fois par requête. */
export interface CrmSettings {
  quoteValidityDays: number;
  cashPaymentLimitCents: number;
  airAirMarginBps: number;
  airWaterSafetyMarginBps: number;
  /** Couverture minimale attendue, en points de base. null = non paramétré. */
  sizingCoverageAlertBps: number | null;
  indoorSetpointDefaultC: number | null;
  maintenanceFirstReminderYear: number;
  maintenanceRecurring: boolean;
  installLeadDaysMin: number;
  installLeadDaysMax: number;
  warranty10yEnabled: boolean;
  enforceOwnerScope: boolean;
  company: {
    name: string | null;
    address: string | null;
    siret: string | null;
    phone: string | null;
    email: string | null;
    rgeLabel: string | null;
    insurance: string | null;
    logoPath: string | null;
  };
  vatRateBps: number | null;
}

export async function getCrmSettings(): Promise<CrmSettings> {
  const settings = await loadSettings();
  const vatRaw = settingString(settings, 'VAT_RATE_BPS');
  const setpointRaw = settingString(settings, 'INDOOR_SETPOINT_DEFAULT_C');

  return {
    quoteValidityDays: settingInt(settings, 'QUOTE_VALIDITY_DAYS', 25),
    cashPaymentLimitCents: settingInt(settings, 'CASH_PAYMENT_LIMIT_CENTS', 100_000),
    airAirMarginBps: settingInt(settings, 'AIR_AIR_MARGIN_BPS', 2_000),
    airWaterSafetyMarginBps: settingInt(settings, 'AIR_EAU_SAFETY_MARGIN_BPS', 0),
    sizingCoverageAlertBps: (() => {
      const brut = settingString(settings, 'SIZING_COVERAGE_ALERT_BPS');
      return brut === null ? null : Number.parseInt(brut, 10);
    })(),
    indoorSetpointDefaultC: setpointRaw === null ? null : Number.parseInt(setpointRaw, 10),
    maintenanceFirstReminderYear: settingInt(settings, 'MAINTENANCE_FIRST_REMINDER_YEAR', 4),
    maintenanceRecurring: settingBool(settings, 'MAINTENANCE_REMINDER_RECURRING', true),
    installLeadDaysMin: settingInt(settings, 'INSTALL_LEAD_DAYS_MIN', 7),
    installLeadDaysMax: settingInt(settings, 'INSTALL_LEAD_DAYS_MAX', 10),
    warranty10yEnabled: settingBool(settings, 'WARRANTY_10Y_ENABLED', false),
    enforceOwnerScope: settingBool(settings, 'ENFORCE_OWNER_SCOPE', true),
    company: {
      name: settingString(settings, 'COMPANY_NAME'),
      address: settingString(settings, 'COMPANY_ADDRESS'),
      siret: settingString(settings, 'COMPANY_SIRET'),
      phone: settingString(settings, 'COMPANY_PHONE'),
      email: settingString(settings, 'COMPANY_EMAIL'),
      rgeLabel: settingString(settings, 'COMPANY_RGE_LABEL'),
      insurance: settingString(settings, 'COMPANY_INSURANCE'),
      logoPath: settingString(settings, 'COMPANY_LOGO_PATH'),
    },
    vatRateBps: vatRaw === null ? null : Number.parseInt(vatRaw, 10),
  };
}
