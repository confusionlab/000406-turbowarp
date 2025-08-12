type Target = any;

interface GrabState {
  grabbed: Target | null;
  dx: number;
  dy: number;
}

import type { Feature } from './types';

export class GrabFeature implements Feature {
  public readonly id = 'grab';
  public readonly displayName = 'Grab';

  private state = new WeakMap<Target, GrabState>();
  private runtime: any;

  constructor(runtime: any) {
    this.runtime = runtime;
  }

  getBlocks() {
    return [
      {
        opcode: 'grabByName',
        blockType: Scratch.BlockType.COMMAND,
        text: 'grab [NAME]',
        arguments: {
          NAME: { type: Scratch.ArgumentType.STRING, menu: 'sprites' }
        }
      },
      { opcode: 'release', blockType: Scratch.BlockType.COMMAND, text: 'release' },
      { opcode: 'isGrabbing', blockType: Scratch.BlockType.BOOLEAN, text: 'is grabbing?' },
      { opcode: 'grabbedName', blockType: Scratch.BlockType.REPORTER, text: 'grabbed sprite name' }
    ];
  }

  getMenus() {
    return {
      sprites: {
        acceptReporters: true,
        items: () =>
          this.runtime.targets
            .filter((t: Target) => t.isSprite && !t.isStage)
            .map((t: Target) => {
              const name = String(t.getName?.() ?? '');
              return [name, name] as [string, string];
            })
      }
    };
  }

  getHandlers() {
    return {
      grabByName: (args: { NAME: string }, util: { target: Target }) => this.grabByName(args, util),
      release: (_args: unknown, util: { target: Target }) => this.release(_args, util),
      isGrabbing: (_args: unknown, util: { target: Target }) => this.isGrabbing(_args, util),
      grabbedName: (_args: unknown, util: { target: Target }) => this.grabbedName(_args, util)
    };
  }

  onProjectStopAll() {
    this.state = new WeakMap();
  }

  private getState(target: Target): GrabState {
    if (!this.state.has(target)) this.state.set(target, { grabbed: null, dx: 0, dy: 0 });
    // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
    return this.state.get(target)!;
  }

  private areTouching(a: Target, b: Target): boolean {
    try {
      const r = this.runtime?.renderer;
      const aId = a?.drawableID;
      const bId = b?.drawableID;
      if (r && aId != null && bId != null && typeof r.isTouchingDrawables === 'function') {
        return !!r.isTouchingDrawables(aId, [bId]);
      }
    } catch (_err) {
      // ignore and fall through to fallbacks
    }

    // Bounds overlap fallback
    try {
      const r = this.runtime?.renderer;
      const aId = a?.drawableID;
      const bId = b?.drawableID;
      const getBounds = (id: number) =>
        typeof r?.getBoundsForDrawable === 'function'
          ? r.getBoundsForDrawable(id)
          : typeof r?.getBounds === 'function'
            ? r.getBounds(id)
            : null;
      if (r && aId != null && bId != null) {
        const ba = getBounds(aId);
        const bb = getBounds(bId);
        if (ba && bb) {
          const overlapsX = Math.max(ba.left, bb.left) <= Math.min(ba.right, bb.right);
          const overlapsY = Math.max(ba.bottom, bb.bottom) <= Math.min(ba.top, bb.top);
          return overlapsX && overlapsY;
        }
      }
    } catch (_err) {
      // ignore and fall through to final fallback
    }

    const ax = Number(a?.x ?? 0);
    const ay = Number(a?.y ?? 0);
    const bx = Number(b?.x ?? 0);
    const by = Number(b?.y ?? 0);
    const distance = Math.hypot(ax - bx, ay - by);
    return distance < 10;
  }

  private findByName(name: unknown): Target | null {
    const n = String(name).trim();
    if (!n) return null;
    let res = this.runtime.targets.find(
      (t: Target) => t.isSprite && !t.isStage && t.getName() === n
    );
    if (res) return res;
    const nl = n.toLowerCase();
    return (
      this.runtime.targets.find(
        (t: Target) => t.isSprite && !t.isStage && t.getName().toLowerCase() === nl
      ) ?? null
    );
  }

  private grabByName(args: { NAME: string }, util: { target: Target }) {
    const me = util.target;
    const other = this.findByName(args.NAME);
    if (!other || other === me) { console.warn('[grab] no target', args.NAME); return; }
    if (!this.areTouching(me, other)) {
      console.warn('[grab] cannot grab because not touching', { me: me.getName?.(), other: other.getName?.() });
      return;
    }
    const s = this.getState(me);
    s.grabbed = other;
    s.dx = other.x - me.x;
    s.dy = other.y - me.y;
    console.log('[grab] grabbing', { me: me.getName(), other: other.getName(), dx: s.dx, dy: s.dy });
  }

  private release(_args: unknown, util: { target: Target }) {
    const s = this.getState(util.target);
    if (s.grabbed) console.log('[grab] release', s.grabbed.getName?.());
    s.grabbed = null;
  }

  private isGrabbing(_args: unknown, util: { target: Target }) {
    return !!this.getState(util.target).grabbed;
  }

  private grabbedName(_args: unknown, util: { target: Target }) {
    const g = this.getState(util.target).grabbed;
    return g ? g.getName() : '';
  }

  tick() {
    for (const me of this.runtime.targets as Target[]) {
      if (!(me.isSprite && !me.isStage)) continue;
      const s = this.state.get(me);
      if (!s || !s.grabbed) continue;
      if (!this.runtime.targets.includes(s.grabbed)) { s.grabbed = null; continue; }

      const other = s.grabbed;
      const tx = me.x + s.dx;
      const ty = me.y + s.dy;
      other.setXY(tx, ty);
    }
  }
}


