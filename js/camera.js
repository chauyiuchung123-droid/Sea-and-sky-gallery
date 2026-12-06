import * as THREE from '../vendor/three.module.min.js';
import { GALLERY_BOUNDS, PARTITIONS } from './config.js';

export class GalleryCamera {
  constructor(camera, character) {
    this.camera = camera;
    this.character = character;

    this.mode = 'third'; // 'third' | 'first'
    this.yaw = 0; // 0 looks toward -Z (north)
    this.pitch = 0.24;
    this.distance = 3.25;
    this.minDistance = 1.65;
    this.maxDistance = 5.4;

    this.currentPos = new THREE.Vector3(0, 2.3, 8.6);
    this.currentLookAt = new THREE.Vector3(0, 1.45, 5.2);

    this.focusSlot = null;
    this._focusPos = new THREE.Vector3();
    this._focusLook = new THREE.Vector3();
  }

  setMode(mode) {
    this.mode = mode === 'first' ? 'first' : 'third';
    this.character.setVisible(this.mode === 'third');
    if (this.mode === 'first') {
      this.pitch = Math.max(-0.45, Math.min(0.45, this.pitch));
    } else {
      this.pitch = Math.max(0.05, Math.min(0.65, this.pitch));
    }
  }

  toggleMode() {
    this.setMode(this.mode === 'third' ? 'first' : 'third');
    return this.mode;
  }

  rotate(deltaYaw, deltaPitch) {
    this.yaw += deltaYaw;
    if (this.mode === 'first') {
      this.pitch = Math.max(-0.52, Math.min(0.58, this.pitch + deltaPitch));
    } else {
      this.pitch = Math.max(-0.08, Math.min(0.68, this.pitch + deltaPitch));
    }
  }

  zoom(delta) {
    if (this.mode !== 'third') return;
    this.distance = Math.max(this.minDistance, Math.min(this.maxDistance, this.distance + delta));
  }

  alignBehindCharacter(lookYaw) {
    // Character facingYaw = atan2(dirX, dirZ); camera yaw looks toward (-sin(yaw), -cos(yaw))
    this.yaw = lookYaw - Math.PI;
  }

  focusOnSlot(slotObj) {
    this.focusSlot = slotObj;
    if (!slotObj) return;
    const dist = Math.max(2.15, Math.max(slotObj.currentW, slotObj.currentH * 1.4) * 1.12);
    this._focusPos.set(
      slotObj.def.x + slotObj.normal.x * dist,
      slotObj.def.y,
      slotObj.def.z + slotObj.normal.z * dist
    );
    this._focusLook.set(slotObj.def.x, slotObj.def.y, slotObj.def.z);
  }

  clearFocus() {
    this.focusSlot = null;
  }

  _clipCameraPosition(origin, desired) {
    const pad = 0.28;
    let tMin = 1.0;

    // 1. Clip against outer room planes
    const dx = desired.x - origin.x;
    const dz = desired.z - origin.z;
    const dy = desired.y - origin.y;

    const testPlane = (val, limit, delta) => {
      if (Math.abs(delta) < 1e-5) return;
      const t = (limit - val) / delta;
      if (t > 0 && t < tMin) tMin = t;
    };

    if (desired.x < GALLERY_BOUNDS.minX + pad) testPlane(origin.x, GALLERY_BOUNDS.minX + pad, dx);
    if (desired.x > GALLERY_BOUNDS.maxX - pad) testPlane(origin.x, GALLERY_BOUNDS.maxX - pad, dx);
    if (desired.z < GALLERY_BOUNDS.minZ + pad) testPlane(origin.z, GALLERY_BOUNDS.minZ + pad, dz);
    if (desired.z > GALLERY_BOUNDS.maxZ - pad) testPlane(origin.z, GALLERY_BOUNDS.maxZ - pad, dz);
    if (desired.y > GALLERY_BOUNDS.height - 0.35) testPlane(origin.y, GALLERY_BOUNDS.height - 0.35, dy);
    if (desired.y < 0.35) testPlane(origin.y, 0.35, dy);

    // 2. Ray-AABB check against interior partition walls
    for (const part of PARTITIONS) {
      const bMinX = part.x - part.width / 2 - pad;
      const bMaxX = part.x + part.width / 2 + pad;
      const bMinZ = part.z - part.depth / 2 - pad;
      const bMaxZ = part.z + part.depth / 2 + pad;

      const hit = this._rayAABB2D(origin.x, origin.z, dx, dz, bMinX, bMaxX, bMinZ, bMaxZ);
      if (hit !== null && hit > 0.05 && hit < tMin) {
        tMin = hit;
      }
    }

    return new THREE.Vector3(
      origin.x + dx * tMin,
      origin.y + dy * tMin,
      origin.z + dz * tMin
    );
  }

  _rayAABB2D(ox, oz, dx, dz, minX, maxX, minZ, maxZ) {
    let tEnter = 0;
    let tExit = 1;

    if (Math.abs(dx) < 1e-6) {
      if (ox < minX || ox > maxX) return null;
    } else {
      let t1 = (minX - ox) / dx;
      let t2 = (maxX - ox) / dx;
      if (t1 > t2) [t1, t2] = [t2, t1];
      tEnter = Math.max(tEnter, t1);
      tExit = Math.min(tExit, t2);
      if (tEnter > tExit) return null;
    }

    if (Math.abs(dz) < 1e-6) {
      if (oz < minZ || oz > maxZ) return null;
    } else {
      let t1 = (minZ - oz) / dz;
      let t2 = (maxZ - oz) / dz;
      if (t1 > t2) [t1, t2] = [t2, t1];
      tEnter = Math.max(tEnter, t1);
      tExit = Math.min(tExit, t2);
      if (tEnter > tExit) return null;
    }

    return tEnter > 0 ? tEnter : null;
  }

  update(dt) {
    const smooth = Math.min(1, dt * 9.5);

    if (this.focusSlot) {
      this.currentPos.lerp(this._focusPos, smooth);
      this.currentLookAt.lerp(this._focusLook, smooth);
      this.camera.position.copy(this.currentPos);
      this.camera.lookAt(this.currentLookAt);
      return;
    }

    const pos = this.character.position;

    if (this.mode === 'first') {
      const eye = new THREE.Vector3(pos.x, 1.56 + this.character.bodyRoot.position.y * 0.6, pos.z);
      const cosP = Math.cos(this.pitch);
      const lookDir = new THREE.Vector3(
        -Math.sin(this.yaw) * cosP,
        -Math.sin(this.pitch),
        -Math.cos(this.yaw) * cosP
      );
      const targetLook = eye.clone().add(lookDir.multiplyScalar(4));

      this.currentPos.lerp(eye, Math.min(1, dt * 16));
      this.currentLookAt.lerp(targetLook, Math.min(1, dt * 16));
      this.camera.position.copy(this.currentPos);
      this.camera.lookAt(this.currentLookAt);
    } else {
      // Third-person smooth trailing camera
      const targetOrigin = new THREE.Vector3(pos.x, 1.48, pos.z);
      const horizDist = Math.cos(this.pitch) * this.distance;
      const vertDist = Math.sin(this.pitch) * this.distance;

      const rawDesired = new THREE.Vector3(
        targetOrigin.x + Math.sin(this.yaw) * horizDist,
        targetOrigin.y + vertDist,
        targetOrigin.z + Math.cos(this.yaw) * horizDist
      );

      const clippedDesired = this._clipCameraPosition(targetOrigin, rawDesired);
      this.currentPos.lerp(clippedDesired, smooth);

      // Look slightly ahead of the character for comfortable spatial framing
      const lookTarget = new THREE.Vector3(
        pos.x - Math.sin(this.yaw) * 0.9,
        1.48 - Math.sin(this.pitch) * 0.35,
        pos.z - Math.cos(this.yaw) * 0.9
      );
      this.currentLookAt.lerp(lookTarget, smooth);

      this.camera.position.copy(this.currentPos);
      this.camera.lookAt(this.currentLookAt);
    }
  }
}
