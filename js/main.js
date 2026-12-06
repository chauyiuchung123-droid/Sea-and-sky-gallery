import * as THREE from '../vendor/three.module.min.js';
import { SLOT_DEFINITIONS } from './config.js';
import { GalleryScene } from './gallery.js';
import { GalleryCharacter } from './character.js';
import { GalleryCamera } from './camera.js';
import { ExhibitionStorage } from './storage.js';
import { GalleryAudio } from './audio.js';
import { CuratorController } from './curator.js';
import { GalleryControls, GalleryMinimap } from './controls.js';

class LumiereGalleryApp {
  constructor() {
    this.exhibition = null;
    this.inspectedSlotId = null;
    this.inspectSource = null; // 'auto' | 'manual' | null
    this.autoInspectEnabled = true;
    this._autoDwellSlotId = null;
    this._autoDwellTime = 0;
    this._dismissedAutoSlotId = null;
    this.nearestSlot = null;
    this.clock = new THREE.Clock();

    this.canvas = document.getElementById('gallery-canvas');
    this.toastEl = document.getElementById('toast');
    this.promptBtn = document.getElementById('proximity-prompt');
    this.promptTitle = document.getElementById('proximity-title');
    this.lightbox = document.getElementById('lightbox');

    this._initRenderer();
    this._initCore();
    this._initHUD();
    this._initLightbox();
    this._initGlobalDragDrop();
    this._start();
  }

  _initRenderer() {
    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.04;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(56, window.innerWidth / window.innerHeight, 0.1, 60);

    window.addEventListener('resize', () => {
      this.camera.aspect = window.innerWidth / window.innerHeight;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(window.innerWidth, window.innerHeight);
    });
  }

  _initCore() {
    this.storage = new ExhibitionStorage();
    this.gallery = new GalleryScene(this.scene);
    this.character = new GalleryCharacter(this.scene, this.gallery.colliders);
    this.galleryCamera = new GalleryCamera(this.camera, this.character);
    this.audio = new GalleryAudio();

    this.character.onFootstep = (isFast) => {
      this.audio.playFootstep(isFast);
    };

    this.curator = new CuratorController({
      storage: this.storage,
      gallery: this.gallery,
      getExhibition: () => this.exhibition,
      setExhibition: (ex) => {
        this.exhibition = ex;
        this._syncHeaderTitle();
      },
      onNavigateToSlot: (slotId) => this.walkToSlot(slotId),
      onToast: (msg) => this.showToast(msg),
    });

    this.controls = new GalleryControls({
      domElement: this.canvas,
      camera: this.camera,
      galleryCamera: this.galleryCamera,
      gallery: this.gallery,
      character: this.character,
      onInspectSlot: (slotId) => this.handleSlotClick(slotId),
      isUiBlocking: () => this.inspectSource === 'manual',
    });

    const minimapCanvas = document.getElementById('minimap-canvas');
    this.minimap = new GalleryMinimap(minimapCanvas, (slotId) => {
      this.walkToSlot(slotId);
    });
  }

  _initHUD() {
    this.hudTitleEl = document.getElementById('hud-ex-title');
    this.btnAutoInspect = document.getElementById('btn-auto-inspect');
    this.btnCamera = document.getElementById('btn-camera-mode');
    this.btnAudio = document.getElementById('btn-audio');
    this.btnJoystick = document.getElementById('btn-joystick');
    this.btnCurator = document.getElementById('btn-curator');
    this.btnMinimap = document.getElementById('btn-minimap');
    this.minimapWrap = document.getElementById('minimap-wrap');

    this.btnAutoInspect.addEventListener('click', () => {
      this.autoInspectEnabled = !this.autoInspectEnabled;
      this.btnAutoInspect.classList.toggle('active', this.autoInspectEnabled);
      if (!this.autoInspectEnabled && this.inspectSource === 'auto') {
        this.closeLightbox(false);
      }
      this.showToast(
        this.autoInspectEnabled
          ? '已開啟靠近畫作自動放大功能'
          : '已關閉自動放大（仍可點擊或按 E 查看）'
      );
    });

    this.btnCamera.addEventListener('click', () => {
      const mode = this.galleryCamera.toggleMode();
      this.btnCamera.querySelector('.btn-label').textContent =
        mode === 'first' ? '第一人稱' : '第三人稱';
      this.btnCamera.classList.toggle('active', mode === 'first');
      this.showToast(mode === 'first' ? '已切換為第一人稱視角' : '已切換為第三人稱人物視角');
    });

    this.btnAudio.addEventListener('click', () => {
      const on = this.audio.toggle();
      this.btnAudio.classList.toggle('active', on);
      this.btnAudio.querySelector('.btn-label').textContent = on ? '音效開啟' : '氛圍音效';
      this.showToast(on ? '已開啟藝廊氛圍音樂與腳步聲' : '已靜音');
    });

    this.btnJoystick.addEventListener('click', () => {
      const visible = this.controls.toggleJoystickVisible();
      this.btnJoystick.classList.toggle('active', visible);
    });

    this.btnCurator.addEventListener('click', () => {
      const open = this.curator.toggle();
      this.btnCurator.classList.toggle('active', open);
    });

    this.btnMinimap.addEventListener('click', () => {
      this.minimapWrap.classList.toggle('hidden');
      this.btnMinimap.classList.toggle('active', !this.minimapWrap.classList.contains('hidden'));
    });

    this.promptBtn.addEventListener('click', () => {
      if (this.nearestSlot) {
        this.handleSlotClick(this.nearestSlot.def.id);
      }
    });

    // Global keyboard shortcuts
    window.addEventListener('keydown', (e) => {
      if (
        e.target &&
        (e.target.tagName === 'INPUT' ||
          e.target.tagName === 'TEXTAREA' ||
          e.target.tagName === 'SELECT')
      ) {
        if (e.code === 'Escape') e.target.blur();
        return;
      }

      if (e.code === 'Escape') {
        if (this.inspectedSlotId) this.closeLightbox(true);
        else if (this.curator.isOpen) {
          this.curator.close();
          this.btnCurator.classList.remove('active');
        }
      } else if (e.code === 'KeyF' && this.inspectSource !== 'manual') {
        this.btnAutoInspect.click();
      } else if (e.code === 'KeyV' && !this.inspectedSlotId) {
        this.btnCamera.click();
      } else if (e.code === 'KeyC' && !this.inspectedSlotId && !this.isPublicMode) {
        this.btnCurator.click();
      } else if (e.code === 'KeyM' && !this.inspectedSlotId) {
        this.btnMinimap.click();
      } else if (e.code === 'KeyB' && !this.inspectedSlotId) {
        this.btnAudio.click();
      } else if ((e.code === 'KeyE' || e.code === 'Space') && !this.inspectedSlotId && this.nearestSlot) {
        e.preventDefault();
        this.handleSlotClick(this.nearestSlot.def.id);
      } else if (this.inspectSource === 'manual' && e.code === 'ArrowRight') {
        this._navigateLightbox(1);
      } else if (this.inspectSource === 'manual' && e.code === 'ArrowLeft') {
        this._navigateLightbox(-1);
      }
    });

    // Dismissible hint bar
    document.getElementById('btn-dismiss-hint')?.addEventListener('click', () => {
      document.getElementById('controls-hint')?.classList.add('hidden');
    });
  }

  _initLightbox() {
    this.lbImg = document.getElementById('lb-img');
    this.lbFrame = document.getElementById('lb-frame');
    this.lbImgWrap = document.getElementById('lb-img-wrap');
    this.lbIndex = document.getElementById('lb-index');
    this.lbTitle = document.getElementById('lb-title');
    this.lbMeta = document.getElementById('lb-meta');
    this.lbStory = document.getElementById('lb-story');
    this.lbCamera = document.getElementById('lb-camera');

    document.getElementById('lb-close').addEventListener('click', () => this.closeLightbox(true));
    this.lightbox.addEventListener('click', (e) => {
      if (e.target === this.lightbox || e.target.classList.contains('lightbox-card')) {
        this.closeLightbox(true);
      }
    });

    document.getElementById('lb-prev').addEventListener('click', () => this._navigateLightbox(-1));
    document.getElementById('lb-next').addEventListener('click', () => this._navigateLightbox(1));

    // Click image to toggle 1.7x zoom
    this.lbImg.addEventListener('click', () => {
      this.lbImgWrap.classList.toggle('zoomed');
    });

    document.getElementById('lb-edit-btn').addEventListener('click', () => {
      const slotId = this.inspectedSlotId;
      this.closeLightbox();
      this.curator.open(slotId);
      this.btnCurator.classList.add('active');
    });
  }

  _initGlobalDragDrop() {
    const overlay = document.getElementById('global-drop-overlay');
    let dragCounter = 0;

    window.addEventListener('dragenter', (e) => {
      if (this.isPublicMode) return;
      if (!e.dataTransfer?.types?.includes('Files')) return;
      e.preventDefault();
      dragCounter++;
      overlay.classList.add('visible');
    });

    window.addEventListener('dragover', (e) => {
      if (!e.dataTransfer?.types?.includes('Files')) return;
      e.preventDefault();
    });

    window.addEventListener('dragleave', () => {
      dragCounter = Math.max(0, dragCounter - 1);
      if (dragCounter === 0) overlay.classList.remove('visible');
    });

    window.addEventListener('drop', async (e) => {
      if (this.isPublicMode) return;
      e.preventDefault();
      dragCounter = 0;
      overlay.classList.remove('visible');

      // Ignore if dropped directly inside curator dropzone
      if (e.target?.closest?.('#slot-dropzone')) return;

      const files = Array.from(e.dataTransfer?.files || []).filter((f) =>
        f.type.startsWith('image/')
      );
      if (files.length === 0) return;

      if (files.length === 1 && this.curator.isOpen) {
        await this.curator.uploadToSlot(this.curator.selectedSlotId, files[0]);
      } else {
        await this.curator.batchUploadFiles(files);
        if (!this.curator.isOpen) {
          this.curator.open(this.curator.selectedSlotId);
          this.btnCurator.classList.add('active');
        }
      }
    });
  }

  async _start() {
    this.exhibition = await this.storage.load();
    const forceCurator = new URLSearchParams(window.location.search).get('curator') === '1';
    this.isPublicMode = !this.storage.hasLocalServer && !forceCurator;
    document.body.classList.toggle('public-mode', this.isPublicMode);

    this.gallery.updateExhibition(this.exhibition);
    this._syncHeaderTitle();
    this.curator.render();

    // Re-render 3D title wall & plaques once editorial webfonts finish loading
    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(() => {
        if (!this.exhibition) return;
        this.gallery.updateTitleWall(this.exhibition);
        for (const [, obj] of this.gallery.slotObjects) {
          if (obj.data) this.gallery._updatePlaque(obj, obj.data);
        }
      });
    }

    // Hide loading curtain smoothly
    const loader = document.getElementById('loading-screen');
    if (loader) {
      loader.classList.add('fade-out');
      setTimeout(() => loader.remove(), 600);
    }

    this._animate();
  }

  _syncHeaderTitle() {
    if (this.exhibition) {
      const title = this.exhibition.title || 'LUMIÈRE';
      if (this.hudTitleEl) this.hudTitleEl.textContent = title;
      document.title = `${title} · 3D 攝影藝廊`;
    }
  }

  handleSlotClick(slotId) {
    const slotObj = this.gallery.slotObjects.get(slotId);
    if (!slotObj) return;

    const hasPhoto = !!(slotObj.data && slotObj.data.imageUrl);
    if (this.curator.isOpen) {
      this.curator.selectSlot(slotId);
      if (!hasPhoto) {
        this.showToast(`已選取空展位 #${String(slotObj.def.index).padStart(2, '0')}，請在右側上傳相片`);
        return;
      }
    }

    if (!hasPhoto) return;
    this.openLightbox(slotId, 'manual');
  }

  openLightbox(slotId, source = 'manual') {
    const slotObj = this.gallery.slotObjects.get(slotId);
    if (!slotObj || !slotObj.data?.imageUrl) return;

    this.inspectedSlotId = slotId;
    this.inspectSource = source;
    const data = slotObj.data;

    this.galleryCamera.focusOnSlot(slotObj);
    this.audio.playChime();

    this.lbImgWrap.classList.remove('zoomed');
    this.lbImg.src = data.imageUrl;
    if (this.lbFrame) {
      this.lbFrame.className = `lb-frame frame-${data.frameStyle || 'black'}`;
    }
    this.lightbox.classList.toggle('theme-dark', (this.exhibition?.theme || 'white') === 'dark');
    this.lbIndex.textContent = `NO. ${String(slotObj.def.index).padStart(2, '0')} · ${slotObj.def.label}`;
    this.lbTitle.textContent = data.title || '無題作品';

    const metaParts = [data.date, data.location].filter(Boolean);
    this.lbMeta.textContent = metaParts.join('  ·  ') || '個人攝影作品';

    if (data.story) {
      this.lbStory.textContent = data.story;
      this.lbStory.style.display = 'block';
      this.lbStory.classList.remove('muted');
    } else if (this.isPublicMode) {
      this.lbStory.textContent = '';
      this.lbStory.style.display = 'none';
    } else {
      this.lbStory.textContent = '這幅作品尚未撰寫拍攝故事，可點下方按鈕於策展模式中編輯。';
      this.lbStory.style.display = 'block';
      this.lbStory.classList.add('muted');
    }

    if (data.camera) {
      this.lbCamera.textContent = data.camera;
      this.lbCamera.style.display = 'inline-flex';
    } else {
      this.lbCamera.style.display = 'none';
    }

    this.lightbox.classList.toggle('auto-mode', source === 'auto');
    this.lightbox.classList.add('open');
  }

  closeLightbox(dismissAuto = false) {
    if (dismissAuto && this.inspectSource === 'auto' && this.inspectedSlotId) {
      this._dismissedAutoSlotId = this.inspectedSlotId;
    }
    this.inspectedSlotId = null;
    this.inspectSource = null;
    this._autoDwellSlotId = null;
    this._autoDwellTime = 0;
    this.lightbox.classList.remove('open', 'auto-mode');
    this.galleryCamera.clearFocus();
  }

  _navigateLightbox(step) {
    const filledIds = SLOT_DEFINITIONS.map((d) => d.id).filter(
      (id) => this.exhibition?.slots?.[id]?.imageUrl
    );
    if (filledIds.length <= 1) return;
    const idx = filledIds.indexOf(this.inspectedSlotId);
    const nextIdx = (idx + step + filledIds.length) % filledIds.length;
    const nextId = filledIds[nextIdx];
    const slotObj = this.gallery.slotObjects.get(nextId);
    if (slotObj) {
      const lookYaw = this.character.teleportToSlot(slotObj);
      this.galleryCamera.alignBehindCharacter(lookYaw);
    }
    this.openLightbox(nextId);
  }

  walkToSlot(slotId) {
    const slotObj = this.gallery.slotObjects.get(slotId);
    if (!slotObj) return;
    if (this.inspectedSlotId) this.closeLightbox(false);
    const lookYaw = this.character.teleportToSlot(slotObj);
    this.galleryCamera.alignBehindCharacter(lookYaw);
    this.audio.playChime();
    this.showToast(`已移動至展位 #${String(slotObj.def.index).padStart(2, '0')}（${slotObj.def.label}）`);
  }

  showToast(message) {
    if (!this.toastEl) return;
    this.toastEl.textContent = message;
    this.toastEl.classList.add('show');
    clearTimeout(this._toastTimer);
    this._toastTimer = setTimeout(() => {
      this.toastEl.classList.remove('show');
    }, 2800);
  }

  _animate() {
    requestAnimationFrame(() => this._animate());

    const dt = Math.min(0.05, this.clock.getDelta());
    const elapsed = this.clock.elapsedTime;

    const moveInput = this.controls.getMoveInput();
    this.character.update(
      dt,
      moveInput,
      this.galleryCamera.yaw,
      this.galleryCamera.mode === 'first'
    );
    this.galleryCamera.update(dt);

    // Clear dismissed auto-inspect lock once character steps away from that slot
    if (
      this._dismissedAutoSlotId &&
      !this.gallery.isStillInFrontOfSlot(this._dismissedAutoSlotId, this.character.position)
    ) {
      this._dismissedAutoSlotId = null;
    }

    // Auto-close when walking away from an auto-opened artwork
    if (this.inspectedSlotId && this.inspectSource === 'auto') {
      if (
        this.curator.isOpen ||
        !this.autoInspectEnabled ||
        !this.gallery.isStillInFrontOfSlot(this.inspectedSlotId, this.character.position)
      ) {
        this.closeLightbox(false);
      }
    }

    // Detect nearest visible artwork in front of character & trigger automatic close-up view
    if (!this.inspectedSlotId) {
      this.nearestSlot = this.gallery.findNearestSlot(this.character.position, 3.25);
      const nearestId = this.nearestSlot ? this.nearestSlot.def.id : null;
      this.gallery.setHighlightedSlot(nearestId, elapsed);

      if (this.nearestSlot && this.nearestSlot.data?.imageUrl) {
        this.promptTitle.textContent = this.nearestSlot.data.title || '查看作品';
        this.promptBtn.classList.add('visible');
      } else {
        this.promptBtn.classList.remove('visible');
      }

      if (this.autoInspectEnabled && !this.curator.isOpen) {
        const autoSlot = this.gallery.findAutoInspectSlot(
          this.character.position,
          this.character.facingYaw,
          this.galleryCamera.yaw
        );
        if (autoSlot && autoSlot.def.id !== this._dismissedAutoSlotId) {
          if (this._autoDwellSlotId === autoSlot.def.id) {
            this._autoDwellTime += dt;
            if (this._autoDwellTime >= 0.22) {
              this.openLightbox(autoSlot.def.id, 'auto');
            }
          } else {
            this._autoDwellSlotId = autoSlot.def.id;
            this._autoDwellTime = 0;
          }
        } else {
          this._autoDwellSlotId = null;
          this._autoDwellTime = 0;
        }
      }
    } else {
      this.promptBtn.classList.remove('visible');
    }

    // Render interactive floorplan minimap
    if (this.exhibition && !this.minimapWrap.classList.contains('hidden')) {
      this.minimap.render(
        this.character,
        this.galleryCamera.yaw,
        this.exhibition,
        this.nearestSlot?.def.id || null
      );
    }

    this.renderer.render(this.scene, this.camera);
  }
}

window.addEventListener('DOMContentLoaded', () => {
  window.__lumiereApp = new LumiereGalleryApp();
});
