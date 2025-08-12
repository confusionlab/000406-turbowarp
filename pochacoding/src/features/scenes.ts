type Target = any;

import type { Feature } from './types';

interface MembershipState {
  scenes: Set<number>;
}

/**
 * Scenes feature
 * - Global current scene string
 * - Scenes list the user can create
 * - Assign sprites to one or more scenes via command blocks
 * - When a sprite is not in the current scene, it is hidden and its scripts are stopped
 * - When a sprite's assigned scenes include the current scene, it is shown again
 */
export class ScenesFeature implements Feature {
  public readonly id = 'scenes';
  public readonly displayName = 'Scenes';

  private runtime: any;
  private currentScene: number = 1;
  private membership = new WeakMap<Target, MembershipState>();
  private hiddenByScenes = new WeakSet<Target>();

  constructor(runtime: any) {
    this.runtime = runtime;
  }

  getBlocks() {
    return [
      {
        opcode: 'currentScene',
        blockType: Scratch.BlockType.REPORTER,
        text: 'Current scene'
      },
      {
        opcode: 'addToScene',
        blockType: Scratch.BlockType.COMMAND,
        text: 'add to scene [SCENE]',
        arguments: {
          SCENE: { type: Scratch.ArgumentType.NUMBER, menu: 'scenes' }
        }
      },
      {
        opcode: 'changeSceneTo',
        blockType: Scratch.BlockType.COMMAND,
        text: 'change scene to [SCENE]',
        arguments: {
          SCENE: { type: Scratch.ArgumentType.NUMBER, menu: 'scenes' }
        }
      }
    ];
  }

  getMenus() {
    return {
      scenes: {
        acceptReporters: true,
        items: () => {
          // Collect known scene indices from membership and current scene
          const indices = new Set<number>();
          indices.add(this.currentScene);
          try {
            for (const t of this.runtime.targets as Target[]) {
              if (!(t && t.isSprite && !t.isStage)) continue;
              const state = this.membership.get(t);
              if (!state) continue;
              for (const s of state.scenes) indices.add(s);
            }
          } catch (_e) { /* ignore */ }
          // Ensure a sensible default range [1..20]
          for (let i = 1; i <= 20; i++) indices.add(i);
          const list = Array.from(indices).sort((a, b) => a - b);
          return list.map((n) => [String(n), String(n)] as [string, string]);
        }
      }
    };
  }

  getHandlers() {
    return {
      currentScene: () => this.currentScene,
      addToScene: (args: { SCENE: unknown }, util: { target: Target }) => this.addToScene(args, util),
      changeSceneTo: (args: { SCENE: unknown }) => this.changeSceneTo(args)
    };
  }

  onProjectStopAll() {
    // Keep scenes and current scene; clear visibility enforcement
    this.hiddenByScenes = new WeakSet();
  }

  private ensureMembership(target: Target): MembershipState {
    if (!this.membership.has(target)) {
      this.membership.set(target, { scenes: new Set<number>() });
    }
    // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
    return this.membership.get(target)!;
  }

  private normalizeSceneIndex(value: unknown): number {
    let n = Math.floor(Number(value));
    if (!Number.isFinite(n) || n <= 0) n = 1;
    return n;
  }

  private addToScene(args: { SCENE: unknown }, util: { target: Target }) {
    const scene = this.normalizeSceneIndex(args.SCENE);
    const state = this.ensureMembership(util.target);
    state.scenes.add(scene);
    this.applySceneRuleForTarget(util.target);
  }

  private changeSceneTo(args: { SCENE: unknown }) {
    const scene = this.normalizeSceneIndex(args.SCENE);
    this.currentScene = scene;
    this.applySceneRules();
  }

  private applySceneRules() {
    for (const t of this.runtime.targets as Target[]) {
      if (!(t && t.isSprite && !t.isStage)) continue;
      this.applySceneRuleForTarget(t);
    }
  }

  private applySceneRuleForTarget(target: Target) {
    const state = this.membership.get(target);
    const isRestricted = !!state && state.scenes.size > 0;
    const shouldBeVisible = !isRestricted || state!.scenes.has(this.currentScene);

    if (!shouldBeVisible) {
      if (!this.hiddenByScenes.has(target)) {
        try {
          target.setVisible(false);
        } catch (_e) {
          // ignore
        }
        try {
          // Stop all running scripts for this target while hidden
          this.runtime.stopForTarget?.(target);
        } catch (_e) {
          // ignore
        }
        this.hiddenByScenes.add(target);
      }
    } else {
      if (this.hiddenByScenes.has(target)) {
        try {
          target.setVisible(true);
        } catch (_e) {
          // ignore
        }
        try {
          // Restart scripts that would normally run (e.g., when green flag clicked)
          // after being previously stopped when leaving the scene.
          this.runtime.startHats && this.runtime.startHats('event_whenflagclicked', null, target);
        } catch (_e) {
          // ignore
        }
        this.hiddenByScenes.delete(target);
      }
    }
  }

  tick() {
    // Enforce visibility in case targets are added/removed at runtime
    this.applySceneRules();
  }
}


