import { describe, expect, it } from 'vitest'
import {
  applyOcrRolesToPhotos,
  cyclePhotoRole,
  getPhotoRoleLabel,
  resolvePhotoBlobsForSave,
  sanitizeOcrImageRoles,
  type FuelPhotoRole,
} from '../app/utils/fuelPhotos'

describe('sanitizeOcrImageRoles', () => {
  it('normaliza roles válidos e aplica fallback "outro" para inválidos ou faltantes', () => {
    expect(sanitizeOcrImageRoles(['BOMBA', 'painel'], 2)).toEqual(['bomba', 'painel'])
    expect(sanitizeOcrImageRoles(['invalido', 'ambos', 'painel'], 2)).toEqual(['outro', 'ambos'])
    expect(sanitizeOcrImageRoles(['bomba'], 2)).toEqual(['bomba', 'outro'])
    expect(sanitizeOcrImageRoles(null, 2)).toEqual(['outro', 'outro'])
    expect(sanitizeOcrImageRoles(['bomba'], 0)).toEqual([])
  })
})

describe('applyOcrRolesToPhotos', () => {
  it('aplica roles retornados pelo OCR respeitando ordem invertida e preservando extras', () => {
    const photos = [
      { id: '1', role: 'auto' as FuelPhotoRole },
      { id: '2', role: 'auto' as FuelPhotoRole },
    ]
    const updated = applyOcrRolesToPhotos(photos, ['painel', 'bomba'])
    expect(updated.map((p) => p.role)).toEqual(['painel', 'bomba'])

    const partial = applyOcrRolesToPhotos(photos, ['bomba'])
    expect(partial.map((p) => p.role)).toEqual(['bomba', 'auto'])
  })
})

describe('cyclePhotoRole', () => {
  it('alterna auto -> bomba -> painel -> bomba em foto única', () => {
    const single = [{ id: 'a', role: 'auto' as FuelPhotoRole }]
    const step1 = cyclePhotoRole(single, 'a')
    expect(step1[0]!.role).toBe('bomba')

    const step2 = cyclePhotoRole(step1, 'a')
    expect(step2[0]!.role).toBe('painel')

    const step3 = cyclePhotoRole(step2, 'a')
    expect(step3[0]!.role).toBe('bomba')
  })

  it('inverte o papel da outra foto quando há 2 fotos para evitar colisão de slot', () => {
    const pair = [
      { id: 'a', role: 'bomba' as FuelPhotoRole },
      { id: 'b', role: 'painel' as FuelPhotoRole },
    ]
    const toggled = cyclePhotoRole(pair, 'a')
    expect(toggled.map((p) => p.role)).toEqual(['painel', 'bomba'])

    const toggledAgain = cyclePhotoRole(toggled, 'a')
    expect(toggledAgain.map((p) => p.role)).toEqual(['bomba', 'painel'])
  })
})

describe('resolvePhotoBlobsForSave', () => {
  it('mapeia 2 fotos classificadas em ordem normal e invertida', () => {
    const normal = resolvePhotoBlobsForSave([
      { id: '1', role: 'bomba', blob: 'blob-bomba' },
      { id: '2', role: 'painel', blob: 'blob-painel' },
    ])
    expect(normal).toEqual({ bombaBlob: 'blob-bomba', painelBlob: 'blob-painel' })

    const inverted = resolvePhotoBlobsForSave([
      { id: '1', role: 'painel', blob: 'blob-painel' },
      { id: '2', role: 'bomba', blob: 'blob-bomba' },
    ])
    expect(inverted).toEqual({ bombaBlob: 'blob-bomba', painelBlob: 'blob-painel' })
  })

  it('mapeia apenas 1 foto de bomba ou apenas 1 foto de painel', () => {
    expect(
      resolvePhotoBlobsForSave([{ id: '1', role: 'bomba', blob: 'blob-bomba' }]),
    ).toEqual({ bombaBlob: 'blob-bomba', painelBlob: null })

    expect(
      resolvePhotoBlobsForSave([{ id: '1', role: 'painel', blob: 'blob-painel' }]),
    ).toEqual({ bombaBlob: null, painelBlob: 'blob-painel' })
  })

  it('não duplica foto marcada como "ambos" nos dois slots', () => {
    expect(
      resolvePhotoBlobsForSave([{ id: '1', role: 'ambos', blob: 'blob-ambos' }]),
    ).toEqual({ bombaBlob: 'blob-ambos', painelBlob: null })
  })

  it('no modo offline (role "auto"), aloca na ordem bomba e depois painel', () => {
    expect(
      resolvePhotoBlobsForSave([
        { id: '1', role: 'auto', blob: 'blob-1' },
        { id: '2', role: 'auto', blob: 'blob-2' },
      ]),
    ).toEqual({ bombaBlob: 'blob-1', painelBlob: 'blob-2' })
  })

  it('no modo edição, mantém undefined para slots não substituídos', () => {
    expect(
      resolvePhotoBlobsForSave(
        [{ id: '1', role: 'painel', blob: 'novo-painel' }],
        { isEditing: true, hasExistingBomba: true, hasExistingPainel: false },
      ),
    ).toEqual({ bombaBlob: undefined, painelBlob: 'novo-painel' })
  })

  it('no modo edição com 1 foto "auto" quando falta só o painel, aloca em painelBlob', () => {
    expect(
      resolvePhotoBlobsForSave(
        [{ id: '1', role: 'auto', blob: 'foto-nova' }],
        { isEditing: true, hasExistingBomba: true, hasExistingPainel: false },
      ),
    ).toEqual({ bombaBlob: undefined, painelBlob: 'foto-nova' })
  })
})

describe('getPhotoRoleLabel', () => {
  it('retorna rótulos legíveis para todos os papéis', () => {
    expect(getPhotoRoleLabel('bomba')).toBe('Bomba')
    expect(getPhotoRoleLabel('painel')).toBe('Painel')
    expect(getPhotoRoleLabel('ambos')).toBe('Bomba + Painel')
    expect(getPhotoRoleLabel('outro')).toBe('Outra')
    expect(getPhotoRoleLabel('auto')).toBe('Auto')
  })
})

