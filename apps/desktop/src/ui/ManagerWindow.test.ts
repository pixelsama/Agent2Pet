import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const managerWindowSource = readFileSync(
  join(process.cwd(), 'src/ui/ManagerWindow.svelte'),
  'utf8',
)

describe('ManagerWindow layout', () => {
  it('keeps the pets title in the draggable top bar and the add button in the content area', () => {
    const topbarStart = managerWindowSource.indexOf('class="manager-topbar"')
    const bodyStart = managerWindowSource.indexOf('class="manager-body"')
    const addButton = managerWindowSource.indexOf('添加桌宠', bodyStart)
    const topbarSource = managerWindowSource.slice(topbarStart, bodyStart)

    expect(topbarStart).toBeGreaterThanOrEqual(0)
    expect(bodyStart).toBeGreaterThan(topbarStart)
    expect(topbarSource).toContain('桌宠')
    expect(addButton).toBeGreaterThan(bodyStart)
    expect(topbarSource).toContain('data-tauri-drag-region')
  })
})
