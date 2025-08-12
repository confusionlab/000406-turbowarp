type Target = any;

interface JumpState {
  jumpActive?: boolean;
  jumpStartMs?: number;
  jumpDurationMs?: number;
  jumpHeight?: number;
  jumpBaseY?: number;
}

import type { Feature } from './types';

export class JumpFeature implements Feature {
  public readonly id = 'jump';
  public readonly displayName = 'Jump';
  private runtime: any;
  private state = new WeakMap<Target, JumpState>();

  constructor(runtime: any) {
    this.runtime = runtime;
  }

  getBlocks() {
    return [
      {
        opcode: 'jump',
        blockType: Scratch.BlockType.COMMAND,
        text: 'jump [HEIGHT] high for [DURATION] seconds',
        arguments: {
          HEIGHT: { type: Scratch.ArgumentType.NUMBER, defaultValue: 100 },
          DURATION: { type: Scratch.ArgumentType.NUMBER, defaultValue: 1 }
        }
      }
    ];
  }

  getHandlers() {
    return {
      jump: (args: { HEIGHT: unknown; DURATION: unknown }, util: { target: Target }) => this.jump(args, util)
    };
  }

  onProjectStopAll() {
    this.state = new WeakMap();
  }

  private getState(target: Target): JumpState {
    if (!this.state.has(target)) this.state.set(target, {});
    // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
    return this.state.get(target)!;
  }

  private jump(args: { HEIGHT: unknown; DURATION: unknown }, util: { target: Target }) {
    const height = Math.max(0, Number(args.HEIGHT) || 0);
    const durationSeconds = Math.max(0, Number(args.DURATION) || 0);
    const durationMs = Math.floor(durationSeconds * 1000);
    const me = util.target;

    if (durationMs <= 0 || height === 0) {
      return;
    }

    const s = this.getState(me);
    s.jumpActive = true;
    s.jumpStartMs = Date.now();
    s.jumpDurationMs = durationMs;
    s.jumpHeight = height;
    s.jumpBaseY = me.y;

    return new Promise<void>((resolve) => {
      setTimeout(() => resolve(), durationMs);
    });
  }

  tick() {
    for (const me of this.runtime.targets as Target[]) {
      if (!(me.isSprite && !me.isStage)) continue;
      const s = this.state.get(me);
      if (!s || !s.jumpActive || !s.jumpStartMs || !s.jumpDurationMs || s.jumpHeight == null || s.jumpBaseY == null) continue;

      const now = Date.now();
      const t = (now - s.jumpStartMs) / s.jumpDurationMs;
      if (t >= 1) {
        me.setXY(me.x, s.jumpBaseY);
        s.jumpActive = false;
      } else if (t >= 0) {
        const offset = Math.sin(Math.PI * t) * s.jumpHeight;
        me.setXY(me.x, s.jumpBaseY + offset);
      }
    }
  }
}


