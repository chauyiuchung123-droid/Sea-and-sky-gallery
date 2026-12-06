import * as THREE from '../vendor/three.module.min.js';
import { GALLERY_BOUNDS, PARTITIONS, SLOT_DEFINITIONS } from './config.js';

export class GalleryControls {
  constructor({ domElement, camera, galleryCamera, gallery, character, onInspectSlot, isUiBlocking }) {
    this.domElement = domElement;
    this.camera = camera;
    this.galleryCamera = galleryCamera;
    this.gallery = gallery;
    this.character = character;
    this.onInspectSlot = onInspectSlot;
    this.isUiBlocking = isUiBlocking;

    this.keys = new Set();
    this.joyVec = { x: 0, y: 0 };
    this.raycaster = new THREE.Raycaster();
    this.pointer = new THREE.Vector2();

    // Drag-to-orbit / drag-to-look state
    this._dragging = false;
    this._dragPointerId = null;
    this._dragStart = { x: 0, y: 0 };
    this._dragLast = { x: 0, y: 0 };
    this._dragMoved = false;

    this._initKeyboard();
    this._initPointerLookAndClick();
    this._initVirtualJoystick();
  }

  _initKeyboard() {
    window.addEventListener('keydown', (e) => {
      if (this._isTypingTarget(e.target)) return;
      this.keys.add(e.code);
    });
    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
    });
    window.addEventListener('blur', () => {
      this.keys.clear();
      this.joyVec.x = 0;
      this.joyVec.y = 0;
    });
  }

  _isTypingTarget(el) {
    if (!el) return false;
    const tag = el.tagName;
    return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || el.isContentEditable;
  }

  _initPointerLookAndClick() {
    const el = this.domElement;

    el.addEventListener('pointerdown', (e) => {
      if (this.isUiBlocking()) return;
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      this._dragging = true;
      this._dragPointerId = e.pointerId;
      this._dragStart = { x: e.clientX, y: e.clientY };
      this._dragLast = { x: e.clientX, y: e.clientY };
      this._dragMoved = false;
      el.setPointerCapture?.(e.pointerId);
    });

    el.addEventListener('pointermove', (e) => {
      if (!this._dragging || e.pointerId !== this._dragPointerId) return;
      const dx = e.clientX - this._dragLast.x;
      const dy = e.clientY - this._dragLast.y;
      this._dragLast = { x: e.clientX, y: e.clientY };

      if (Math.hypot(e.clientX - this._dragStart.x, e.clientY - this._dragStart.y) > 6) {
        this._dragMoved = true;
      }

      const sensitivity = e.pointerType === 'touch' ? 0.0052 : 0.0042;
      this.galleryCamera.rotate(-dx * sensitivity, dy * sensitivity);
    });

    const endDrag = (e) => {
      if (!this._dragging || e.pointerId !== this._dragPointerId) return;
      const wasClick = !this._dragMoved;
      this._dragging = false;
      this._dragPointerId = null;

      if (wasClick && !this.isUiBlocking()) {
        this._handleCanvasClick(e.clientX, e.clientY);
      }
    };

    el.addEventListener('pointerup', endDrag);
    el.addEventListener('pointercancel', endDrag);

    // Wheel zoom in 3rd-person mode
    el.addEventListener(
      'wheel',
      (e) => {
        if (this.isUiBlocking()) return;
        e.preventDefault();
        this.galleryCamera.zoom(e.deltaY * 0.0022);
      },
      { passive: false }
    );
  }

  _handleCanvasClick(clientX, clientY) {
    const rect = this.domElement.getBoundingClientRect();
    this.pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this.pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1;

    this.raycaster.setFromCamera(this.pointer, this.camera);
    const visibleTargets = this.gallery.interactiveMeshes.filter((m) => {
      let cur = m;
      while (cur) {
        if (!cur.visible) return false;
        cur = cur.parent;
      }
      return true;
    });
    const hits = this.raycaster.intersectObjects(visibleTargets, false);
    if (hits.length > 0) {
      const slotId = hits[0].object.userData?.slotId;
      if (slotId) {
        this.onInspectSlot(slotId);
      }
    }
  }

  _initVirtualJoystick() {
    this.joyContainer = document.getElementById('virtual-joystick');
    const base = document.getElementById('joystick-base');
    const knob = document.getElementById('joystick-knob');
    if (!base || !knob) return;

    // Auto-show on touch-capable devices
    const isTouch = 'ontouchstart' in window || navigator.maxTouchPoints > 0;
    if (isTouch) {
      this.joyContainer.classList.add('visible');
    }

    let activeId = null;
    const maxRadius = 42;

    const updateKnob = (clientX, clientY) => {
      const rect = base.getBoundingClientRect();
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      let dx = clientX - cx;
      let dy = clientY - cy;
      const dist = Math.hypot(dx, dy);
      if (dist > maxRadius) {
        dx = (dx / dist) * maxRadius;
        dy = (dy / dist) * maxRadius;
      }
      knob.style.transform = `translate(${dx}px, ${dy}px)`;
      this.joyVec.x = dx / maxRadius;
      this.joyVec.y = -dy / maxRadius; // Up on screen = forward (+1)
    };

    base.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      activeId = e.pointerId;
      base.setPointerCapture?.(e.pointerId);
      base.classList.add('active');
      updateKnob(e.clientX, e.clientY);
    });

    base.addEventListener('pointermove', (e) => {
      if (e.pointerId !== activeId) return;
      e.stopPropagation();
      updateKnob(e.clientX, e.clientY);
    });

    const resetJoy = (e) => {
      if (e.pointerId !== activeId) return;
      e.stopPropagation();
      activeId = null;
      base.classList.remove('active');
      knob.style.transform = 'translate(0px, 0px)';
      this.joyVec.x = 0;
      this.joyVec.y = 0;
    };

    base.addEventListener('pointerup', resetJoy);
    base.addEventListener('pointercancel', resetJoy);
  }

  toggleJoystickVisible() {
    if (!this.joyContainer) return false;
    this.joyContainer.classList.toggle('visible');
    return this.joyContainer.classList.contains('visible');
  }

  getMoveInput() {
    if (this.isUiBlocking()) {
      return { x: 0, y: 0, sprint: false };
    }

    let x = 0;
    let y = 0;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) y += 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) y -= 1;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) x -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) x += 1;

    // Combine with virtual joystick
    x += this.joyVec.x;
    y += this.joyVec.y;

    const sprint = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight');
    return { x, y, sprint };
  }
}

export class GalleryMinimap {
  constructor(canvas, onSlotClick) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.onSlotClick = onSlotClick;
    this.slotHotspots = [];

    canvas.addEventListener('click', (e) => {
      const rect = canvas.getBoundingClientRect();
      const sx = ((e.clientX - rect.left) / rect.width) * canvas.width;
      const sy = ((e.clientY - rect.top) / rect.height) * canvas.height;

      for (const h of this.slotHotspots) {
        if (Math.hypot(sx - h.x, sy - h.y) <= 13) {
          this.onSlotClick(h.slotId);
          return;
        }
      }
    });
  }

  _worldToMap(wx, wz) {
    const pad = 16;
    const w = this.canvas.width - pad * 2;
    const h = this.canvas.height - pad * 2;
    const nx = (wx - GALLERY_BOUNDS.minX) / (GALLERY_BOUNDS.maxX - GALLERY_BOUNDS.minX);
    const nz = (wz - GALLERY_BOUNDS.minZ) / (GALLERY_BOUNDS.maxZ - GALLERY_BOUNDS.minZ);
    return { x: pad + nx * w, y: pad + nz * h };
  }

  render(character, cameraYaw, exhibition, nearestSlotId) {
    const ctx = this.ctx;
    const { width, height } = this.canvas;
    ctx.clearRect(0, 0, width, height);

    // Room floorplan outline
    const tl = this._worldToMap(GALLERY_BOUNDS.minX, GALLERY_BOUNDS.minZ);
    const br = this._worldToMap(GALLERY_BOUNDS.maxX, GALLERY_BOUNDS.maxZ);

    ctx.fillStyle = 'rgba(20, 19, 18, 0.72)';
    ctx.fillRect(tl.x, tl.y, br.x - tl.x, br.y - tl.y);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.28)';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(tl.x, tl.y, br.x - tl.x, br.y - tl.y);

    // Partitions
    ctx.fillStyle = 'rgba(235, 228, 215, 0.45)';
    for (const part of PARTITIONS) {
      const p1 = this._worldToMap(part.x - part.width / 2, part.z - part.depth / 2);
      const p2 = this._worldToMap(part.x + part.width / 2, part.z + part.depth / 2);
      ctx.fillRect(p1.x, p1.y, Math.max(3, p2.x - p1.x), Math.max(3, p2.y - p1.y));
    }

    // Slots
    this.slotHotspots = [];
    for (const def of SLOT_DEFINITIONS) {
      const hasPhoto = !!(exhibition.slots?.[def.id]?.imageUrl);
      const pos = this._worldToMap(def.x, def.z);
      this.slotHotspots.push({ slotId: def.id, x: pos.x, y: pos.y });

      ctx.beginPath();
      ctx.arc(pos.x, pos.y, hasPhoto ? 5 : 3, 0, Math.PI * 2);
      if (def.id === nearestSlotId) {
        ctx.fillStyle = '#f5cb78';
      } else if (hasPhoto) {
        ctx.fillStyle = '#c8a363';
      } else {
        ctx.fillStyle = 'rgba(255,255,255,0.2)';
      }
      ctx.fill();
    }

    // Character viewing cone & dot
    const cp = this._worldToMap(character.position.x, character.position.z);
    const forwardX = -Math.sin(cameraYaw);
    const forwardZ = -Math.cos(cameraYaw);
    const angle = Math.atan2(forwardZ, forwardX);

    ctx.save();
    ctx.beginPath();
    ctx.moveTo(cp.x, cp.y);
    ctx.arc(cp.x, cp.y, 24, angle - 0.48, angle + 0.48);
    ctx.closePath();
    const grad = ctx.createRadialGradient(cp.x, cp.y, 2, cp.x, cp.y, 24);
    grad.addColorStop(0, 'rgba(245, 215, 155, 0.45)');
    grad.addColorStop(1, 'rgba(245, 215, 155, 0)');
    ctx.fillStyle = grad;
    ctx.fill();
    ctx.restore();

    ctx.beginPath();
    ctx.arc(cp.x, cp.y, 4.5, 0, Math.PI * 2);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.strokeStyle = '#181818';
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }
}
