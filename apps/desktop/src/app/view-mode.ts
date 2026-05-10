type AppViewMode = 'pet' | 'manager'

export function resolveAppViewMode(search: string): AppViewMode {
  const params = new URLSearchParams(search)

  return params.get('view') === 'manager' ? 'manager' : 'pet'
}

export type { AppViewMode }
