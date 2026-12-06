import * as THREE from '../vendor/three.module.min.js';
import {
  GALLERY_BOUNDS,
  PARTITIONS,
  BENCHES,
  PLANTERS,
  GALLERY_THEMES,
  FRAME_STYLES,
  SLOT_DEFINITIONS,
} from './config.js';
import {
  createWoodFloorTextures,
  createPlasterBumpTexture,
  createSpotWashTexture,
  createTitleWallTexture,
  createPlaqueTexture,
  createEmptySlotTexture,
} from './textures.js';

export class GalleryScene {
  constructor(scene) {
    this.scene = scene;
    this.theme = GALLERY_THEMES.white;
    this.colliders = []; // AABB obstacles: { minX, maxX, minZ, maxZ }
    this.wallMeshes = [];
    this.partitionMeshes = [];
    this.baseboardMeshes = [];
    this.skylightMaterials = [];
    this.spotWashMaterials = [];
    this.slotObjects = new Map(); // slotId -> rich object
    this.interactiveMeshes = []; // meshes clickable via raycaster
    this.curatorMode = false;
    this.textureLoader = new THREE.TextureLoader();

    this._buildMaterials();
    this._buildLights();
    this._buildArchitecture();
    this._buildFurniture();
    this._buildAllSlots();
  }

  _buildMaterials() {
    const { map: woodMap, roughnessMap: woodRough } = createWoodFloorTextures();
    const plasterBump = createPlasterBumpTexture();

    this.floorMat = new THREE.MeshStandardMaterial({
      map: woodMap,
      roughnessMap: woodRough,
      roughness: 0.72,
      metalness: 0.04,
      color: this.theme.floorTint,
    });

    this.wallMat = new THREE.MeshStandardMaterial({
      color: this.theme.wallColor,
      roughness: 0.9,
      metalness: 0.01,
      bumpMap: plasterBump,
      bumpScale: 0.008,
    });

    this.partitionMat = new THREE.MeshStandardMaterial({
      color: this.theme.partitionColor,
      roughness: 0.88,
      metalness: 0.01,
      bumpMap: plasterBump,
      bumpScale: 0.007,
    });

    this.ceilingMat = new THREE.MeshStandardMaterial({
      color: this.theme.ceilingColor,
      roughness: 0.94,
      metalness: 0.0,
    });

    this.baseboardMat = new THREE.MeshStandardMaterial({
      color: this.theme.baseboardColor,
      roughness: 0.5,
      metalness: 0.15,
    });

    this.trackMat = new THREE.MeshStandardMaterial({
      color: 0x1a1a1c,
      roughness: 0.35,
      metalness: 0.75,
    });

    this.spotWashTex = createSpotWashTexture(this.theme.spotWashColor);
  }

  _buildLights() {
    this.ambientLight = new THREE.AmbientLight(0xfffaf2, this.theme.ambientIntensity);
    this.scene.add(this.ambientLight);

    this.hemiLight = new THREE.HemisphereLight(0xfffdf8, 0xb89f82, this.theme.hemiIntensity);
    this.hemiLight.position.set(0, GALLERY_BOUNDS.height, 0);
    this.scene.add(this.hemiLight);

    this.keyLight = new THREE.DirectionalLight(0xfff7ea, this.theme.keyIntensity);
    this.keyLight.position.set(3.5, 9.5, 4.0);
    this.keyLight.castShadow = true;
    this.keyLight.shadow.mapSize.set(2048, 2048);
    this.keyLight.shadow.camera.near = 1;
    this.keyLight.shadow.camera.far = 28;
    this.keyLight.shadow.camera.left = -13;
    this.keyLight.shadow.camera.right = 13;
    this.keyLight.shadow.camera.top = 12;
    this.keyLight.shadow.camera.bottom = -12;
    this.keyLight.shadow.bias = -0.0005;
    this.scene.add(this.keyLight);

    // Soft zone fill point lights for warm spatial depth
    const zoneCoords = [
      [0, 3.8, -5.0],
      [-7.5, 3.8, 0],
      [7.5, 3.8, 0],
      [0, 3.8, 5.8],
    ];
    this.zoneLights = zoneCoords.map(([x, y, z]) => {
      const pl = new THREE.PointLight(0xfff3de, 1.8, 16, 1.5);
      pl.position.set(x, y, z);
      this.scene.add(pl);
      return pl;
    });
  }

  _buildArchitecture() {
    const { minX, maxX, minZ, maxZ, height } = GALLERY_BOUNDS;
    const width = maxX - minX;
    const depth = maxZ - minZ;
    const centerZ = (minZ + maxZ) / 2;

    // Floor
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(width, depth), this.floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(0, 0, centerZ);
    floor.receiveShadow = true;
    this.scene.add(floor);

    // Ceiling
    const ceiling = new THREE.Mesh(new THREE.PlaneGeometry(width, depth), this.ceilingMat);
    ceiling.rotation.x = Math.PI / 2;
    ceiling.position.set(0, height, centerZ);
    this.scene.add(ceiling);

    // Architectural ceiling skylight coffers
    const skylightPositions = [
      { x: 0, z: -2.0, w: 6.2, d: 8.6 },
      { x: -7.8, z: -0.2, w: 3.0, d: 11.2 },
      { x: 7.8, z: -0.2, w: 3.0, d: 11.2 },
      { x: 0, z: 6.0, w: 6.2, d: 2.8 },
    ];
    for (const sk of skylightPositions) {
      const recess = new THREE.Mesh(
        new THREE.BoxGeometry(sk.w + 0.3, 0.14, sk.d + 0.3),
        this.ceilingMat
      );
      recess.position.set(sk.x, height - 0.06, sk.z);
      this.scene.add(recess);

      const panelMat = new THREE.MeshBasicMaterial({ color: this.theme.skylightColor });
      this.skylightMaterials.push(panelMat);
      const panel = new THREE.Mesh(new THREE.PlaneGeometry(sk.w, sk.d), panelMat);
      panel.rotation.x = Math.PI / 2;
      panel.position.set(sk.x, height - 0.132, sk.z);
      this.scene.add(panel);
    }

    // Perimeter walls (thickness 0.4)
    const wallT = 0.4;
    const addPerimeterWall = (w, d, x, z) => {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, height, d), this.wallMat);
      mesh.position.set(x, height / 2, z);
      mesh.receiveShadow = true;
      mesh.castShadow = false;
      this.scene.add(mesh);
      this.wallMeshes.push(mesh);

      // Baseboard trim
      const bbH = 0.13;
      const bb = new THREE.Mesh(
        new THREE.BoxGeometry(w + 0.03, bbH, d + 0.03),
        this.baseboardMat
      );
      bb.position.set(x, bbH / 2, z);
      this.scene.add(bb);
      this.baseboardMeshes.push(bb);
    };

    // North, South, West, East outer walls
    addPerimeterWall(width + wallT * 2, wallT, 0, minZ - wallT / 2);
    addPerimeterWall(width + wallT * 2, wallT, 0, maxZ + wallT / 2);
    addPerimeterWall(wallT, depth, minX - wallT / 2, centerZ);
    addPerimeterWall(wallT, depth, maxX + wallT / 2, centerZ);

    // Subtle entrance glass architectural doors on the South wall (purely aesthetic backdrop)
    const doorFrame = new THREE.Mesh(
      new THREE.BoxGeometry(3.4, 3.1, 0.16),
      this.trackMat
    );
    doorFrame.position.set(0, 1.55, maxZ - 0.06);
    this.scene.add(doorFrame);

    const glassMat = new THREE.MeshStandardMaterial({
      color: 0xcfdbe3,
      roughness: 0.15,
      metalness: 0.25,
      emissive: 0x3b444f,
      emissiveIntensity: 0.28,
    });
    const glassPane = new THREE.Mesh(new THREE.PlaneGeometry(3.15, 2.9), glassMat);
    glassPane.rotation.y = Math.PI;
    glassPane.position.set(0, 1.52, maxZ - 0.145);
    this.scene.add(glassPane);

    // Interior freestanding architectural partition walls
    for (const part of PARTITIONS) {
      const mesh = new THREE.Mesh(
        new THREE.BoxGeometry(part.width, part.height, part.depth),
        this.partitionMat
      );
      mesh.position.set(part.x, part.height / 2, part.z);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      this.scene.add(mesh);
      this.partitionMeshes.push(mesh);

      // Baseboard reveal
      const bb = new THREE.Mesh(
        new THREE.BoxGeometry(part.width + 0.02, 0.11, part.depth + 0.02),
        this.baseboardMat
      );
      bb.position.set(part.x, 0.055, part.z);
      this.scene.add(bb);

      // Collider
      this.colliders.push({
        minX: part.x - part.width / 2,
        maxX: part.x + part.width / 2,
        minZ: part.z - part.depth / 2,
        maxZ: part.z + part.depth / 2,
      });
    }

    // Exhibition Title Wall panel on the front (+Z) of the entrance divider
    const entrancePart = PARTITIONS[0];
    this.titleWallMat = new THREE.MeshStandardMaterial({
      roughness: 0.85,
      metalness: 0.02,
    });
    this.titleWallMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(entrancePart.width - 0.2, entrancePart.height - 0.35),
      this.titleWallMat
    );
    this.titleWallMesh.position.set(
      entrancePart.x,
      entrancePart.height / 2 + 0.04,
      entrancePart.z + entrancePart.depth / 2 + 0.008
    );
    this.scene.add(this.titleWallMesh);

    // Ceiling black track-light rails
    const rails = [
      { w: 18.4, d: 0.07, x: 0, z: -6.9 },
      { w: 0.07, d: 13.8, x: -9.4, z: 0 },
      { w: 0.07, d: 13.8, x: 9.4, z: 0 },
      { w: 0.07, d: 6.4, x: -6.1, z: -1.7 },
      { w: 0.07, d: 6.4, x: 6.1, z: -1.7 },
      { w: 0.07, d: 6.4, x: -2.9, z: -1.7 },
      { w: 0.07, d: 6.4, x: 2.9, z: -1.7 },
      { w: 5.2, d: 0.07, x: 0, z: 1.45 },
    ];
    for (const r of rails) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(r.w, 0.06, r.d), this.trackMat);
      rail.position.set(r.x, height - 0.16, r.z);
      this.scene.add(rail);
    }
  }

  _buildFurniture() {
    // Minimalist oak & cognac leather museum bench in the central atrium
    const oakMat = new THREE.MeshStandardMaterial({ color: 0x8f6b47, roughness: 0.62, metalness: 0.05 });
    const leatherMat = new THREE.MeshStandardMaterial({ color: 0x3b2f28, roughness: 0.48, metalness: 0.08 });
    const legMat = new THREE.MeshStandardMaterial({ color: 0x1d1d1f, roughness: 0.4, metalness: 0.65 });

    for (const b of BENCHES) {
      const group = new THREE.Group();
      group.position.set(b.x, 0, b.z);

      // Wood plinth base
      const base = new THREE.Mesh(new THREE.BoxGeometry(b.width, 0.08, b.depth), oakMat);
      base.position.y = b.height - 0.11;
      base.castShadow = true;
      base.receiveShadow = true;
      group.add(base);

      // Tufted cushion slab
      const cushion = new THREE.Mesh(
        new THREE.BoxGeometry(b.width - 0.08, 0.09, b.depth - 0.08),
        leatherMat
      );
      cushion.position.y = b.height - 0.025;
      cushion.castShadow = true;
      cushion.receiveShadow = true;
      group.add(cushion);

      // Sleek matte black metal legs
      for (const lx of [-b.width / 2 + 0.25, b.width / 2 - 0.25]) {
        const leg = new THREE.Mesh(new THREE.BoxGeometry(0.06, b.height - 0.15, b.depth - 0.14), legMat);
        leg.position.set(lx, (b.height - 0.15) / 2, 0);
        leg.castShadow = true;
        group.add(leg);
      }

      this.scene.add(group);
      this.colliders.push({
        minX: b.x - b.width / 2 - 0.05,
        maxX: b.x + b.width / 2 + 0.05,
        minZ: b.z - b.depth / 2 - 0.05,
        maxZ: b.z + b.depth / 2 + 0.05,
      });
    }

    // Minimalist architectural ceramic planters with olive/ficus trees in gallery corners
    const potMat = new THREE.MeshStandardMaterial({ color: 0xd9d2c5, roughness: 0.78, metalness: 0.02 });
    const soilMat = new THREE.MeshStandardMaterial({ color: 0x3b2e24, roughness: 0.95 });
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x5c4632, roughness: 0.85 });
    const leafMat = new THREE.MeshStandardMaterial({ color: 0x4b6344, roughness: 0.72 });
    const leafLightMat = new THREE.MeshStandardMaterial({ color: 0x617a57, roughness: 0.74 });

    for (const p of PLANTERS) {
      const g = new THREE.Group();
      g.position.set(p.x, 0, p.z);

      const pot = new THREE.Mesh(
        new THREE.CylinderGeometry(p.radius * 0.78, p.radius * 0.62, 0.56, 20),
        potMat
      );
      pot.position.y = 0.28;
      pot.castShadow = true;
      pot.receiveShadow = true;
      g.add(pot);

      const soil = new THREE.Mesh(new THREE.CylinderGeometry(p.radius * 0.72, p.radius * 0.72, 0.04, 18), soilMat);
      soil.position.y = 0.55;
      g.add(soil);

      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.052, 1.35, 8), trunkMat);
      trunk.position.y = 1.18;
      trunk.rotation.z = 0.05;
      trunk.castShadow = true;
      g.add(trunk);

      // Stylized sculptural foliage canopy clusters
      const clusters = [
        [0, 1.92, 0, 0.42, leafMat],
        [0.24, 1.72, 0.14, 0.28, leafLightMat],
        [-0.22, 1.78, -0.14, 0.3, leafLightMat],
        [0.12, 2.15, -0.1, 0.26, leafMat],
        [-0.14, 1.62, 0.2, 0.24, leafMat],
      ];
      for (const [cx, cy, cz, cr, mat] of clusters) {
        const foliage = new THREE.Mesh(new THREE.IcosahedronGeometry(cr, 1), mat);
        foliage.position.set(cx, cy, cz);
        foliage.scale.set(1.0, 0.82, 1.0);
        foliage.castShadow = true;
        g.add(foliage);
      }

      this.scene.add(g);
      this.colliders.push({
        minX: p.x - p.radius,
        maxX: p.x + p.radius,
        minZ: p.z - p.radius,
        maxZ: p.z + p.radius,
      });
    }
  }

  _buildAllSlots() {
    for (const def of SLOT_DEFINITIONS) {
      const slotGroup = new THREE.Group();
      slotGroup.position.set(def.x, def.y, def.z);
      slotGroup.rotation.y = def.rotY;
      this.scene.add(slotGroup);

      // Wall-wash spotlight halo decal behind/above frame
      const washMat = new THREE.MeshBasicMaterial({
        map: this.spotWashTex,
        transparent: true,
        opacity: this.theme.spotWashOpacity,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      this.spotWashMaterials.push(washMat);
      const washPlane = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 3.3), washMat);
      washPlane.position.set(0, 0.22, 0.008);
      slotGroup.add(washPlane);

      // Ceiling track spotlight fixture aimed at this frame
      const fixtureGroup = new THREE.Group();
      fixtureGroup.position.set(0, GALLERY_BOUNDS.height - def.y - 0.25, 1.48);
      const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.14, 8), this.trackMat);
      stem.position.y = 0.06;
      fixtureGroup.add(stem);
      const housing = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.065, 0.18, 12), this.trackMat);
      housing.rotation.x = Math.PI * 0.26;
      fixtureGroup.add(housing);
      const bulb = new THREE.Mesh(
        new THREE.CircleGeometry(0.048, 12),
        new THREE.MeshBasicMaterial({ color: 0xfff5db })
      );
      bulb.position.set(0, -0.07, -0.065);
      bulb.rotation.x = Math.PI * 0.76;
      fixtureGroup.add(bulb);
      slotGroup.add(fixtureGroup);

      // Frame container (resized dynamically to fit each photo's aspect ratio)
      const frameRoot = new THREE.Group();
      slotGroup.add(frameRoot);

      // Backing drop shadow plane
      const shadowPlane = new THREE.Mesh(
        new THREE.PlaneGeometry(1, 1),
        new THREE.MeshBasicMaterial({
          color: 0x000000,
          transparent: true,
          opacity: 0.24,
          depthWrite: false,
        })
      );
      shadowPlane.position.set(0.03, -0.03, 0.012);
      frameRoot.add(shadowPlane);

      // Outer 3D museum frame box
      const frameMat = new THREE.MeshStandardMaterial({
        color: FRAME_STYLES.black.color,
        roughness: FRAME_STYLES.black.roughness,
        metalness: FRAME_STYLES.black.metalness,
      });
      const outerBox = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 0.065), frameMat);
      outerBox.position.z = 0.035;
      outerBox.castShadow = true;
      outerBox.receiveShadow = true;
      frameRoot.add(outerBox);

      // Inner museum mat board
      const matBoardMat = new THREE.MeshStandardMaterial({
        color: FRAME_STYLES.black.matColor,
        roughness: 0.92,
        metalness: 0.0,
      });
      const matBoard = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), matBoardMat);
      matBoard.position.z = 0.069;
      frameRoot.add(matBoard);

      // Artwork photo canvas plane (MeshBasicMaterial tinted cleanly or bright MeshStandardMaterial so photos stay true-to-color)
      const photoMat = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        roughness: 0.36,
        metalness: 0.02,
        emissive: 0xffffff,
        emissiveIntensity: 0.16,
      });
      const photoMesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), photoMat);
      photoMesh.position.z = 0.072;
      photoMesh.userData = { slotId: def.id };
      frameRoot.add(photoMesh);

      // Subtle museum glass reflection highlight
      const glassMat = new THREE.MeshPhysicalMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0.05,
        roughness: 0.08,
        metalness: 0.1,
        depthWrite: false,
      });
      const glassPlane = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), glassMat);
      glassPlane.position.z = 0.076;
      frameRoot.add(glassPlane);

      // Subtle golden highlight outline when character is nearby or hovering
      const glowMat = new THREE.MeshBasicMaterial({
        color: 0xd4af72,
        transparent: true,
        opacity: 0,
        depthWrite: false,
      });
      const glowBorder = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), glowMat);
      glowBorder.position.z = 0.015;
      frameRoot.add(glowBorder);

      // Wall caption plaque mounted to the lower-right of the frame
      const plaqueMat = new THREE.MeshStandardMaterial({ roughness: 0.78, metalness: 0.02 });
      const plaqueMesh = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.19, 0.014), plaqueMat);
      plaqueMesh.position.set(1.2, -0.58, 0.012);
      plaqueMesh.userData = { slotId: def.id };
      slotGroup.add(plaqueMesh);

      // Empty slot placeholder (shown when Curator Mode is active for empty slots)
      const emptyMat = new THREE.MeshBasicMaterial({
        map: createEmptySlotTexture(def.index, def.label),
        transparent: true,
        opacity: 0.92,
      });
      const emptyPlane = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 1.12), emptyMat);
      emptyPlane.position.set(0, 0, 0.025);
      emptyPlane.visible = false;
      emptyPlane.userData = { slotId: def.id, isEmptyPlaceholder: true };
      slotGroup.add(emptyPlane);

      // Compute world-space outward normal for camera inspection & proximity checks
      const normal = new THREE.Vector3(0, 0, 1).applyAxisAngle(new THREE.Vector3(0, 1, 0), def.rotY);

      this.interactiveMeshes.push(photoMesh, plaqueMesh, emptyPlane);
      this.slotObjects.set(def.id, {
        def,
        normal,
        slotGroup,
        frameRoot,
        washPlane,
        outerBox,
        frameMat,
        matBoard,
        matBoardMat,
        photoMesh,
        photoMat,
        glassPlane,
        shadowPlane,
        glowBorder,
        glowMat,
        plaqueMesh,
        plaqueMat,
        emptyPlane,
        data: null,
        aspect: 1.5,
        currentW: 1.8,
        currentH: 1.2,
      });
    }
  }

  updateTitleWall(exhibition) {
    if (this.titleWallMat.map) {
      this.titleWallMat.map.dispose();
    }
    this.titleWallMat.map = createTitleWallTexture({
      title: exhibition.title,
      subtitle: exhibition.subtitle,
      curatorNote: exhibition.curatorNote,
      theme: this.theme,
    });
    this.titleWallMat.needsUpdate = true;
  }

  applyTheme(themeId, exhibition) {
    const t = GALLERY_THEMES[themeId] || GALLERY_THEMES.white;
    this.theme = t;

    this.scene.background = new THREE.Color(t.bgColor);
    this.scene.fog = new THREE.FogExp2(t.fogColor, t.fogDensity);

    this.wallMat.color.setHex(t.wallColor);
    this.partitionMat.color.setHex(t.partitionColor);
    this.ceilingMat.color.setHex(t.ceilingColor);
    this.baseboardMat.color.setHex(t.baseboardColor);
    this.floorMat.color.setHex(t.floorTint);

    this.ambientLight.intensity = t.ambientIntensity;
    this.hemiLight.intensity = t.hemiIntensity;
    this.keyLight.intensity = t.keyIntensity;

    for (const sm of this.skylightMaterials) {
      sm.color.setHex(t.skylightColor);
    }

    if (this.spotWashTex) this.spotWashTex.dispose();
    this.spotWashTex = createSpotWashTexture(t.spotWashColor);
    for (const wm of this.spotWashMaterials) {
      wm.map = this.spotWashTex;
      wm.opacity = t.spotWashOpacity;
      wm.needsUpdate = true;
    }

    if (exhibition) {
      this.updateTitleWall(exhibition);
      // Re-render all visible plaques for theme contrast
      for (const [slotId, obj] of this.slotObjects) {
        if (obj.data) {
          this._updatePlaque(obj, obj.data);
        }
      }
    }
  }

  setCuratorMode(active) {
    this.curatorMode = active;
    for (const [, obj] of this.slotObjects) {
      const hasPhoto = !!(obj.data && obj.data.imageUrl && obj.data.visible !== false);
      obj.emptyPlane.visible = active && !hasPhoto;
    }
  }

  updateExhibition(exhibition) {
    this.applyTheme(exhibition.theme || 'white', exhibition);
    for (const def of SLOT_DEFINITIONS) {
      const slotData = exhibition.slots?.[def.id] || null;
      this.updateSlot(def.id, slotData);
    }
  }

  updateSlot(slotId, slotData) {
    const obj = this.slotObjects.get(slotId);
    if (!obj) return;
    obj.data = slotData;

    const hasPhoto = !!(slotData && slotData.imageUrl && slotData.visible !== false);
    obj.frameRoot.visible = hasPhoto;
    obj.plaqueMesh.visible = hasPhoto;
    obj.washPlane.visible = hasPhoto;
    obj.emptyPlane.visible = this.curatorMode && !hasPhoto;

    if (!hasPhoto) return;

    // Update frame style
    const style = FRAME_STYLES[slotData.frameStyle] || FRAME_STYLES.black;
    obj.frameMat.color.setHex(style.color);
    obj.frameMat.roughness = style.roughness;
    obj.frameMat.metalness = style.metalness;
    obj.matBoardMat.color.setHex(style.matColor);

    // Update wall plaque
    this._updatePlaque(obj, slotData);

    // Load photo texture & adapt aspect ratio
    const url = slotData.imageUrl;
    this.textureLoader.load(
      url,
      (tex) => {
        // Ignore stale callback if slot changed while loading
        if (obj.data?.imageUrl !== url) {
          tex.dispose();
          return;
        }
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.anisotropy = 8;
        if (obj.photoMat.map) obj.photoMat.map.dispose();
        obj.photoMat.map = tex;
        obj.photoMat.emissiveMap = tex;
        obj.photoMat.emissiveIntensity = this.theme.id === 'dark' ? 0.24 : 0.14;
        obj.photoMat.needsUpdate = true;

        const img = tex.image;
        const aspect = img && img.width && img.height ? img.width / img.height : 1.5;
        this._resizeFrame(obj, aspect);
      },
      undefined,
      () => {
        // Fallback if image fails to load
        this._resizeFrame(obj, 1.5);
      }
    );
  }

  _resizeFrame(obj, aspect) {
    const clampedAspect = Math.max(0.55, Math.min(2.35, aspect));
    obj.aspect = clampedAspect;

    const maxInnerW = obj.def.maxW - 0.3;
    const maxInnerH = obj.def.maxH - 0.3;

    let photoW = maxInnerW;
    let photoH = photoW / clampedAspect;
    if (photoH > maxInnerH) {
      photoH = maxInnerH;
      photoW = photoH * clampedAspect;
    }

    const matMargin = 0.11;
    const frameBorder = 0.055;
    const matW = photoW + matMargin * 2;
    const matH = photoH + matMargin * 2;
    const outerW = matW + frameBorder * 2;
    const outerH = matH + frameBorder * 2;

    obj.currentW = outerW;
    obj.currentH = outerH;

    obj.photoMesh.scale.set(photoW, photoH, 1);
    obj.glassPlane.scale.set(photoW, photoH, 1);
    obj.matBoard.scale.set(matW, matH, 1);
    obj.outerBox.scale.set(outerW, outerH, 1);
    obj.shadowPlane.scale.set(outerW + 0.08, outerH + 0.08, 1);
    obj.glowBorder.scale.set(outerW + 0.11, outerH + 0.11, 1);

    // Position wall plaque cleanly beside the lower-right corner of the frame
    obj.plaqueMesh.position.set(outerW / 2 + 0.28, -outerH / 2 + 0.14, 0.012);
  }

  _updatePlaque(obj, slotData) {
    if (obj.plaqueMat.map) obj.plaqueMat.map.dispose();
    obj.plaqueMat.map = createPlaqueTexture({
      index: obj.def.index,
      title: slotData.title,
      date: slotData.date,
      location: slotData.location,
      theme: this.theme,
    });
    obj.plaqueMat.needsUpdate = true;
  }

  setHighlightedSlot(slotId, time = 0) {
    for (const [id, obj] of this.slotObjects) {
      if (id === slotId && obj.frameRoot.visible) {
        obj.glowMat.opacity = 0.42 + Math.sin(time * 3.2) * 0.14;
      } else {
        obj.glowMat.opacity = 0;
      }
    }
  }

  findNearestSlot(position, maxDist = 3.2) {
    let best = null;
    let bestDist = maxDist;
    for (const [, obj] of this.slotObjects) {
      if (!obj.frameRoot.visible && !this.curatorMode) continue;
      if (!obj.frameRoot.visible && !obj.emptyPlane.visible) continue;
      const dx = position.x - obj.def.x;
      const dz = position.z - obj.def.z;
      const dist = Math.hypot(dx, dz);
      // Must also be in front of the wall (positive dot with wall normal)
      const dot = dx * obj.normal.x + dz * obj.normal.z;
      if (dot > 0.2 && dist < bestDist) {
        bestDist = dist;
        best = obj;
      }
    }
    return best;
  }

  findAutoInspectSlot(position, facingYaw, cameraYaw) {
    const charDirX = Math.sin(facingYaw);
    const charDirZ = Math.cos(facingYaw);
    const camDirX = -Math.sin(cameraYaw);
    const camDirZ = -Math.cos(cameraYaw);

    let best = null;
    let bestDist = Infinity;

    for (const [, obj] of this.slotObjects) {
      if (!obj.frameRoot.visible || !obj.data?.imageUrl) continue;

      const dx = position.x - obj.def.x;
      const dz = position.z - obj.def.z;

      const frontDist = dx * obj.normal.x + dz * obj.normal.z;
      const tangentX = -obj.normal.z;
      const tangentZ = obj.normal.x;
      const lateralDist = Math.abs(dx * tangentX + dz * tangentZ);

      const maxLateral = Math.max(0.95, obj.currentW * 0.55);
      if (frontDist <= 0.3 || frontDist >= 2.15 || lateralDist >= maxLateral) continue;

      // Facing toward the wall (-normal) via either character body or camera view
      const charLookDot = -(charDirX * obj.normal.x + charDirZ * obj.normal.z);
      const camLookDot = -(camDirX * obj.normal.x + camDirZ * obj.normal.z);
      if (Math.max(charLookDot, camLookDot) < 0.25) continue;

      const dist = Math.hypot(dx, dz);
      if (dist < bestDist) {
        bestDist = dist;
        best = obj;
      }
    }
    return best;
  }

  isStillInFrontOfSlot(slotId, position) {
    const obj = this.slotObjects.get(slotId);
    if (!obj || !obj.frameRoot.visible) return false;

    const dx = position.x - obj.def.x;
    const dz = position.z - obj.def.z;
    const frontDist = dx * obj.normal.x + dz * obj.normal.z;
    const tangentX = -obj.normal.z;
    const tangentZ = obj.normal.x;
    const lateralDist = Math.abs(dx * tangentX + dz * tangentZ);

    const exitLateral = Math.max(1.3, obj.currentW * 0.72);
    return frontDist > 0.2 && frontDist < 2.48 && lateralDist < exitLateral;
  }
}
