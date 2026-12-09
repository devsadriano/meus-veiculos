import { describe, expect, it } from 'vitest'
import {
  formatAvgPainel,
  formatBatteryVoltage,
  formatTirePressure,
} from '../app/utils/fuelTelemetry'

describe('formatTirePressure', () => {
  it('formata pressões inteiras, decimais, parciais e nulas', () => {
    expect(formatTirePressure(32, 37)).toBe('32/37 psi')
    expect(formatTirePressure(32.6, 36.2)).toBe('32,6/36,2 psi')
    expect(formatTirePressure(32, null)).toBe('32/— psi')
    expect(formatTirePressure(null, 37)).toBe('—/37 psi')
    expect(formatTirePressure(null, null)).toBe('—')
  })
})

describe('formatBatteryVoltage', () => {
  it('formata tensão em volts com vírgula ou retorna travessão', () => {
    expect(formatBatteryVoltage(13.7)).toBe('13,7V')
    expect(formatBatteryVoltage(13)).toBe('13,0V')
    expect(formatBatteryVoltage(null)).toBe('—')
    expect(formatBatteryVoltage(0)).toBe('—')
  })
})

describe('formatAvgPainel', () => {
  it('normaliza ponto decimal para vírgula e trata valores vazios', () => {
    expect(formatAvgPainel('5.9 L/100km')).toBe('5,9 L/100km')
    expect(formatAvgPainel('18,4 km/L')).toBe('18,4 km/L')
    expect(formatAvgPainel('')).toBe('—')
    expect(formatAvgPainel(null)).toBe('—')
  })
})

