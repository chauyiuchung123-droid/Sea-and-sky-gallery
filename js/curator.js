import { GALLERY_THEMES, FRAME_STYLES, SLOT_DEFINITIONS } from './config.js';

export class CuratorController {
  constructor({ storage, gallery, getExhibition, setExhibition, onNavigateToSlot, onToast }) {
    this.storage = storage;
    this.gallery = gallery;
    this.getExhibition = getExhibition;
    this.setExhibition = setExhibition;
    this.onNavigateToSlot = onNavigateToSlot;
    this.onToast = onToast;

    this.isOpen = false;
    this.selectedSlotId = 'slot-01';

    this.drawer = document.getElementById('curator-drawer');
    this.slotGrid = document.getElementById('curator-slot-grid');
    this.themeRow = document.getElementById('curator-theme-row');
    this.frameRow = document.getElementById('curator-frame-row');

    // Exhibition inputs
    this.exTitleInput = document.getElementById('ex-title');
    this.exSubtitleInput = document.getElementById('ex-subtitle');
    this.exNoteInput = document.getElementById('ex-note');

    // Slot inputs
    this.slotHeading = document.getElementById('slot-editor-heading');
    this.slotPreviewImg = document.getElementById('slot-preview-img');
    this.slotPreviewEmpty = document.getElementById('slot-preview-empty');
    this.slotDropzone = document.getElementById('slot-dropzone');
    this.slotFileInput = document.getElementById('slot-file-input');
    this.batchFileInput = document.getElementById('batch-file-input');
    this.importJsonInput = document.getElementById('import-json-input');

    this.slotTitleInput = document.getElementById('slot-title');
    this.slotDateInput = document.getElementById('slot-date');
    this.slotLocationInput = document.getElementById('slot-location');
    this.slotCameraInput = document.getElementById('slot-camera');
    this.slotStoryInput = document.getElementById('slot-story');
    this.swapSelect = document.getElementById('slot-swap-select');

    this._initUI();
  }

  _initUI() {
    // Close button
    document.getElementById('btn-close-curator').addEventListener('click', () => this.close());

    // Theme buttons
    this.themeRow.innerHTML = '';
    for (const theme of Object.values(GALLERY_THEMES)) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'chip-btn';
      btn.dataset.theme = theme.id;
      btn.textContent = theme.label;
      btn.addEventListener('click', () => {
        const ex = this.getExhibition();
        ex.theme = theme.id;
        this.gallery.applyTheme(theme.id, ex);
        this._refreshThemeChips();
        this._autoSave();
      });
      this.themeRow.appendChild(btn);
    }

    // Frame style buttons
    this.frameRow.innerHTML = '';
    for (const [id, style] of Object.entries(FRAME_STYLES)) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'chip-btn';
      btn.dataset.frame = id;
      btn.textContent = style.label;
      btn.addEventListener('click', () => {
        this._mutateSlot((slot) => {
          slot.frameStyle = id;
        });
        this._refreshFrameChips();
      });
      this.frameRow.appendChild(btn);
    }

    // Exhibition metadata live bindings
    const updateExMeta = () => {
      const ex = this.getExhibition();
      ex.title = this.exTitleInput.value;
      ex.subtitle = this.exSubtitleInput.value;
      ex.curatorNote = this.exNoteInput.value;
      this.gallery.updateTitleWall(ex);
      this._autoSave();
    };
    this.exTitleInput.addEventListener('input', updateExMeta);
    this.exSubtitleInput.addEventListener('input', updateExMeta);
    this.exNoteInput.addEventListener('input', updateExMeta);

    // Slot metadata live bindings
    const bindSlotInput = (el, field) => {
      el.addEventListener('input', () => {
        this._mutateSlot((slot) => {
          slot[field] = el.value;
        });
      });
    };
    bindSlotInput(this.slotTitleInput, 'title');
    bindSlotInput(this.slotDateInput, 'date');
    bindSlotInput(this.slotLocationInput, 'location');
    bindSlotInput(this.slotCameraInput, 'camera');
    bindSlotInput(this.slotStoryInput, 'story');

    // Single slot upload / dropzone
    this.slotDropzone.addEventListener('click', () => this.slotFileInput.click());
    this.slotFileInput.addEventListener('change', async (e) => {
      const file = e.target.files?.[0];
      if (file) await this.uploadToSlot(this.selectedSlotId, file);
      this.slotFileInput.value = '';
    });

    this.slotDropzone.addEventListener('dragover', (e) => {
      e.preventDefault();
      this.slotDropzone.classList.add('dragover');
    });
    this.slotDropzone.addEventListener('dragleave', () => {
      this.slotDropzone.classList.remove('dragover');
    });
    this.slotDropzone.addEventListener('drop', async (e) => {
      e.preventDefault();
      this.slotDropzone.classList.remove('dragover');
      const file = e.dataTransfer?.files?.[0];
      if (file && file.type.startsWith('image/')) {
        await this.uploadToSlot(this.selectedSlotId, file);
      }
    });

    // Batch upload button
    document.getElementById('btn-batch-upload').addEventListener('click', () => {
      this.batchFileInput.click();
    });
    this.batchFileInput.addEventListener('change', async (e) => {
      const files = Array.from(e.target.files || []).filter((f) => f.type.startsWith('image/'));
      if (files.length) await this.batchUploadFiles(files);
      this.batchFileInput.value = '';
    });

    // Walk to slot button
    document.getElementById('btn-goto-slot').addEventListener('click', () => {
      this.onNavigateToSlot(this.selectedSlotId);
    });

    // Swap slot position
    document.getElementById('btn-swap-slot').addEventListener('click', () => {
      const targetId = this.swapSelect.value;
      if (!targetId || targetId === this.selectedSlotId) return;
      const ex = this.getExhibition();
      const tmp = ex.slots[this.selectedSlotId] || null;
      ex.slots[this.selectedSlotId] = ex.slots[targetId] || null;
      ex.slots[targetId] = tmp;

      this.gallery.updateSlot(this.selectedSlotId, ex.slots[this.selectedSlotId]);
      this.gallery.updateSlot(targetId, ex.slots[targetId]);
      this.selectedSlotId = targetId;
      this.render();
      this._autoSave();
      this.onToast('已交換展位順序');
    });

    // Clear slot button
    document.getElementById('btn-clear-slot').addEventListener('click', () => {
      const ex = this.getExhibition();
      delete ex.slots[this.selectedSlotId];
      this.gallery.updateSlot(this.selectedSlotId, null);
      this.render();
      this._autoSave();
      this.onToast('已清空該展位');
    });

    // Save button
    document.getElementById('btn-save-exhibition').addEventListener('click', async () => {
      await this.storage.save(this.getExhibition());
      this.onToast(
        this.storage.hasLocalServer
          ? '已保存展覽至本機與 photos/manifest.json'
          : '已保存展覽設定至瀏覽器本機儲存'
      );
    });

    // Export JSON
    document.getElementById('btn-export-json').addEventListener('click', () => {
      const data = JSON.stringify(this.getExhibition(), null, 2);
      const blob = new Blob([data], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'lumiere-exhibition-manifest.json';
      a.click();
      URL.revokeObjectURL(url);
      this.onToast('已匯出展覽設定檔 JSON');
    });

    // Import JSON
    document.getElementById('btn-import-json').addEventListener('click', () => {
      this.importJsonInput.click();
    });
    this.importJsonInput.addEventListener('change', async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      try {
        const text = await file.text();
        const parsed = JSON.parse(text);
        if (!parsed || !parsed.slots) throw new Error('格式無效');
        this.setExhibition(parsed);
        this.gallery.updateExhibition(parsed);
        await this.storage.save(parsed);
        this.render();
        this.onToast('已成功匯入展覽設定');
      } catch {
        this.onToast('匯入失敗：請選擇有效的展覽 JSON 檔案');
      }
      this.importJsonInput.value = '';
    });

    // Reset to demo
    document.getElementById('btn-reset-demo').addEventListener('click', async () => {
      if (!window.confirm('確定要重置回預設示範展覽嗎？（本機上傳的資料夾相片不會被刪除）')) {
        return;
      }
      const fresh = await this.storage.resetToDemo();
      this.setExhibition(fresh);
      this.gallery.updateExhibition(fresh);
      this.render();
      this.onToast('已恢復為預設示範攝影展');
    });
  }

  open(slotId = null) {
    this.isOpen = true;
    if (slotId) this.selectedSlotId = slotId;
    this.drawer.classList.add('open');
    this.gallery.setCuratorMode(true);
    this.render();
  }

  close() {
    this.isOpen = false;
    this.drawer.classList.remove('open');
    this.gallery.setCuratorMode(false);
  }

  toggle() {
    if (this.isOpen) this.close();
    else this.open();
    return this.isOpen;
  }

  selectSlot(slotId) {
    this.selectedSlotId = slotId;
    this.render();
  }

  async uploadToSlot(slotId, file) {
    this.onToast('正在處理相片與讀取 EXIF 資訊…');
    try {
      const processed = await this.storage.processImageFile(file);
      const ex = this.getExhibition();
      const prev = ex.slots[slotId] || {};
      ex.slots[slotId] = {
        title: processed.title || prev.title || '無題作品',
        date: processed.date || prev.date || '',
        location: prev.location || '',
        story: prev.story || '',
        camera: processed.camera || prev.camera || '',
        frameStyle: prev.frameStyle || 'black',
        imageUrl: processed.imageUrl,
        visible: true,
      };
      this.gallery.updateSlot(slotId, ex.slots[slotId]);
      this.selectedSlotId = slotId;
      this.render();
      await this._autoSave();
      this.onToast(`已將相片掛上展位 #${slotId.replace('slot-', '')}`);
    } catch {
      this.onToast('圖片處理失敗，請確認檔案為 JPG / PNG / WebP');
    }
  }

  async batchUploadFiles(files) {
    const ex = this.getExhibition();
    const emptyIds = SLOT_DEFINITIONS.map((d) => d.id).filter((id) => !ex.slots[id]?.imageUrl);
    const allIds = SLOT_DEFINITIONS.map((d) => d.id);
    const targets = emptyIds.length >= files.length
      ? emptyIds
      : [...emptyIds, ...allIds.filter((id) => !emptyIds.includes(id))];

    let count = 0;
    this.onToast(`正在批次匯入 ${Math.min(files.length, targets.length)} 張相片…`);
    for (let i = 0; i < files.length && i < targets.length; i++) {
      const slotId = targets[i];
      try {
        const processed = await this.storage.processImageFile(files[i]);
        ex.slots[slotId] = {
          title: processed.title,
          date: processed.date,
          location: '',
          story: '',
          camera: processed.camera,
          frameStyle: 'black',
          imageUrl: processed.imageUrl,
          visible: true,
        };
        this.gallery.updateSlot(slotId, ex.slots[slotId]);
        count++;
        this.selectedSlotId = slotId;
      } catch {
        // skip bad file
      }
    }
    this.render();
    await this._autoSave();
    this.onToast(`成功掛上 ${count} 幅攝影作品！`);
  }

  _mutateSlot(fn) {
    const ex = this.getExhibition();
    if (!ex.slots[this.selectedSlotId]) {
      ex.slots[this.selectedSlotId] = {
        title: '',
        date: '',
        location: '',
        story: '',
        camera: '',
        frameStyle: 'black',
        imageUrl: '',
        visible: true,
      };
    }
    fn(ex.slots[this.selectedSlotId]);
    this.gallery.updateSlot(this.selectedSlotId, ex.slots[this.selectedSlotId]);
    this._renderSlotGrid();
    this._autoSave();
  }

  _autoSave() {
    clearTimeout(this._saveTimer);
    this._saveTimer = setTimeout(() => {
      this.storage.save(this.getExhibition());
    }, 350);
  }

  render() {
    const ex = this.getExhibition();
    this.exTitleInput.value = ex.title || '';
    this.exSubtitleInput.value = ex.subtitle || '';
    this.exNoteInput.value = ex.curatorNote || '';

    this._refreshThemeChips();
    this._renderSlotGrid();
    this._renderSlotEditor();
  }

  _refreshThemeChips() {
    const current = this.getExhibition().theme || 'white';
    for (const btn of this.themeRow.querySelectorAll('.chip-btn')) {
      btn.classList.toggle('active', btn.dataset.theme === current);
    }
  }

  _refreshFrameChips() {
    const slot = this.getExhibition().slots?.[this.selectedSlotId];
    const current = slot?.frameStyle || 'black';
    for (const btn of this.frameRow.querySelectorAll('.chip-btn')) {
      btn.classList.toggle('active', btn.dataset.frame === current);
    }
  }

  _renderSlotGrid() {
    const ex = this.getExhibition();
    this.slotGrid.innerHTML = '';
    for (const def of SLOT_DEFINITIONS) {
      const slot = ex.slots?.[def.id];
      const item = document.createElement('button');
      item.type = 'button';
      item.className = 'slot-tile' + (def.id === this.selectedSlotId ? ' active' : '');
      const hasImg = !!(slot && slot.imageUrl);

      item.innerHTML = `
        <div class="slot-tile-thumb ${hasImg ? '' : 'empty'}">
          ${hasImg ? `<img src="${slot.imageUrl}" alt="" loading="lazy" />` : `<span>+</span>`}
          <span class="slot-tile-num">${String(def.index).padStart(2, '0')}</span>
        </div>
        <div class="slot-tile-name">${hasImg ? (slot.title || '無題') : def.label}</div>
      `;
      item.addEventListener('click', () => {
        this.selectedSlotId = def.id;
        this._renderSlotGrid();
        this._renderSlotEditor();
      });
      this.slotGrid.appendChild(item);
    }
  }

  _renderSlotEditor() {
    const ex = this.getExhibition();
    const def = SLOT_DEFINITIONS.find((d) => d.id === this.selectedSlotId) || SLOT_DEFINITIONS[0];
    const slot = ex.slots?.[def.id] || null;

    this.slotHeading.textContent = `展位 #${String(def.index).padStart(2, '0')} · ${def.label}`;

    if (slot && slot.imageUrl) {
      this.slotPreviewImg.src = slot.imageUrl;
      this.slotPreviewImg.style.display = 'block';
      this.slotPreviewEmpty.style.display = 'none';
    } else {
      this.slotPreviewImg.style.display = 'none';
      this.slotPreviewEmpty.style.display = 'flex';
    }

    this.slotTitleInput.value = slot?.title || '';
    this.slotDateInput.value = slot?.date || '';
    this.slotLocationInput.value = slot?.location || '';
    this.slotCameraInput.value = slot?.camera || '';
    this.slotStoryInput.value = slot?.story || '';
    this._refreshFrameChips();

    // Populate swap dropdown
    this.swapSelect.innerHTML = '';
    for (const d of SLOT_DEFINITIONS) {
      if (d.id === def.id) continue;
      const opt = document.createElement('option');
      opt.value = d.id;
      const other = ex.slots?.[d.id];
      const otherTitle = other?.imageUrl ? `（${other.title || '無題'}）` : '（空展位）';
      opt.textContent = `#${String(d.index).padStart(2, '0')} ${d.label}${otherTitle}`;
      this.swapSelect.appendChild(opt);
    }
  }
}
