export type OcrImageRole = 'bomba' | 'painel' | 'ambos' | 'outro'
export type FuelPhotoRole = 'auto' | OcrImageRole

export interface PhotoWithRole<T = Blob> {
  id: string
  role: FuelPhotoRole
  blob: T
}

export interface ResolvePhotoBlobsOptions {
  isEditing?: boolean
  hasExistingBomba?: boolean
  hasExistingPainel?: boolean
}

const VALID_OCR_ROLES: ReadonlySet<OcrImageRole> = new Set([
  'bomba',
  'painel',
  'ambos',
  'outro',
])

export function sanitizeOcrImageRoles(raw: unknown, expectedLength: number): OcrImageRole[] {
  const count = Math.max(0, Math.trunc(expectedLength))
  const source = Array.isArray(raw) ? raw : []
  const result: OcrImageRole[] = []

  for (let i = 0; i < count; i += 1) {
    const item = source[i]
    const normalized = typeof item === 'string' ? item.trim().toLowerCase() : ''
    result.push(
      VALID_OCR_ROLES.has(normalized as OcrImageRole) ? (normalized as OcrImageRole) : 'outro',
    )
  }

  return result
}

export function applyOcrRolesToPhotos<T extends { role: FuelPhotoRole }>(
  photos: T[],
  roles: OcrImageRole[],
): T[] {
  return photos.map((photo, idx) => {
    const role = roles[idx]
    return role ? { ...photo, role } : photo
  })
}

export function cyclePhotoRole<T extends { id: string; role: FuelPhotoRole }>(
  photos: T[],
  targetId: string,
): T[] {
  const target = photos.find((p) => p.id === targetId)
  if (!target) {
    return photos
  }

  const nextRole: 'bomba' | 'painel' = target.role === 'bomba' ? 'painel' : 'bomba'
  const oppositeRole: 'bomba' | 'painel' = nextRole === 'bomba' ? 'painel' : 'bomba'

  return photos.map((photo) => {
    if (photo.id === targetId) {
      return { ...photo, role: nextRole }
    }
    if (photos.length === 2 && photo.role === nextRole) {
      return { ...photo, role: oppositeRole }
    }
    return photo
  })
}

export function resolvePhotoBlobsForSave<T>(
  photos: PhotoWithRole<T>[],
  options: ResolvePhotoBlobsOptions = {},
): {
  bombaBlob: T | null | undefined
  painelBlob: T | null | undefined
} {
  const isEditing = Boolean(options.isEditing)
  const emptyValue = isEditing ? undefined : null

  let bombaBlob: T | null | undefined = emptyValue
  let painelBlob: T | null | undefined = emptyValue
  const usedIds = new Set<string>()

  for (const photo of photos) {
    if (photo.role === 'bomba' && (bombaBlob === undefined || bombaBlob === null)) {
      bombaBlob = photo.blob
      usedIds.add(photo.id)
    } else if (photo.role === 'painel' && (painelBlob === undefined || painelBlob === null)) {
      painelBlob = photo.blob
      usedIds.add(photo.id)
    }
  }

  for (const photo of photos) {
    if (usedIds.has(photo.id) || photo.role !== 'ambos') {
      continue
    }
    if (bombaBlob === undefined || bombaBlob === null) {
      bombaBlob = photo.blob
      usedIds.add(photo.id)
    } else if (painelBlob === undefined || painelBlob === null) {
      painelBlob = photo.blob
      usedIds.add(photo.id)
    }
  }

  const remaining = photos.filter((photo) => !usedIds.has(photo.id))

  if (
    isEditing &&
    options.hasExistingBomba &&
    !options.hasExistingPainel &&
    remaining.length === 1 &&
    (painelBlob === undefined || painelBlob === null)
  ) {
    painelBlob = remaining[0]!.blob
    return { bombaBlob, painelBlob }
  }

  for (const photo of remaining) {
    if (bombaBlob === undefined || bombaBlob === null) {
      bombaBlob = photo.blob
    } else if (painelBlob === undefined || painelBlob === null) {
      painelBlob = photo.blob
    }
  }

  return { bombaBlob, painelBlob }
}

export function getPhotoRoleLabel(role: FuelPhotoRole): string {
  switch (role) {
    case 'bomba':
      return 'Bomba'
    case 'painel':
      return 'Painel'
    case 'ambos':
      return 'Bomba + Painel'
    case 'outro':
      return 'Outra'
    default:
      return 'Auto'
  }
}

