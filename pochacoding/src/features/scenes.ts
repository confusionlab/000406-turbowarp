type Target = any;

import type { Feature } from './types';

interface MembershipState {
  scenes: Set<string>;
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
  private currentScene: string = 'Default';
  private scenes: Set<string> = new Set(['Default']);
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
        opcode: 'createScene',
        blockType: Scratch.BlockType.COMMAND,
        text: 'create scene [NAME]',
        arguments: {
          NAME: { type: Scratch.ArgumentType.STRING, defaultValue: 'New Scene' }
        }
      },
      {
        opcode: 'addToScene',
        blockType: Scratch.BlockType.COMMAND,
        text: 'add to scene [SCENE]',
        arguments: {
          SCENE: { type: Scratch.ArgumentType.STRING, menu: 'scenes' }
        }
      },
      {
        opcode: 'changeSceneTo',
        blockType: Scratch.BlockType.COMMAND,
        text: 'change scene to [SCENE]',
        arguments: {
          SCENE: { type: Scratch.ArgumentType.STRING, menu: 'scenes' }
        }
      }
    ];
  }

  getMenus() {
    return {
      scenes: {
        acceptReporters: true,
        items: () => {
          const list = Array.from(this.scenes);
          if (list.length === 0) list.push('Default');
          return list.map((name) => [name, name] as [string, string]);
        }
      }
    };
  }

  getHandlers() {
    return {
      currentScene: () => this.currentScene,
      createScene: (args: { NAME: unknown }) => this.createScene(args),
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
      this.membership.set(target, { scenes: new Set<string>() });
    }
    // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
    return this.membership.get(target)!;
  }

  private normalizeSceneName(name: unknown): string {
    const n = String(name ?? '').trim();
    return n || 'Default';
  }

  private createScene(args: { NAME: unknown }) {
    const name = this.normalizeSceneName(args.NAME);
    this.scenes.add(name);
  }

  private addToScene(args: { SCENE: unknown }, util: { target: Target }) {
    const scene = this.normalizeSceneName(args.SCENE);
    this.scenes.add(scene);
    const state = this.ensureMembership(util.target);
    state.scenes.add(scene);
    this.applySceneRuleForTarget(util.target);
  }

  private changeSceneTo(args: { SCENE: unknown }) {
    const scene = this.normalizeSceneName(args.SCENE);
    this.scenes.add(scene);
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


