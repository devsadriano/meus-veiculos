function formatCompactDecimalPtBr(value: number, maxDecimals = 1): string {
  const rounded = Number(value.toFixed(maxDecimals))
  return Number.isInteger(rounded)
    ? String(rounded)
    : rounded.toFixed(maxDecimals).replace('.', ',')
}

export function formatTirePressure(
  front: number | null | undefined,
  rear: number | null | undefined,
): string {
  const hasFront = typeof front === 'number' && Number.isFinite(front) && front > 0
  const hasRear = typeof rear === 'number' && Number.isFinite(rear) && rear > 0

  if (!hasFront && !hasRear) {
    return '—'
  }

  const frontLabel = hasFront ? formatCompactDecimalPtBr(front, 1) : '—'
  const rearLabel = hasRear ? formatCompactDecimalPtBr(rear, 1) : '—'
  return `${frontLabel}/${rearLabel} psi`
}

export function formatBatteryVoltage(volts: number | null | undefined): string {
  if (typeof volts !== 'number' || !Number.isFinite(volts) || volts <= 0) {
    return '—'
  }
  return `${volts.toFixed(1).replace('.', ',')}V`
}

export function formatAvgPainel(avg: string | null | undefined): string {
  if (typeof avg !== 'string') {
    return '—'
  }
  const cleaned = avg.replace(/\s+/g, ' ').trim()
  if (!cleaned || cleaned.toLowerCase() === 'null') {
    return '—'
  }
  return cleaned.replace(/(\d+)\.(\d+)/g, '$1,$2')
}

