import exifr from 'exifr'

export interface ProcessedFuelPhoto {
  blob: Blob
  base64: string
  mimeType: 'image/jpeg'
  previewUrl: string
  originalSize: number
  compressedSize: number
  capturedAt: Date
  exifDateFound: boolean
  gps: {
    latitude: number
    longitude: number
  } | null
}

const MAX_DIMENSION_PX = 1280
const JPEG_QUALITY = 0.78

function parseExifDate(raw: unknown): Date | null {
  if (raw instanceof Date && !Number.isNaN(raw.getTime())) {
    return raw
  }
  if (typeof raw === 'string' && raw.trim()) {
    // Formato EXIF comum: "YYYY:MM:DD HH:MM:SS"
    const normalized = raw.trim().replace(/^(\d{4}):(\d{2}):(\d{2})/, '$1-$2-$3')
    const parsed = new Date(normalized)
    if (!Number.isNaN(parsed.getTime())) {
      return parsed
    }
  }
  return null
}

async function extractExifMetadata(file: File): Promise<{
  capturedAt: Date
  exifDateFound: boolean
  gps: { latitude: number; longitude: number } | null
}> {
  let capturedAt = new Date()
  let exifDateFound = false
  let gps: { latitude: number; longitude: number } | null = null

  try {
    const parsed = (await exifr.parse(file, {
      pick: ['DateTimeOriginal', 'CreateDate', 'GPSLatitude', 'GPSLongitude'],
    })) as { DateTimeOriginal?: unknown; CreateDate?: unknown } | undefined

    const dateCandidate = parseExifDate(parsed?.DateTimeOriginal) ?? parseExifDate(parsed?.CreateDate)
    if (dateCandidate) {
      capturedAt = dateCandidate
      exifDateFound = true
    }
  } catch {
    // Fallback para data atual quando arquivo nao tem segmento EXIF legivel
  }

  try {
    const coords = (await exifr.gps(file)) as { latitude?: number; longitude?: number } | undefined
    if (
      coords &&
      typeof coords.latitude === 'number' &&
      Number.isFinite(coords.latitude) &&
      typeof coords.longitude === 'number' &&
      Number.isFinite(coords.longitude)
    ) {
      gps = {
        latitude: coords.latitude,
        longitude: coords.longitude,
      }
    }
  } catch {
    // GPS ausente ou bloqueado no aparelho
  }

  return { capturedAt, exifDateFound, gps }
}

async function loadImageElement(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file)
    const img = new Image()
    img.onload = () => {
      URL.revokeObjectURL(url)
      resolve(img)
    }
    img.onerror = () => {
      URL.revokeObjectURL(url)
      reject(new Error('Não foi possível decodificar a imagem selecionada.'))
    }
    img.src = url
  })
}

async function compressImageToJpeg(file: File): Promise<Blob> {
  let width = 0
  let height = 0
  let bitmap: ImageBitmap | null = null
  let fallbackImg: HTMLImageElement | null = null

  if (typeof createImageBitmap === 'function') {
    try {
      bitmap = await createImageBitmap(file)
      width = bitmap.width
      height = bitmap.height
    } catch {
      bitmap = null
    }
  }

  if (!bitmap) {
    fallbackImg = await loadImageElement(file)
    width = fallbackImg.naturalWidth || fallbackImg.width
    height = fallbackImg.naturalHeight || fallbackImg.height
  }

  const maxSide = Math.max(width, height, 1)
  const scale = maxSide > MAX_DIMENSION_PX ? MAX_DIMENSION_PX / maxSide : 1
  const targetWidth = Math.max(1, Math.round(width * scale))
  const targetHeight = Math.max(1, Math.round(height * scale))

  const canvas = document.createElement('canvas')
  canvas.width = targetWidth
  canvas.height = targetHeight

  const ctx = canvas.getContext('2d')
  if (!ctx) {
    bitmap?.close()
    throw new Error('Contexto 2D indisponível para compressão da foto.')
  }

  if (bitmap) {
    ctx.drawImage(bitmap, 0, 0, targetWidth, targetHeight)
    bitmap.close()
  } else if (fallbackImg) {
    ctx.drawImage(fallbackImg, 0, 0, targetWidth, targetHeight)
  }

  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          reject(new Error('Falha ao comprimir a imagem para JPEG.'))
          return
        }
        resolve(blob)
      },
      'image/jpeg',
      JPEG_QUALITY,
    )
  })
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : ''
      const commaIdx = result.indexOf(',')
      resolve(commaIdx !== -1 ? result.slice(commaIdx + 1) : result)
    }
    reader.onerror = () => reject(new Error('Erro ao converter imagem comprimida para base64.'))
    reader.readAsDataURL(blob)
  })
}

export function useImageExif() {
  async function processImageFile(file: File): Promise<ProcessedFuelPhoto> {
    if (!import.meta.client) {
      throw new Error('Processamento de imagem disponível apenas no navegador.')
    }

    // 1. Extrai EXIF (data/hora e GPS) ANTES de qualquer compressao
    const metadata = await extractExifMetadata(file)

    // 2. Redimensiona/comprime via Canvas (max. 1280px, JPEG 0.78)
    const compressedBlob = await compressImageToJpeg(file)
    const base64 = await blobToBase64(compressedBlob)
    const previewUrl = URL.createObjectURL(compressedBlob)

    return {
      blob: compressedBlob,
      base64,
      mimeType: 'image/jpeg',
      previewUrl,
      originalSize: file.size,
      compressedSize: compressedBlob.size,
      capturedAt: metadata.capturedAt,
      exifDateFound: metadata.exifDateFound,
      gps: metadata.gps,
    }
  }

  function revokePhotoPreview(url: string | null) {
    if (import.meta.client && url && url.startsWith('blob:')) {
      URL.revokeObjectURL(url)
    }
  }

  return {
    processImageFile,
    revokePhotoPreview,
  }
}

