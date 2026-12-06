import * as THREE from '../vendor/three.module.min.js';
import { GALLERY_BOUNDS } from './config.js';
import { createContactShadowTexture } from './textures.js';

export class GalleryCharacter {
  constructor(scene, colliders) {
    this.scene = scene;
    this.colliders = colliders;
    this.radius = 0.36;

    // Start in the entrance foyer facing the welcome wall (-Z)
    this.position = new THREE.Vector3(0, 0, 5.8);
    this.facingYaw = Math.PI; // Local +Z faces forward, so Math.PI faces -Z
    this.velocity = new THREE.Vector3();
    this.walkPhase = 0;
    this.lastStepHalf = 0;
    this.speedNorm = 0;
    this.idleTime = 0;
    this.onFootstep = null;

    this.group = new THREE.Group();
    this.group.position.copy(this.position);
    this.group.rotation.y = this.facingYaw;
    this.scene.add(this.group);

    this._buildAvatar();
  }

  _buildAvatar() {
    const skinMat = new THREE.MeshStandardMaterial({ color: 0xf1cbb0, roughness: 0.68 });
    const hairMat = new THREE.MeshStandardMaterial({ color: 0x26211e, roughness: 0.78 });
    const coatMat = new THREE.MeshStandardMaterial({ color: 0xc2a889, roughness: 0.82 }); // Warm gallery trench coat
    const shirtMat = new THREE.MeshStandardMaterial({ color: 0xf3f1ec, roughness: 0.85 });
    const pantsMat = new THREE.MeshStandardMaterial({ color: 0x2f343c, roughness: 0.82 });
    const shoeMat = new THREE.MeshStandardMaterial({ color: 0xedeae2, roughness: 0.65 });
    const strapMat = new THREE.MeshStandardMaterial({ color: 0x1e1d1c, roughness: 0.55 });
    const cameraMetalMat = new THREE.MeshStandardMaterial({ color: 0x222326, roughness: 0.32, metalness: 0.72 });
    const silverMat = new THREE.MeshStandardMaterial({ color: 0xd0d4da, roughness: 0.25, metalness: 0.85 });

    // Soft grounded contact shadow underneath character
    const shadowPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(1.05, 1.05),
      new THREE.MeshBasicMaterial({
        map: createContactShadowTexture(),
        transparent: true,
        depthWrite: false,
      })
    );
    shadowPlane.rotation.x = -Math.PI / 2;
    shadowPlane.position.y = 0.012;
    this.group.add(shadowPlane);

    // Animated body root (for subtle bounce & breathing)
    this.bodyRoot = new THREE.Group();
    this.group.add(this.bodyRoot);

    // Legs (pivoted at hip y = 0.76)
    const makeLeg = (xOffset) => {
      const hip = new THREE.Group();
      hip.position.set(xOffset, 0.76, 0);

      const thigh = new THREE.Mesh(new THREE.CapsuleGeometry(0.085, 0.48, 6, 10), pantsMat);
      thigh.position.y = -0.34;
      thigh.castShadow = true;
      hip.add(thigh);

      const shoe = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.1, 0.24), shoeMat);
      shoe.position.set(0, -0.70, 0.04);
      shoe.castShadow = true;
      hip.add(shoe);

      return hip;
    };

    this.leftLeg = makeLeg(-0.115);
    this.rightLeg = makeLeg(0.115);
    this.bodyRoot.add(this.leftLeg, this.rightLeg);

    // Torso / Gallery Trench Coat (sculpted shoulders & smooth silhouette)
    this.torso = new THREE.Group();
    this.torso.position.y = 0.78;
    this.bodyRoot.add(this.torso);

    const coatLower = new THREE.Mesh(new THREE.CylinderGeometry(0.185, 0.245, 0.44, 18), coatMat);
    coatLower.position.y = 0.14;
    coatLower.scale.set(1.04, 1, 0.78);
    coatLower.castShadow = true;
    this.torso.add(coatLower);

    const coatUpper = new THREE.Mesh(new THREE.CylinderGeometry(0.205, 0.185, 0.34, 18), coatMat);
    coatUpper.position.y = 0.44;
    coatUpper.scale.set(1.06, 1, 0.78);
    coatUpper.castShadow = true;
    this.torso.add(coatUpper);

    // Rounded shoulders & tailored coat collar so back view looks smooth & refined
    const shoulders = new THREE.Mesh(new THREE.SphereGeometry(0.21, 18, 12), coatMat);
    shoulders.position.y = 0.57;
    shoulders.scale.set(1.08, 0.42, 0.8);
    shoulders.castShadow = true;
    this.torso.add(shoulders);

    const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.12, 0.08, 14), shirtMat);
    collar.position.y = 0.64;
    this.torso.add(collar);

    // Subtle tailored trench belt around waist
    const belt = new THREE.Mesh(new THREE.CylinderGeometry(0.196, 0.198, 0.045, 18), strapMat);
    belt.position.y = 0.30;
    belt.scale.set(1.05, 1, 0.79);
    this.torso.add(belt);

    // Inner cream sweater lapel peek (front +Z)
    const shirtFront = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.28, 0.04), shirtMat);
    shirtFront.position.set(0, 0.45, 0.145);
    this.torso.add(shirtFront);

    // Retro rangefinder camera worn at front (+Z)
    const camBody = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.085, 0.055), cameraMetalMat);
    camBody.position.set(0.04, 0.25, 0.195);
    camBody.rotation.z = -0.1;
    this.torso.add(camBody);

    const camTop = new THREE.Mesh(new THREE.BoxGeometry(0.132, 0.022, 0.056), silverMat);
    camTop.position.set(0.04, 0.295, 0.195);
    camTop.rotation.z = -0.1;
    this.torso.add(camTop);

    const camLens = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.03, 0.04, 12), cameraMetalMat);
    camLens.rotation.x = Math.PI / 2;
    camLens.position.set(0.04, 0.245, 0.232);
    this.torso.add(camLens);

    // Arms (pivoted at shoulders y = 0.56 relative to torso)
    const makeArm = (xOffset) => {
      const shoulder = new THREE.Group();
      shoulder.position.set(xOffset, 0.56, 0);

      const sleeve = new THREE.Mesh(new THREE.CapsuleGeometry(0.064, 0.36, 6, 10), coatMat);
      sleeve.position.y = -0.22;
      sleeve.castShadow = true;
      shoulder.add(sleeve);

      const hand = new THREE.Mesh(new THREE.SphereGeometry(0.052, 10, 10), skinMat);
      hand.position.y = -0.45;
      shoulder.add(hand);

      return shoulder;
    };

    this.leftArm = makeArm(-0.265);
    this.rightArm = makeArm(0.265);
    this.torso.add(this.leftArm, this.rightArm);

    // Neck & Head
    this.headGroup = new THREE.Group();
    this.headGroup.position.set(0, 0.67, 0);
    this.torso.add(this.headGroup);

    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.058, 0.066, 0.1, 10), skinMat);
    neck.position.y = 0.03;
    this.headGroup.add(neck);

    const head = new THREE.Mesh(new THREE.SphereGeometry(0.155, 18, 16), skinMat);
    head.position.y = 0.19;
    head.scale.set(0.95, 1.04, 0.96);
    head.castShadow = true;
    this.headGroup.add(head);

    // Stylized sculpted hair cap
    const hairCap = new THREE.Mesh(
      new THREE.SphereGeometry(0.163, 18, 14, 0, Math.PI * 2, 0, Math.PI * 0.62),
      hairMat
    );
    hairCap.position.set(0, 0.21, -0.015);
    hairCap.rotation.x = -0.22;
    hairCap.castShadow = true;
    this.headGroup.add(hairCap);

    // Subtle side hair fringe
    const hairBack = new THREE.Mesh(new THREE.SphereGeometry(0.145, 14, 12), hairMat);
    hairBack.position.set(0, 0.175, -0.045);
    hairBack.scale.set(1.02, 0.92, 0.82);
    this.headGroup.add(hairBack);

    // Minimalist gentle eyes on +Z face
    const eyeMat = new THREE.MeshBasicMaterial({ color: 0x1d1a18 });
    for (const ex of [-0.052, 0.052]) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.014, 8, 8), eyeMat);
      eye.position.set(ex, 0.195, 0.142);
      this.headGroup.add(eye);
    }
  }

  setVisible(visible) {
    this.group.visible = visible;
  }

  teleportTo(x, z, facingYaw) {
    this.position.set(x, 0, z);
    this._resolveCollisions();
    if (typeof facingYaw === 'number') {
      this.facingYaw = facingYaw;
    }
    this.velocity.set(0, 0, 0);
    this.group.position.copy(this.position);
    this.group.rotation.y = this.facingYaw;
  }

  teleportToSlot(slotObj) {
    const dist = 2.45;
    const tx = slotObj.def.x + slotObj.normal.x * dist;
    const tz = slotObj.def.z + slotObj.normal.z * dist;
    // Face opposite to the wall normal (look at the painting)
    const lookYaw = Math.atan2(-slotObj.normal.x, -slotObj.normal.z);
    this.teleportTo(tx, tz, lookYaw);
    return lookYaw;
  }

  update(dt, moveInput, cameraYaw, isFirstPerson) {
    const maxSpeed = moveInput.sprint ? 4.8 : 2.85;
    const len = Math.hypot(moveInput.x, moveInput.y);

    let targetVx = 0;
    let targetVz = 0;

    if (len > 0.01) {
      const clampedLen = Math.min(1, len);
      const nx = moveInput.x / len;
      const ny = moveInput.y / len; // +1 = forward, -1 = backward

      // Forward vector from cameraYaw: (-sin(yaw), -cos(yaw))
      // Right vector from cameraYaw: (cos(yaw), -sin(yaw))
      const sinY = Math.sin(cameraYaw);
      const cosY = Math.cos(cameraYaw);

      const dirX = -sinY * ny + cosY * nx;
      const dirZ = -cosY * ny - sinY * nx;

      targetVx = dirX * maxSpeed * clampedLen;
      targetVz = dirZ * maxSpeed * clampedLen;

      // Rotate character smoothly to face movement direction (in 3rd-person)
      if (!isFirstPerson) {
        const desiredYaw = Math.atan2(dirX, dirZ);
        let diff = desiredYaw - this.facingYaw;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        this.facingYaw += diff * Math.min(1, dt * 11);
      }
    }

    if (isFirstPerson) {
      // Keep avatar aligned with camera look direction (forward is -Z from cameraYaw -> facingYaw = cameraYaw + PI)
      this.facingYaw = cameraYaw + Math.PI;
    }

    // Smooth acceleration & friction
    const accel = len > 0.01 ? 12 : 14;
    const alpha = Math.min(1, dt * accel);
    this.velocity.x += (targetVx - this.velocity.x) * alpha;
    this.velocity.z += (targetVz - this.velocity.z) * alpha;

    // Apply movement with axis-separated sliding collision
    this.position.x += this.velocity.x * dt;
    this._resolveAxis('x');
    this.position.z += this.velocity.z * dt;
    this._resolveAxis('z');

    this.group.position.copy(this.position);
    this.group.rotation.y = this.facingYaw;

    // Animate procedural walk & idle cycle
    const currentSpeed = Math.hypot(this.velocity.x, this.velocity.z);
    this.speedNorm = Math.min(1.4, currentSpeed / 2.85);
    this.idleTime += dt;

    if (currentSpeed > 0.12) {
      const freq = 7.2 + this.speedNorm * 2.2;
      this.walkPhase += dt * freq;

      // Trigger subtle footstep audio on each stride half-cycle
      const stepHalf = Math.floor(this.walkPhase / Math.PI);
      if (stepHalf !== this.lastStepHalf) {
        this.lastStepHalf = stepHalf;
        if (this.onFootstep) this.onFootstep(moveInput.sprint);
      }

      const swing = Math.sin(this.walkPhase) * 0.56 * Math.min(1.15, this.speedNorm);
      this.leftLeg.rotation.x = swing;
      this.rightLeg.rotation.x = -swing;
      this.leftArm.rotation.x = -swing * 0.72;
      this.rightArm.rotation.x = swing * 0.72;

      // Subtle natural vertical bounce and gentle forward lean
      this.bodyRoot.position.y = Math.abs(Math.sin(this.walkPhase)) * 0.045 * Math.min(1, this.speedNorm);
      this.torso.rotation.x = 0.045 * Math.min(1, this.speedNorm);
      this.headGroup.rotation.y = Math.sin(this.walkPhase * 0.5) * 0.04;
    } else {
      // Smoothly return limbs to relaxed stance with soft breathing
      const relax = Math.min(1, dt * 10);
      this.leftLeg.rotation.x *= 1 - relax;
      this.rightLeg.rotation.x *= 1 - relax;
      this.leftArm.rotation.x *= 1 - relax;
      this.rightArm.rotation.x *= 1 - relax;
      this.torso.rotation.x *= 1 - relax;
      this.bodyRoot.position.y = Math.sin(this.idleTime * 2.1) * 0.008;
      this.headGroup.rotation.y = Math.sin(this.idleTime * 0.7) * 0.06;
    }
  }

  _resolveAxis(axis) {
    const r = this.radius;
    const minX = GALLERY_BOUNDS.minX + GALLERY_BOUNDS.wallMargin;
    const maxX = GALLERY_BOUNDS.maxX - GALLERY_BOUNDS.wallMargin;
    const minZ = GALLERY_BOUNDS.minZ + GALLERY_BOUNDS.wallMargin;
    const maxZ = GALLERY_BOUNDS.maxZ - GALLERY_BOUNDS.wallMargin;

    this.position.x = Math.max(minX, Math.min(maxX, this.position.x));
    this.position.z = Math.max(minZ, Math.min(maxZ, this.position.z));

    for (const c of this.colliders) {
      const expandedMinX = c.minX - r;
      const expandedMaxX = c.maxX + r;
      const expandedMinZ = c.minZ - r;
      const expandedMaxZ = c.maxZ + r;

      if (
        this.position.x > expandedMinX &&
        this.position.x < expandedMaxX &&
        this.position.z > expandedMinZ &&
        this.position.z < expandedMaxZ
      ) {
        if (axis === 'x') {
          const pushLeft = Math.abs(this.position.x - expandedMinX);
          const pushRight = Math.abs(expandedMaxX - this.position.x);
          this.position.x = pushLeft < pushRight ? expandedMinX : expandedMaxX;
        } else {
          const pushBack = Math.abs(this.position.z - expandedMinZ);
          const pushFront = Math.abs(expandedMaxZ - this.position.z);
          this.position.z = pushBack < pushFront ? expandedMinZ : expandedMaxZ;
        }
      }
    }
  }

  _resolveCollisions() {
    this._resolveAxis('x');
    this._resolveAxis('z');
  }
}
