import { GrabFeature } from './features/grab';
import { JumpFeature } from './features/jump';
import { ScenesFeature } from './features/scenes';
import { MoveFeature } from './features/move';
import type { Feature } from './features/types';

(function (Scratch) {
  'use strict';

  if (!Scratch.extensions.unsandboxed || !Scratch.vm) {
    throw new Error('Must run unsandboxed (load via local file/paste or localhost URL).');
  }

  const runtime = Scratch.vm.runtime;

  class PochacodingExtension {
    private features: Feature[] = [];
    private opcodeToHandler: Record<string, (...args: any[]) => any> = {};
    private timer: number | null = null;

    constructor() {
      // Initialize features with access to runtime
      this.features = [
        new ScenesFeature(runtime),
        new MoveFeature(runtime),
        new JumpFeature(runtime),
        new GrabFeature(runtime)
      ];

      // Map handlers
      for (const feature of this.features) {
        const handlers = feature.getHandlers();
        for (const [opcode, handler] of Object.entries(handlers)) {
          if (this.opcodeToHandler[opcode]) {
            console.warn(`[pochacoding] duplicate opcode ${opcode} from feature ${feature.id}`);
          }
          this.opcodeToHandler[opcode] = handler;
        }
      }

      // lifecycle
      // PROJECT_RUN_START fires before hats
      let clearedThisRun = false;
      runtime.on('PROJECT_RUN_START', () => {
        clearedThisRun = false;
        for (const f of this.features) f.onProjectRunStart?.();
      });
      runtime.on('PROJECT_STOP_ALL', () => {
        // Do not reset clearedThisRun here; stopping targets during scene changes
        // should not cause a re-clear on next when-flag for a single target.
        for (const f of this.features) f.onProjectStopAll?.();
      });

      // Intercept green-flag start to guarantee pre-hat clearing
      const originalStartHats: any = runtime.startHats?.bind(runtime);
      if (originalStartHats) {
        (runtime as any).startHats = (hat: string, ...args: any[]) => {
          if (hat === 'event_whenflagclicked' && !clearedThisRun) {
            for (const f of this.features) f.onBeforeGreenFlag?.();
            clearedThisRun = true;
          }
          return originalStartHats(hat, ...args);
        };
      }

      // tick loop ~60fps
      this.timer = setInterval(() => this.tick(), 16) as unknown as number;
    }

    private tick() {
      // Tick order: movement first, then attachment. Ensure jump runs before grab.
      for (const f of this.features) f.tick?.();
    }

      // Debug helpers
      public debugScenes() {
        const scenes = this.features.find((f) => (f as any).debugLogSceneAssignments);
        return (scenes as any)?.debugLogSceneAssignments?.();
      }

    getInfo() {
      const blocks = this.features.flatMap((f) => [
        // Section header label for each feature
        {
          blockType: Scratch.BlockType.LABEL,
          text: `${f.displayName}`
        },
        ...f.getBlocks()
      ]);
      const mergedMenus: Record<string, any> = {};
      for (const f of this.features) {
        const menus = f.getMenus?.();
        if (!menus) continue;
        for (const [name, def] of Object.entries(menus)) {
          if (!mergedMenus[name]) mergedMenus[name] = def;
        }
      }
      return {
        id: 'Pochacoding',
        name: 'Pochacoding',
        blocks,
        menus: mergedMenus
      };
    }

    // Dynamic dispatch for all opcodes
    // Scratch runtime will call functions named by opcode on this instance
    // so we forward to the mapped handlers.
    [key: string]: any;
  }

  const ext = new PochacodingExtension();

  // Proxy to dispatch opcodes to handlers to satisfy Scratch's expectations
  const handlerProxy = new Proxy(ext as any, {
    get(target, prop) {
      if (prop in target) return (target as any)[prop];
      const handler = (ext as any).opcodeToHandler?.[String(prop)];
      if (handler) return handler;
      return undefined;
    }
  });

  Scratch.extensions.register(handlerProxy);

  // Expose a stable handle for console debugging
  ;(Scratch as any).PochacodingExt = ext;
  ;(globalThis as any).PochacodingExt = ext;
})(Scratch);