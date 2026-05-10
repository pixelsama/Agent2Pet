import {
  Application,
  Assets,
  Container,
  Graphics,
  Texture,
} from 'pixi.js'
import type { AgentMood } from '../protocol/events'
import { readPetManifest, validateAtlasImageDimensions, type PetManifest } from '../pet/skin-loader'
import type { CodexAnimation } from '../pet/animations'
import { PixiAtlasPlayer } from './PixiAtlasPlayer'

const MOOD_TINTS: Record<string, number> = {
  calm: 0xffffff,
  focused: 0xe7f1ff,
  happy: 0xfff6c4,
  urgent: 0xffd7d7,
  concerned: 0xffe8d5,
}

const BASE_CANVAS_SIZE = 320
const BASE_SCENE_OFFSET_Y = 10

type CodexPetRendererOptions = {
  showDebugVisuals?: boolean
}

type RendererDebugSnapshot = {
  canvasSize: { width: number; height: number }
  scenePosition: { x: number; y: number }
  sceneScale: number
  spriteBounds: { x: number; y: number; width: number; height: number } | null
  spriteLocalBounds: { x: number; y: number; width: number; height: number } | null
}

export class CodexPetRenderer {
  private readonly app = new Application()
  private readonly scene = new Container()
  private readonly platform = new Graphics()
  private player: PixiAtlasPlayer | null = null
  private progressBar: Graphics | null = null
  private manifest: PetManifest | null = null
  private visualScale = 1

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly options: CodexPetRendererOptions = {},
    private width = BASE_CANVAS_SIZE,
    private height = BASE_CANVAS_SIZE,
  ) {}

  async init(): Promise<void> {
    await this.app.init({
      canvas: this.canvas,
      width: this.width,
      height: this.height,
      backgroundAlpha: 0,
      antialias: true,
      autoDensity: true,
      preference: 'webgl',
    })

    this.updateSceneTransform()
    this.app.stage.addChild(this.scene)

    if (this.options.showDebugVisuals) {
      this.platform
        .roundRect(-90, 72, 180, 26, 14)
        .fill({ color: 0x142132, alpha: 0.22 })
      this.platform
        .ellipse(0, 94, 82, 11)
        .fill({ color: 0x0b1220, alpha: 0.16 })
      this.scene.addChild(this.platform)
    }
  }

  resize(size: number, visualScale: number): void {
    this.width = size
    this.height = size
    this.visualScale = visualScale
    this.app.renderer.resize(size, size)
    this.updateSceneTransform()
  }

  async loadSkin(manifestUrl: string): Promise<PetManifest> {
    const manifest = await readPetManifest(manifestUrl)
    const resolvedManifestUrl = new URL(manifestUrl, window.location.href)
    const atlasUrl = new URL(manifest.spritesheetPath, resolvedManifestUrl).toString()

    await validateAtlasImageDimensions(atlasUrl)

    const atlasTexture = await Assets.load(atlasUrl)
    const texture = atlasTexture instanceof Texture ? atlasTexture : Texture.from(atlasUrl)

    this.player?.destroy()
    this.player = new PixiAtlasPlayer(texture)
    this.player.sprite.position.set(0, 0)
    this.player.sprite.scale.set(1.25)

    this.scene.addChild(this.player.sprite)
    this.ensureProgressBar()
    this.manifest = manifest

    return manifest
  }

  play(animation: CodexAnimation, transientAnimation?: CodexAnimation): void {
    if (!this.player) {
      return
    }

    if (transientAnimation) {
      this.player.play(transientAnimation, {
        loop: false,
        onComplete: () => this.player?.play(animation, { loop: true }),
      })
      return
    }

    this.player.play(animation, { loop: true })
  }

  speak(_message: string): void {}

  setMood(mood: AgentMood | string | undefined): void {
    if (!this.player) {
      return
    }

    this.player.setTint(MOOD_TINTS[mood ?? ''] ?? 0xffffff)
  }

  setProgress(progress: number | null | undefined): void {
    if (!this.progressBar) {
      return
    }

    this.progressBar.clear()
    if (!this.options.showDebugVisuals || progress == null) {
      return
    }

    const clamped = Math.max(0, Math.min(1, progress))
    this.progressBar.roundRect(-78, 110, 156, 10, 999).fill({ color: 0xe6edf5, alpha: 0.22 })
    this.progressBar.roundRect(-78, 110, 156 * clamped, 10, 999).fill({ color: 0x8fd3ff, alpha: 0.9 })
  }

  setDimmed(dimmed: boolean): void {
    this.player?.setDimmed(dimmed)
  }

  dispose(): void {
    this.player?.destroy()
    this.app.destroy()
  }

  getManifest(): PetManifest | null {
    return this.manifest
  }

  getDebugSnapshot(): RendererDebugSnapshot {
    const spriteBounds = this.player?.sprite.getBounds() ?? null
    const spriteLocalBounds = this.player?.sprite.getLocalBounds() ?? null

    return {
      canvasSize: {
        width: this.width,
        height: this.height,
      },
      scenePosition: {
        x: this.scene.position.x,
        y: this.scene.position.y,
      },
      sceneScale: this.scene.scale.x,
      spriteBounds: spriteBounds && {
        x: spriteBounds.x,
        y: spriteBounds.y,
        width: spriteBounds.width,
        height: spriteBounds.height,
      },
      spriteLocalBounds: spriteLocalBounds && {
        x: spriteLocalBounds.x,
        y: spriteLocalBounds.y,
        width: spriteLocalBounds.width,
        height: spriteLocalBounds.height,
      },
    }
  }

  private ensureProgressBar(): void {
    if (this.progressBar) {
      return
    }

    this.progressBar = new Graphics()
    this.scene.addChild(this.progressBar)
  }

  private updateSceneTransform(): void {
    this.scene.scale.set(this.visualScale)
    this.scene.position.set(
      this.width / 2,
      this.height / 2 + BASE_SCENE_OFFSET_Y * this.visualScale,
    )
  }
}

export type { RendererDebugSnapshot }
