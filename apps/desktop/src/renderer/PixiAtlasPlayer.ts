import {
  AnimatedSprite,
  Rectangle,
  Texture,
  type FrameObject,
} from 'pixi.js'
import {
  CELL_HEIGHT,
  CELL_WIDTH,
  CODEX_ANIMATION_ROWS,
  type CodexAnimation,
} from '../pet/animations'

export class PixiAtlasPlayer {
  readonly sprite: AnimatedSprite
  private readonly frames = new Map<CodexAnimation, FrameObject[]>()

  constructor(private readonly atlasTexture: Texture) {
    this.sprite = new AnimatedSprite(this.getFrames('idle'))
    this.sprite.loop = true
    this.sprite.gotoAndStop(0)
    this.sprite.stop()
    this.sprite.anchor.set(0.5)
  }

  play(animation: CodexAnimation, options?: { loop?: boolean; onComplete?: () => void }): void {
    const textures = this.getFrames(animation)

    this.sprite.textures = textures
    this.sprite.loop = options?.loop ?? true
    this.sprite.onComplete = options?.onComplete
    this.sprite.gotoAndPlay(0)
  }

  setTint(color: number): void {
    this.sprite.tint = color
  }

  setDimmed(dimmed: boolean): void {
    this.sprite.alpha = dimmed ? 0.72 : 1
  }

  destroy(): void {
    this.sprite.destroy()
  }

  private getFrames(animation: CodexAnimation): FrameObject[] {
    const cached = this.frames.get(animation)
    if (cached) {
      return cached
    }

    const definition = CODEX_ANIMATION_ROWS[animation]
    const textures = definition.columns.map((column, index) => ({
      texture: new Texture({
        source: this.atlasTexture.source,
        frame: new Rectangle(
          column * CELL_WIDTH,
          definition.row * CELL_HEIGHT,
          CELL_WIDTH,
          CELL_HEIGHT,
        ),
      }),
      time: definition.durations[index],
    }))

    this.frames.set(animation, textures)

    return textures
  }
}
