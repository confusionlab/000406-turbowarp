(function () {
    'use strict';

    (function (Scratch) {
        if (!Scratch.extensions.unsandboxed || !Scratch.vm) {
            throw new Error('Must run unsandboxed (load via local file/paste or localhost URL).');
        }
        const runtime = Scratch.vm.runtime;
        class GrabExt {
            constructor() {
                this.state = new WeakMap();
                this.timer = setInterval(() => this.tick(), 16); // ~60fps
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
                        {
                            opcode: 'jump',
                            blockType: Scratch.BlockType.COMMAND,
                            text: 'jump [HEIGHT] high for [DURATION] seconds',
                            arguments: {
                                HEIGHT: { type: Scratch.ArgumentType.NUMBER, defaultValue: 100 },
                                DURATION: { type: Scratch.ArgumentType.NUMBER, defaultValue: 1 }
                            }
                        },
                        { opcode: 'release', blockType: Scratch.BlockType.COMMAND, text: 'release' },
                        { opcode: 'isGrabbing', blockType: Scratch.BlockType.BOOLEAN, text: 'is grabbing?' },
                        { opcode: 'grabbedName', blockType: Scratch.BlockType.REPORTER, text: 'grabbed sprite name' }
                    ],
                    menus: {
                        sprites: {
                            acceptReporters: true,
                            items: () => runtime.targets
                                .filter((t) => t.isSprite && !t.isStage)
                                .map((t) => {
                                const name = String(t.getName?.() ?? '');
                                return [name, name]; // <- use tuple, not object
                            })
                        }
                    }
                };
            }
            findByName(name) {
                const n = String(name).trim();
                if (!n)
                    return null;
                // exact match first
                let res = runtime.targets.find((t) => t.isSprite && !t.isStage && t.getName() === n);
                if (res)
                    return res;
                // fallback: case-insensitive match
                const nl = n.toLowerCase();
                return (runtime.targets.find((t) => t.isSprite && !t.isStage && t.getName().toLowerCase() === nl) ?? null);
            }
            st(target) {
                if (!this.state.has(target))
                    this.state.set(target, { grabbed: null, dx: 0, dy: 0 });
                // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
                return this.state.get(target);
            }
            // Check whether two rendered targets are touching. Prefer the renderer's
            // pixel-accurate collision check; otherwise fall back to simple bounds
            // overlap or a small distance threshold.
            areTouching(a, b) {
                try {
                    const r = runtime?.renderer;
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
                    const r = runtime?.renderer;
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
                return distance < 10; // small threshold as a last resort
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
                const s = this.st(me);
                s.grabbed = other;
                s.dx = other.x - me.x;
                s.dy = other.y - me.y;
                console.log('[grab] grabbing', { me: me.getName(), other: other.getName(), dx: s.dx, dy: s.dy });
            }
            release(_args, util) {
                const s = this.st(util.target);
                if (s.grabbed)
                    console.log('[grab] release', s.grabbed.getName?.());
                s.grabbed = null;
            }
            isGrabbing(_args, util) {
                return !!this.st(util.target).grabbed;
                // boolean block returns JS truthy; TurboWarp will coerce properly
            }
            grabbedName(_args, util) {
                const g = this.st(util.target).grabbed;
                return g ? g.getName() : '';
            }
            // Animate the current sprite vertically following a smooth up-and-down curve
            // that peaks at HEIGHT and lasts DURATION seconds. Returns a Promise so the
            // script waits until the jump completes (like glide blocks).
            jump(args, util) {
                const height = Math.max(0, Number(args.HEIGHT) || 0);
                const durationSeconds = Math.max(0, Number(args.DURATION) || 0);
                const durationMs = Math.floor(durationSeconds * 1000);
                const me = util.target;
                if (durationMs <= 0 || height === 0) {
                    // Nothing to animate; complete immediately
                    return;
                }
                const s = this.st(me);
                s.jumpActive = true;
                s.jumpStartMs = Date.now();
                s.jumpDurationMs = durationMs;
                s.jumpHeight = height;
                s.jumpBaseY = me.y;
                return new Promise((resolve) => {
                    // Resolve after the duration. The tick will handle the animation frames.
                    setTimeout(() => resolve(), durationMs);
                });
            }
            tick() {
                for (const me of runtime.targets) {
                    if (!(me.isSprite && !me.isStage))
                        continue;
                    const s = this.state.get(me);
                    if (!s)
                        continue;
                    // Handle jump animation for this sprite first so any grabbed sprite
                    // follows after the owner moves.
                    if (s.jumpActive && s.jumpStartMs && s.jumpDurationMs && s.jumpHeight != null && s.jumpBaseY != null) {
                        const now = Date.now();
                        const t = (now - s.jumpStartMs) / s.jumpDurationMs;
                        if (t >= 1) {
                            // End of jump; reset to base
                            me.setXY(me.x, s.jumpBaseY);
                            s.jumpActive = false;
                        }
                        else if (t >= 0) {
                            // Smooth up and down with sine curve from 0 -> pi
                            const offset = Math.sin(Math.PI * t) * s.jumpHeight;
                            me.setXY(me.x, s.jumpBaseY + offset);
                        }
                    }
                    // If grabbing another sprite, keep it attached after we moved.
                    if (!s.grabbed)
                        continue;
                    if (!runtime.targets.includes(s.grabbed)) {
                        s.grabbed = null;
                        continue;
                    }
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

})();
//# sourceMappingURL=pochacoding.js.map
