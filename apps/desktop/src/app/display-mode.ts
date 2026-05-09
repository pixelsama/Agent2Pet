type DisplayModeEnv = {
  DEV?: boolean
  VITE_DESKTOP_PET_DEBUG?: string | boolean
}

const TRUTHY_VALUES = new Set(['1', 'true', 'yes', 'on'])

export function isDebugOverlayEnabled(env: DisplayModeEnv, search: string): boolean {
  const envValue = normalizeFlag(env.VITE_DESKTOP_PET_DEBUG)
  if (envValue !== null) {
    return envValue
  }

  const params = new URLSearchParams(search)
  const queryValue = normalizeFlag(params.get('debug') ?? params.get('desktopPetDebug'))

  return queryValue ?? false
}

function normalizeFlag(value: string | boolean | null | undefined): boolean | null {
  if (typeof value === 'boolean') {
    return value
  }

  if (value == null || value.trim() === '') {
    return null
  }

  return TRUTHY_VALUES.has(value.trim().toLowerCase())
}
