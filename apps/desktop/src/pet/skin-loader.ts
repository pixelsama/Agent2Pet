import { z } from 'zod'
import { validateAtlasDimensions } from './animations'

const petManifestSchema = z.object({
  id: z.string().trim().min(1),
  displayName: z.string().trim().min(1),
  description: z.string().trim().min(1).optional(),
  spritesheetPath: z.string().trim().min(1),
})

export type PetManifest = z.infer<typeof petManifestSchema>

export function parsePetManifest(payload: unknown): PetManifest {
  return petManifestSchema.parse(payload)
}

export async function readPetManifest(manifestUrl: string): Promise<PetManifest> {
  const response = await fetch(manifestUrl)
  if (!response.ok) {
    throw new Error(`failed to load pet manifest from ${manifestUrl}`)
  }

  return parsePetManifest(await response.json())
}

export async function validateAtlasImageDimensions(imageUrl: string): Promise<void> {
  const image = await loadImage(imageUrl)
  if (!validateAtlasDimensions(image.naturalWidth, image.naturalHeight)) {
    throw new Error(
      `invalid spritesheet dimensions: expected 1536x1872, received ${image.naturalWidth}x${image.naturalHeight}`,
    )
  }
}

function loadImage(imageUrl: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image()
    image.onload = () => resolve(image)
    image.onerror = () => reject(new Error(`failed to load spritesheet image from ${imageUrl}`))
    image.src = imageUrl
  })
}
