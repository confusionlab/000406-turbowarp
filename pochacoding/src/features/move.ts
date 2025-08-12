type Target = any;

import type { Feature } from './types';

type MoveMode = 'Left and Right' | 'All Direction';

export class MoveFeature implements Feature {
  public readonly id = 'move';
  public readonly displayName = 'Move';

  private runtime: any;

  constructor(runtime: any) {
    this.runtime = runtime;
  }

  getBlocks() {
    return [
      {
        opcode: 'moveWithKeys',
        blockType: Scratch.BlockType.COMMAND,
        text: 'move [MODE] at speed [SPEED] blocked by color [COLOR] this frame',
        arguments: {
          MODE: {
            type: Scratch.ArgumentType.STRING,
            menu: 'moveModes',
            defaultValue: 'All Direction'
          },
          SPEED: { type: Scratch.ArgumentType.NUMBER, defaultValue: 5 },
          COLOR: { type: Scratch.ArgumentType.COLOR, defaultValue: '#000000' }
        }
      }
    ];
  }

  getMenus() {
    return {
      moveModes: {
        acceptReporters: true,
        items: () => [
          ['Left and Right', 'Left and Right'],
          ['All Direction', 'All Direction']
        ] as [string, string][]
      }
    };
  }

  getHandlers() {
    return {
      moveWithKeys: (
        args: { MODE: MoveMode; SPEED: unknown; COLOR: unknown },
        util: { target: Target }
      ) => this.moveWithKeys(args, util)
    };
  }

  onProjectStopAll() {
    // stateless per-frame action
  }

  private parseSpeed(raw: unknown): number {
    const n = Number(raw);
    if (!Number.isFinite(n)) return 0;
    const clamped = Math.max(-1000, Math.min(1000, n));
    return clamped;
  }

  private getKeyDown(key: string | number): boolean {
    try {
      const kb = this.runtime?.ioDevices?.keyboard;
      if (!kb) return false;
      // Try string first (e.g., 'ArrowLeft')
      if (typeof key === 'string') return !!kb.getKeyIsDown(key);
      // Fallback numeric keyCode
      return !!kb.getKeyIsDown(key);
    } catch (_e) {
      return false;
    }
  }

  private hexToRGBA(color: unknown): { r: number; g: number; b: number; a: number } | null {
    try {
      if (typeof color === 'string') {
        let s = color.trim();
        if (!s) return null;
        if (s.startsWith('#')) s = s.slice(1);
        if (s.length === 3) {
          const r = parseInt(s[0] + s[0], 16);
          const g = parseInt(s[1] + s[1], 16);
          const b = parseInt(s[2] + s[2], 16);
          return { r, g, b, a: 255 };
        }
        if (s.length >= 6) {
          const r = parseInt(s.slice(0, 2), 16);
          const g = parseInt(s.slice(2, 4), 16);
          const b = parseInt(s.slice(4, 6), 16);
          return { r, g, b, a: 255 };
        }
        return null;
      }
      if (typeof color === 'number') {
        const n = Math.max(0, Math.min(0xffffff, Math.floor(color)));
        const r = (n >> 16) & 0xff;
        const g = (n >> 8) & 0xff;
        const b = n & 0xff;
        return { r, g, b, a: 255 };
      }
    } catch (_e) {
      return null;
    }
    return null;
  }

  private toColorVariants(rgba: { r: number; g: number; b: number; a: number }) {
    const f = [rgba.r / 255, rgba.g / 255, rgba.b / 255, rgba.a / 255] as [number, number, number, number];
    const b = [rgba.r, rgba.g, rgba.b, rgba.a] as [number, number, number, number];
    return { float4: f, byte4: b };
  }

  private isTouchingColor(target: Target, colorArg: unknown): boolean {
    const r = this.runtime?.renderer;
    const id = target?.drawableID;
    if (!r || id == null) return false;
    const rgba = this.hexToRGBA(colorArg);
    if (!rgba) return false;
    const { float4, byte4 } = this.toColorVariants(rgba);

    // Try a variety of likely renderer APIs; return true on first success.
    try {
      if (typeof r.isTouchingColor === 'function') {
        const res = r.isTouchingColor(id, float4);
        if (typeof res === 'boolean') return res;
      }
    } catch (_e) { /* ignore */ }
    try {
      if (typeof r.isTouchingColor === 'function') {
        const res2 = r.isTouchingColor(id, byte4);
        if (typeof res2 === 'boolean') return res2;
      }
    } catch (_e2) { /* ignore */ }
    try {
      if (typeof r._isTouchingColor === 'function') {
        const res3 = r._isTouchingColor(id, float4);
        if (typeof res3 === 'boolean') return res3;
      }
    } catch (_e3) { /* ignore */ }
    return false;
  }

  private moveWithKeys(
    args: { MODE: MoveMode; SPEED: unknown; COLOR: unknown },
    util: { target: Target }
  ) {
    const me = util.target;
    if (!(me && me.isSprite && !me.isStage)) return;

    const speed = this.parseSpeed(args.SPEED);
    if (speed === 0) return;

    // Determine desired delta from keys
    let dx = 0;
    let dy = 0;
    const mode = (args.MODE === 'Left and Right' ? 'Left and Right' : 'All Direction') as MoveMode;

    const left = this.getKeyDown('ArrowLeft') || this.getKeyDown(37);
    const right = this.getKeyDown('ArrowRight') || this.getKeyDown(39);
    const up = this.getKeyDown('ArrowUp') || this.getKeyDown(38);
    const down = this.getKeyDown('ArrowDown') || this.getKeyDown(40);

    if (left && !right) dx = -speed;
    else if (right && !left) dx = speed;

    if (mode === 'All Direction') {
      if (up && !down) dy = speed; // Scratch Y increases upwards
      else if (down && !up) dy = -speed;

      // Normalize diagonal to maintain consistent speed
      if (dx !== 0 && dy !== 0) {
        const inv = 1 / Math.sqrt(2);
        dx = dx * inv;
        dy = dy * inv;
      }
    }

    if (dx === 0 && dy === 0) return;

    const x0 = Number(me.x) || 0;
    const y0 = Number(me.y) || 0;

    // Try X movement, block if colliding with color
    if (dx !== 0) {
      me.setXY(x0 + dx, y0);
      if (args.COLOR != null && this.isTouchingColor(me, args.COLOR)) {
        me.setXY(x0, y0);
      }
    }

    // Try Y movement, block if colliding with color
    if (dy !== 0) {
      const cx = Number(me.x) || x0;
      const cy = Number(me.y) || y0;
      me.setXY(cx, cy + dy);
      if (args.COLOR != null && this.isTouchingColor(me, args.COLOR)) {
        me.setXY(cx, cy);
      }
    }
  }
}


