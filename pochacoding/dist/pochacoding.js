(function () {
    'use strict';

    class GrabFeature {
        constructor(runtime) {
            this.id = 'grab';
            this.displayName = 'Grab';
            this.state = new WeakMap();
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
                    items: () => this.runtime.targets
                        .filter((t) => t.isSprite && !t.isStage)
                        .map((t) => {
                        const name = String(t.getName?.() ?? '');
                        return [name, name];
                    })
                }
            };
        }
        getHandlers() {
            return {
                grabByName: (args, util) => this.grabByName(args, util),
                release: (_args, util) => this.release(_args, util),
                isGrabbing: (_args, util) => this.isGrabbing(_args, util),
                grabbedName: (_args, util) => this.grabbedName(_args, util)
            };
        }
        onProjectStopAll() {
            this.state = new WeakMap();
        }
        getState(target) {
            if (!this.state.has(target))
                this.state.set(target, { grabbed: null, dx: 0, dy: 0 });
            // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
            return this.state.get(target);
        }
        areTouching(a, b) {
            try {
                const r = this.runtime?.renderer;
                const aId = a?.drawableID;
                const bId = b?.drawableID;
                if (r && aId != null && bId != null && typeof r.isTouchingDrawables === 'function') {
                    return !!r.isTouchingDrawables(aId, [bId]);
                }
            }
            catch (_err) {
                // ignore and fall through to fallbacks
            }
            // Bounds overlap fallback
            try {
                const r = this.runtime?.renderer;
                const aId = a?.drawableID;
                const bId = b?.drawableID;
                const getBounds = (id) => typeof r?.getBoundsForDrawable === 'function'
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
            }
            catch (_err) {
                // ignore and fall through to final fallback
            }
            const ax = Number(a?.x ?? 0);
            const ay = Number(a?.y ?? 0);
            const bx = Number(b?.x ?? 0);
            const by = Number(b?.y ?? 0);
            const distance = Math.hypot(ax - bx, ay - by);
            return distance < 10;
        }
        findByName(name) {
            const n = String(name).trim();
            if (!n)
                return null;
            let res = this.runtime.targets.find((t) => t.isSprite && !t.isStage && t.getName() === n);
            if (res)
                return res;
            const nl = n.toLowerCase();
            return (this.runtime.targets.find((t) => t.isSprite && !t.isStage && t.getName().toLowerCase() === nl) ?? null);
        }
        grabByName(args, util) {
            const me = util.target;
            const other = this.findByName(args.NAME);
            if (!other || other === me) {
                console.warn('[grab] no target', args.NAME);
                return;
            }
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
        release(_args, util) {
            const s = this.getState(util.target);
            if (s.grabbed)
                console.log('[grab] release', s.grabbed.getName?.());
            s.grabbed = null;
        }
        isGrabbing(_args, util) {
            return !!this.getState(util.target).grabbed;
        }
        grabbedName(_args, util) {
            const g = this.getState(util.target).grabbed;
            return g ? g.getName() : '';
        }
        tick() {
            for (const me of this.runtime.targets) {
                if (!(me.isSprite && !me.isStage))
                    continue;
                const s = this.state.get(me);
                if (!s || !s.grabbed)
                    continue;
                if (!this.runtime.targets.includes(s.grabbed)) {
                    s.grabbed = null;
                    continue;
                }
                const other = s.grabbed;
                const tx = me.x + s.dx;
                const ty = me.y + s.dy;
                other.setXY(tx, ty);
            }
        }
    }

    class JumpFeature {
        constructor(runtime) {
            this.id = 'jump';
            this.displayName = 'Jump';
            this.state = new WeakMap();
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
                jump: (args, util) => this.jump(args, util)
            };
        }
        onProjectStopAll() {
            this.state = new WeakMap();
        }
        getState(target) {
            if (!this.state.has(target))
                this.state.set(target, {});
            // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
            return this.state.get(target);
        }
        jump(args, util) {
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
            return new Promise((resolve) => {
                setTimeout(() => resolve(), durationMs);
            });
        }
        tick() {
            for (const me of this.runtime.targets) {
                if (!(me.isSprite && !me.isStage))
                    continue;
                const s = this.state.get(me);
                if (!s || !s.jumpActive || !s.jumpStartMs || !s.jumpDurationMs || s.jumpHeight == null || s.jumpBaseY == null)
                    continue;
                const now = Date.now();
                const t = (now - s.jumpStartMs) / s.jumpDurationMs;
                if (t >= 1) {
                    me.setXY(me.x, s.jumpBaseY);
                    s.jumpActive = false;
                }
                else if (t >= 0) {
                    const offset = Math.sin(Math.PI * t) * s.jumpHeight;
                    me.setXY(me.x, s.jumpBaseY + offset);
                }
            }
        }
    }

    /**
     * Scenes feature
     * - Global current scene string
     * - Scenes list the user can create
     * - Assign sprites to one or more scenes via command blocks
     * - When a sprite is not in the current scene, it is hidden and its scripts are stopped
     * - When a sprite's assigned scenes include the current scene, it is shown again
     */
    class ScenesFeature {
        constructor(runtime) {
            this.id = 'scenes';
            this.displayName = 'Scenes';
            this.currentScene = 1;
            this.membership = new WeakMap();
            this.hiddenByScenes = new WeakSet();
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
                        const indices = new Set();
                        indices.add(this.currentScene);
                        try {
                            for (const t of this.runtime.targets) {
                                if (!(t && t.isSprite && !t.isStage))
                                    continue;
                                const state = this.membership.get(t);
                                if (!state)
                                    continue;
                                for (const s of state.scenes)
                                    indices.add(s);
                            }
                        }
                        catch (_e) { /* ignore */ }
                        // Ensure a sensible default range [1..20]
                        for (let i = 1; i <= 20; i++)
                            indices.add(i);
                        const list = Array.from(indices).sort((a, b) => a - b);
                        return list.map((n) => [String(n), String(n)]);
                    }
                }
            };
        }
        getHandlers() {
            return {
                currentScene: () => this.currentScene,
                addToScene: (args, util) => this.addToScene(args, util),
                changeSceneTo: (args) => this.changeSceneTo(args)
            };
        }
        onProjectStopAll() {
            // Keep scenes and current scene; clear visibility enforcement
            this.hiddenByScenes = new WeakSet();
        }
        ensureMembership(target) {
            if (!this.membership.has(target)) {
                this.membership.set(target, { scenes: new Set() });
            }
            // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
            return this.membership.get(target);
        }
        normalizeSceneIndex(value) {
            let n = Math.floor(Number(value));
            if (!Number.isFinite(n) || n <= 0)
                n = 1;
            return n;
        }
        addToScene(args, util) {
            const scene = this.normalizeSceneIndex(args.SCENE);
            const state = this.ensureMembership(util.target);
            state.scenes.add(scene);
            this.applySceneRuleForTarget(util.target);
        }
        changeSceneTo(args) {
            const scene = this.normalizeSceneIndex(args.SCENE);
            this.currentScene = scene;
            this.applySceneRules();
        }
        applySceneRules() {
            for (const t of this.runtime.targets) {
                if (!(t && t.isSprite && !t.isStage))
                    continue;
                this.applySceneRuleForTarget(t);
            }
        }
        applySceneRuleForTarget(target) {
            const state = this.membership.get(target);
            const isRestricted = !!state && state.scenes.size > 0;
            const shouldBeVisible = !isRestricted || state.scenes.has(this.currentScene);
            if (!shouldBeVisible) {
                if (!this.hiddenByScenes.has(target)) {
                    try {
                        target.setVisible(false);
                    }
                    catch (_e) {
                        // ignore
                    }
                    try {
                        // Stop all running scripts for this target while hidden
                        this.runtime.stopForTarget?.(target);
                    }
                    catch (_e) {
                        // ignore
                    }
                    this.hiddenByScenes.add(target);
                }
            }
            else {
                if (this.hiddenByScenes.has(target)) {
                    try {
                        target.setVisible(true);
                    }
                    catch (_e) {
                        // ignore
                    }
                    try {
                        // Restart scripts that would normally run (e.g., when green flag clicked)
                        // after being previously stopped when leaving the scene.
                        this.runtime.startHats && this.runtime.startHats('event_whenflagclicked', null, target);
                    }
                    catch (_e) {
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

    (function (Scratch) {
        if (!Scratch.extensions.unsandboxed || !Scratch.vm) {
            throw new Error('Must run unsandboxed (load via local file/paste or localhost URL).');
        }
        const runtime = Scratch.vm.runtime;
        class PochacodingExtension {
            constructor() {
                this.features = [];
                this.opcodeToHandler = {};
                this.timer = null;
                // Initialize features with access to runtime
                this.features = [
                    new ScenesFeature(runtime),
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
                runtime.on('PROJECT_STOP_ALL', () => {
                    for (const f of this.features)
                        f.onProjectStopAll?.();
                });
                // tick loop ~60fps
                this.timer = setInterval(() => this.tick(), 16);
            }
            tick() {
                // Tick order: movement first, then attachment. Ensure jump runs before grab.
                for (const f of this.features)
                    f.tick?.();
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
                const mergedMenus = {};
                for (const f of this.features) {
                    const menus = f.getMenus?.();
                    if (!menus)
                        continue;
                    for (const [name, def] of Object.entries(menus)) {
                        if (!mergedMenus[name])
                            mergedMenus[name] = def;
                    }
                }
                return {
                    id: 'Pochacoding',
                    name: 'Pochacoding',
                    blocks,
                    menus: mergedMenus
                };
            }
        }
        const ext = new PochacodingExtension();
        // Proxy to dispatch opcodes to handlers to satisfy Scratch's expectations
        const handlerProxy = new Proxy(ext, {
            get(target, prop) {
                if (prop in target)
                    return target[prop];
                const handler = ext.opcodeToHandler?.[String(prop)];
                if (handler)
                    return handler;
                return undefined;
            }
        });
        Scratch.extensions.register(handlerProxy);
    })(Scratch);

})();
//# sourceMappingURL=pochacoding.js.map
