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
  private membership = new Map<string, MembershipState>();
  private hiddenByScenes = new WeakSet<Target>();
  private enforcementDisabledUntilMs: number | null = null;
  private lastStartedScene: number | null = null;

  constructor(runtime: any) {
    this.runtime = runtime;
  }

  getBlocks() {
    return [
      {
        opcode: 'whenSceneStarts',
        blockType: Scratch.BlockType.HAT,
        text: 'when scene [SCENE] starts',
        arguments: {
          SCENE: { type: Scratch.ArgumentType.STRING, menu: 'sceneOptions' }
        }
      },
      {
        opcode: 'currentScene',
        blockType: Scratch.BlockType.REPORTER,
        text: 'Current scene'
      },
      {
        opcode: 'nextScene',
        blockType: Scratch.BlockType.COMMAND,
        text: 'next scene'
      },
      {
        opcode: 'previousScene',
        blockType: Scratch.BlockType.COMMAND,
        text: 'previous scene'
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
      sceneOptions: {
        acceptReporters: false,
        items: () => {
          const indices = new Set<number>();
          indices.add(this.currentScene);
          try {
            for (const t of this.runtime.targets as Target[]) {
              if (!(t && t.isSprite && !t.isStage)) continue;
              const key = this.getTargetKey(t);
              const state = this.membership.get(key);
              if (!state) continue;
              for (const s of state.scenes) indices.add(s);
            }
          } catch (_e) { /* ignore */ }
          for (let i = 1; i <= 20; i++) indices.add(i);
          const list = Array.from(indices).sort((a, b) => a - b);
          return list.map((n) => [String(n), String(n)] as [string, string]);
        }
      },
      scenes: {
        acceptReporters: true,
        items: () => {
          // Collect known scene indices from membership and current scene
          const indices = new Set<number>();
          indices.add(this.currentScene);
          try {
            for (const t of this.runtime.targets as Target[]) {
              if (!(t && t.isSprite && !t.isStage)) continue;
              const key = this.getTargetKey(t);
              const state = this.membership.get(key);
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
      // Hat predicate: only run if this sprite should react to the most recently started scene
      whenSceneStarts: (args: { SCENE: unknown }, util: { target: Target }) => {
        const started = this.lastStartedScene;
        if (started == null) return false;
        const desired = this.normalizeSceneIndex(args.SCENE);
        if (desired !== started) return false;
        const key = this.getTargetKey(util.target);
        const state = this.membership.get(key);
        const isRestricted = !!state && state.scenes.size > 0;
        const shouldReact = !isRestricted || state!.scenes.has(started);
        return shouldReact;
      },
      currentScene: () => this.currentScene,
      nextScene: () => this.changeSceneTo({ SCENE: this.currentScene + 1 }),
      previousScene: () => this.changeSceneTo({ SCENE: Math.max(1, this.currentScene - 1) }),
      addToScene: (args: { SCENE: unknown }, util: { target: Target }) => this.addToScene(args, util),
      changeSceneTo: (args: { SCENE: unknown }) => this.changeSceneTo(args)
    };
  }

  onProjectStopAll() {
    // Keep scenes and current scene; clear visibility enforcement
    this.hiddenByScenes = new WeakSet();
  }

  public debugLogSceneAssignments() {
    const rows: Array<{ name: string; scenes: number[]; isInCurrent: boolean }> = [];
    try {
      for (const t of this.runtime.targets as Target[]) {
        if (!(t && t.isSprite && !t.isStage)) continue;
        const key = this.getTargetKey(t);
        const state = this.membership.get(key);
        const scenes = state ? Array.from(state.scenes).sort((a, b) => a - b) : [];
        const name = (t.getName && t.getName()) || (t.sprite && t.sprite.name) || '(unknown)';
        rows.push({ name, scenes, isInCurrent: scenes.includes(this.currentScene) });
      }
    } catch (_e) { /* ignore */ }
    // Pretty-print
    // eslint-disable-next-line no-console
    console.group('[Scenes] Assignments');
    for (const r of rows) {
      // eslint-disable-next-line no-console
      console.log(`${r.name}: [${r.scenes.join(', ')}]${r.isInCurrent ? ' (in current)' : ''}`);
    }
    // eslint-disable-next-line no-console
    console.groupEnd();
    return rows;
  }

  onProjectRunStart() {
    // Allow one short tick for all sprites' when-flag-clicked init to run
    this.enforcementDisabledUntilMs = Date.now() + 50;
  }

  onBeforeGreenFlag() {
    // Ensure deletion happens strictly before hats run
    try {
      const removed: Array<{ name: string; scenes: number[] }> = [];
      for (const t of this.runtime.targets as Target[]) {
        if (!(t && t.isSprite && !t.isStage)) continue;
        const key = this.getTargetKey(t);
        const state = this.membership.get(key);
        if (state && state.scenes.size > 0) {
          const name = (t.getName && t.getName()) || (t.sprite && t.sprite.name) || '(unknown)';
          removed.push({ name, scenes: Array.from(state.scenes).sort((a, b) => a - b) });
        }
      }
      if (removed.length > 0) {
        // eslint-disable-next-line no-console
        console.group('[Scenes] Clearing assignments on green flag');
        for (const r of removed) {
          // eslint-disable-next-line no-console
          console.log(`Removed assignments: ${r.name}: [${r.scenes.join(', ')}]`);
        }
        // eslint-disable-next-line no-console
        console.groupEnd();
      } else {
        // eslint-disable-next-line no-console
        console.log('[Scenes] No assignments to clear on green flag');
      }
    } catch (_e) { /* ignore */ }
    this.membership = new Map();
    this.hiddenByScenes = new WeakSet();
  }

  private getTargetKey(target: Target): string {
    // Prefer stable IDs; fall back to name
    const spriteId = target && target.sprite && target.sprite.id;
    if (spriteId) return String(spriteId);
    const targetId = target && target.id;
    if (targetId) return String(targetId);
    const name = (target && target.getName && target.getName()) || (target && target.sprite && target.sprite.name);
    return `name:${String(name || '(unknown)')}`;
  }

  private ensureMembership(target: Target): MembershipState {
    const key = this.getTargetKey(target);
    if (!this.membership.has(key)) {
      this.membership.set(key, { scenes: new Set<number>() });
    }
    // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
    return this.membership.get(key)!;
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
    try {
      const name = (util.target.getName && util.target.getName()) || (util.target.sprite && util.target.sprite.name) || '(unknown)';
      const scenesNow = Array.from(state.scenes).sort((a, b) => a - b);
      // eslint-disable-next-line no-console
      console.log(`[Scenes] Added assignment: ${name} -> scene ${scene}. Now: [${scenesNow.join(', ')}]`);
    } catch (_e) { /* ignore */ }
    this.applySceneRuleForTarget(util.target);
  }

  private changeSceneTo(args: { SCENE: unknown }) {
    const scene = this.normalizeSceneIndex(args.SCENE);
    this.currentScene = scene;
    this.applySceneRules();
    // Record started scene and trigger hats globally next tick
    this.lastStartedScene = scene;
    setTimeout(() => {
      try {
        this.runtime.startHats && this.runtime.startHats('Pochacoding_whenSceneStarts');
      } catch (_e) { /* ignore */ }
    }, 0);
  }

  private applySceneRules() {
    for (const t of this.runtime.targets as Target[]) {
      if (!(t && t.isSprite && !t.isStage)) continue;
      this.applySceneRuleForTarget(t);
    }
  }

  private applySceneRuleForTarget(target: Target) {
    const key = this.getTargetKey(target);
    const state = this.membership.get(key);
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
        this.hiddenByScenes.delete(target);
      }
    }
  }

  // removed per-target firing; handled via global hat trigger above

  tick() {
    // Skip enforcement briefly at run start so all sprites can initialize
    if (this.enforcementDisabledUntilMs && Date.now() < this.enforcementDisabledUntilMs) return;
    this.enforcementDisabledUntilMs = null;
    // Enforce visibility in case targets are added/removed at runtime
    this.applySceneRules();
  }
}


