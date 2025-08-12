(function (Scratch) {
    'use strict';
  
    if (!Scratch.extensions.unsandboxed || !Scratch.vm) {
      throw new Error('Must run unsandboxed (load via local file/paste or localhost URL).');
    }
  
    const runtime = Scratch.vm.runtime;
  
    type Target = any; // TurboWarp target type (simplified)
    interface GrabState { grabbed: Target | null; dx: number; dy: number; }
  
    class GrabExt {
      private state = new WeakMap<Target, GrabState>();
      private timer: number;
  
      constructor() {
        this.timer = setInterval(() => this.tick(), 16) as unknown as number; // ~60fps
        runtime.on('PROJECT_STOP_ALL', () => { this.state = new WeakMap(); });
        console.log('[grab] TS init');
      }
  
      getInfo() {
        return {
          id: 'Pochacoding',
          name: 'Pochacoding',
          blocks: [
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
          ],
          menus: {
            sprites: {
              acceptReporters: true,
              items: () =>
                runtime.targets
                  .filter((t: Target) => t.isSprite && !t.isStage)
                  .map((t: Target) => {
                    const name = String(t.getName?.() ?? '');
                    return [name, name] as [string, string]; // <- use tuple, not object
                  })
            }
          }
        };
      }
      
      private findByName(name: unknown): Target | null {
        const n = String(name).trim();
        if (!n) return null;
        // exact match first
        let res = runtime.targets.find(
          (t: Target) => t.isSprite && !t.isStage && t.getName() === n
        );
        if (res) return res;
        // fallback: case-insensitive match
        const nl = n.toLowerCase();
        return (
          runtime.targets.find(
            (t: Target) => t.isSprite && !t.isStage && t.getName().toLowerCase() === nl
          ) ?? null
        );
      }
  
      private st(target: Target): GrabState {
        if (!this.state.has(target)) this.state.set(target, { grabbed: null, dx: 0, dy: 0 });
        // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
        return this.state.get(target)!;
      }
  
      private findByName(name: unknown): Target | null {
        const n = String(name);
        return runtime.targets.find((t: Target) => t.isSprite && !t.isStage && t.getName() === n) ?? null;
      }
  
      grabByName(args: { NAME: string }, util: { target: Target }) {
        const me = util.target;
        const other = this.findByName(args.NAME);
        if (!other || other === me) { console.warn('[grab] no target', args.NAME); return; }
        const s = this.st(me);
        s.grabbed = other;
        s.dx = other.x - me.x;
        s.dy = other.y - me.y;
        console.log('[grab] grabbing', { me: me.getName(), other: other.getName(), dx: s.dx, dy: s.dy });
      }
  
      release(_args: unknown, util: { target: Target }) {
        const s = this.st(util.target);
        if (s.grabbed) console.log('[grab] release', s.grabbed.getName?.());
        s.grabbed = null;
      }
  
      isGrabbing(_args: unknown, util: { target: Target }) {
        return !!this.st(util.target).grabbed;
        // boolean block returns JS truthy; TurboWarp will coerce properly
      }
  
      grabbedName(_args: unknown, util: { target: Target }) {
        const g = this.st(util.target).grabbed;
        return g ? g.getName() : '';
      }
  
      private tick() {
        for (const me of runtime.targets as Target[]) {
          if (!(me.isSprite && !me.isStage)) continue;
          const s = this.state.get(me);
          if (!s || !s.grabbed) continue;
          if (!runtime.targets.includes(s.grabbed)) { s.grabbed = null; continue; }
  
          const other = s.grabbed;
          const tx = me.x + s.dx;
          const ty = me.y + s.dy;
          // debugger; // uncomment to pause each frame
          other.setXY(tx, ty);
        }
      }
    }
  
    Scratch.extensions.register(new GrabExt());
  })(Scratch);