import {editMookBorder, type Border} from './token-creator.js';
import {choiceDialog, SceneWindow} from "./scene-window.js";
import {MODULE_ID} from "./settings.js";
import {defaultNameRecipe,editNameRecipe,validateNameRecipe,type NameRecipe} from './mookmaker/names.js';
import {snapSeatPosition, validateSeatLayout, type SeatLayout} from "./vehicle-seats-model.js";
import {type ArtworkLocation, listCategoryArtwork, artworkPreview, isArtworkVideo} from "./artwork-media.js";
import {artworkTree, categoryName} from "./artwork-tree.js";
import type {NativeSettingScope} from "./user-scope.js";

export type SpawnKind = "mook" | "vehicle";
export interface ArtworkCategory extends ArtworkLocation {name: string; category?: string; kind: SpawnKind; width?: number; height?: number; scale?: number; seatLayout?: SeatLayout; nameRecipe?:NameRecipe; border?:Border}

export function normalizeCategories(rows: ArtworkCategory[]): ArtworkCategory[] {
  const names = new Set<string>();
  const categories = new Map<string,string>();
  return rows.map(row => {
    const name = row.name.trim();
    const folder = row.folder.trim().replaceAll("\\", "/").replace(/^\/+|\/+$/g, "").replace(/\/\*$/, "");
    if (!name || !folder || folder.includes("*") || !["mook", "vehicle"].includes(row.kind)) throw new Error("Each artwork set needs a name, kind, and artwork folder (no wildcard needed).");
    const key = `${row.kind}:${name.toLocaleLowerCase()}`;
    if (names.has(key)) throw new Error(`Duplicate artwork set: ${name}`);
    names.add(key);
    const result: ArtworkCategory = {name, folder, kind: row.kind};
    if (row.source) result.source = row.source;
    if (row.source === "s3" && row.bucket) result.bucket = row.bucket;
    const category = categoryName(row.category);
    if (category !== "Uncategorized") {
      const id = row.kind + ":" + category.toLocaleLowerCase();
      result.category = categories.get(id) ?? category;
      categories.set(id, result.category);
    }
    if(row.kind==='mook'&&row.nameRecipe)result.nameRecipe=validateNameRecipe(row.nameRecipe);
    if (row.kind === 'mook' && row.border) result.border = structuredClone(row.border);
    if (row.kind === "vehicle") {
      for (const key of ["width", "height", "scale"] as const) {
        if (row[key] === undefined) continue;
        if (!Number.isFinite(row[key]) || row[key]! <= 0 || row[key]! > 100) throw new Error(`${name}: footprint and scale must be greater than zero and at most 100.`);
        result[key] = row[key];
      }
      if (row.seatLayout) result.seatLayout = validateSeatLayout(row.seatLayout);
    }
    return result;
  });
}

export function artworkCategories(kind?: SpawnKind): ArtworkCategory[] {
  const rows = game.settings!.get(MODULE_ID, "tokenArtworkCategories") as ArtworkCategory[];
  return rows.filter(row => !kind || row.kind === kind);
}

declare global {
  interface SettingConfig {
    "pneuma-scenetools.tokenArtworkCategories": ArtworkCategory[];
    "pneuma-scenetools.mookArtworkExpanded": string;
  }
}

class ArtworkCategoriesForm extends SceneWindow {
  protected override settingsForm = true;
  private rows: ArtworkCategory[];
  private readonly collapsed: Set<string>;
  private selected = 0;
  private previewObserver?: ResizeObserver;
  private thumbnailObserver?: IntersectionObserver;
  private artworkGeneration = 0;
  override async close(options?: {animate?: boolean}): Promise<this> {this.artworkGeneration++;this.thumbnailObserver?.disconnect();this.previewObserver?.disconnect();return super.close(options);}
  constructor(private readonly kind: SpawnKind) {
    super({});
    this.rows = structuredClone(artworkCategories(kind));
    this.collapsed = new Set(this.rows.map(row => categoryName(row.category).toLocaleLowerCase()));
    this.collapsed.delete(categoryName(this.rows[this.selected]?.category).toLocaleLowerCase());
  }
  static override DEFAULT_OPTIONS: typeof foundry.applications.api.ApplicationV2.DEFAULT_OPTIONS = {window: {title: "Token Artwork Categories", resizable: true}, position: {width: 1000, height: 620}};
  static override PARTS = {body: {template: `modules/${MODULE_ID}/templates/token-artwork.hbs`}};
  override getData() {return {};}
  protected override bindContent(html: JQuery): void {
    const root = html[0]!, list = root.querySelector<HTMLElement>(".artwork-list")!;
    const borderEnabled = root.querySelector<HTMLInputElement>('[data-border-enabled]')!;
    const borderConfig = root.querySelector<HTMLButtonElement>('[data-border-config]')!;
    const editor = root.querySelector<HTMLFieldSetElement>(".artwork-editor")!;
    const search = root.querySelector<HTMLInputElement>('[data-search]')!;
    const category = root.querySelector<HTMLSelectElement>('[data-category-select]')!;
    const create = root.querySelector<HTMLElement>('[data-new-category]')!;
    let expanded = categoryName(this.rows[this.selected]?.category);
    const field = (key: string) => root.querySelector<HTMLInputElement | HTMLSelectElement>(`[data-field="${key}"]`)!;
    const picture = root.querySelector<HTMLElement>(".vehicle-seat-image")!;
    const seatRows = root.querySelector<HTMLElement>(".vehicle-seat-rows")!;
    const previewMessage = root.querySelector<HTMLElement>('[data-preview-message]')!;
    const controls = root.querySelector<HTMLElement>('[data-seat-controls]')!;
    const slider = root.querySelector<HTMLInputElement>('[data-scale-slider]')!;
    let selectedSeat: string | undefined, previewRow: ArtworkCategory | undefined, previewLayout: SeatLayout | undefined;
    let request = 0;
    const folders = new Map<string, Promise<string[]>>();
    const generation = ++this.artworkGeneration;
    let browsing = 0;
    const waiting: (() => void)[] = [];
    const browse = async (location: ArtworkLocation): Promise<string[]> => {
      if (browsing >= 4) await new Promise<void>(resolve => waiting.push(resolve));
      else browsing++;
      try { return generation === this.artworkGeneration ? await listCategoryArtwork(location) : []; }
      finally { const next = waiting.shift(); if (next) next(); else browsing--; }
    };
    const folderFiles = (row: ArtworkLocation) => {
      const key = JSON.stringify([row.source,row.bucket,row.folder]);
      let files = folders.get(key);
      if (!files) {
        files = browse({...row}).catch(error => {folders.delete(key); throw error;});
        folders.set(key, files);
      }
      return files;
    };
    const drawSeats = () => {
      picture.querySelectorAll('.vehicle-seat-marker').forEach(node => node.remove());seatRows.replaceChildren();
      const row = previewRow, layout = previewLayout;
      if (!row || row.kind !== 'vehicle' || !layout) return;
      layout.seats.forEach((seat, index) => {
        const marker = document.createElement('button');marker.type = 'button';marker.className = 'vehicle-seat-marker';
        marker.style.left = String(seat.x * 100) + '%';marker.style.top = String(seat.y * 100) + '%';marker.textContent = String(index + 1);marker.title = seat.name;
        marker.classList.toggle('selected', selectedSeat === seat.id);
        marker.addEventListener('click', event => {event.stopPropagation();selectedSeat = seat.id;drawSeats();});picture.append(marker);
        const line = document.createElement('div');line.className = 'form-group';
        const label = document.createElement('label');label.textContent = String(index + 1);
        const input = document.createElement('input');input.value = seat.name;input.setAttribute('aria-label', 'Seat ' + (index + 1) + ' name');
        input.addEventListener('input', () => {seat.name = input.value;marker.title = input.value;row.seatLayout = layout;});
        const remove = document.createElement('button');remove.type = 'button';remove.textContent = 'Remove';
        remove.addEventListener('click', () => {layout.seats = layout.seats.filter(value => value.id !== seat.id);row.seatLayout = layout;if (selectedSeat === seat.id) selectedSeat = undefined;drawSeats();drawList();});
        line.append(label, input, remove);seatRows.append(line);
      });
    };
    const resizePreview = () => {
      if (!previewLayout) return;
      const stage = picture.parentElement!;
      const width = Math.min(stage.clientWidth, Math.max(180, stage.clientHeight) * previewLayout.imageWidth / previewLayout.imageHeight);
      picture.style.width = String(width) + 'px';picture.style.aspectRatio = String(previewLayout.imageWidth) + ' / ' + previewLayout.imageHeight;
    };
    const observer = new ResizeObserver(resizePreview);observer.observe(picture.parentElement!);
    this.previewObserver?.disconnect();this.previewObserver = observer;
    const loadPreview = async () => {
      const ticket = ++request, row = this.rows[this.selected];
      previewRow = undefined;previewLayout = undefined;selectedSeat = undefined;picture.hidden = true;picture.replaceChildren();seatRows.replaceChildren();controls.hidden = true;
      const folder = row?.folder.trim().replaceAll('\\', '/').replace(/\/+$/g, '');
      if (!row || !folder) {previewMessage.textContent = 'Choose an artwork folder to preview.';return;}
      previewMessage.textContent = 'Loading sample artwork…';
      try {
        const files = await folderFiles(row);
        if (ticket !== request) return;
        if (!files.length) throw new Error('No artwork found in this folder.');
        const image = files.includes(row.seatLayout?.image ?? '') ? row.seatLayout!.image : files[0]!;
        const texture = await loadTexture(image);
        if (ticket !== request) return;
        if (!texture || !('width' in texture) || texture.width <= 0 || texture.height <= 0) throw new Error('Cannot load the artwork preview.');
        previewRow = row;previewLayout = {image, imageWidth: texture.width, imageHeight: texture.height, seats: structuredClone(row.seatLayout?.seats ?? [])};
        const media = artworkPreview(image, 'Sample artwork');
        picture.append(media);picture.hidden = false;controls.hidden = row.kind !== 'vehicle';previewMessage.textContent = 'Sample artwork';drawSeats();resizePreview();
      } catch (error) {if (ticket === request) previewMessage.textContent = String(error);}
    };
    picture.addEventListener('click', event => {
      if (!previewRow || previewRow.kind !== 'vehicle' || !previewLayout) return;
      const bounds = picture.getBoundingClientRect();
      const point = {x: Math.max(0, Math.min(1, (event.clientX - bounds.left) / bounds.width)), y: Math.max(0, Math.min(1, (event.clientY - bounds.top) / bounds.height))};
      if (!event.shiftKey && root.querySelector<HTMLInputElement>('[name="snapSeats"]')!.checked) Object.assign(point, snapSeatPosition(point, previewLayout.seats, selectedSeat));
      const seat = previewLayout.seats.find(value => value.id === selectedSeat);
      if (seat) Object.assign(seat, point);
      else {
        if (previewLayout.seats.length >= 100) {previewMessage.textContent = 'Seat capacity reached.';return;}
        previewLayout.seats.push({id: foundry.utils.randomID(), name: previewLayout.seats.length ? 'Seat ' + (previewLayout.seats.length + 1) : 'Driver', ...point});
      }
      previewRow.seatLayout = previewLayout;drawSeats();drawList();
    });
    root.querySelector('[data-action="add-seat"]')!.addEventListener('click', () => {selectedSeat = undefined;drawSeats();previewMessage.textContent = 'Click artwork to place a new seat.';});
    const syncSlider = () => {slider.max = String(Math.max(5, Number(field('scale').value) || 1));slider.value = field('scale').value;};
    slider.addEventListener('input', () => {field('scale').value = slider.value;field('scale').dispatchEvent(new Event('input'));});
    const drawList = () => {
      this.thumbnailObserver?.disconnect();
      const thumbnails = new WeakMap<Element, () => void>();
      this.thumbnailObserver = new IntersectionObserver(entries => {
        for (const entry of entries) if (entry.isIntersecting && list.contains(entry.target)) {
          this.thumbnailObserver?.unobserve(entry.target);
          thumbnails.get(entry.target)?.();
        }
      }, {root:list, rootMargin:"80px"});
      list.replaceChildren();let count = 0;
      this.rows.map((row,index)=>({row,index})).sort((a,b)=>a.row.name.localeCompare(b.row.name,undefined,{numeric:true,sensitivity:"base"})).forEach(({row,index}) => {
        if (![categoryName(row.category),row.name,row.folder].join(" ").toLowerCase().includes(search.value.trim().toLowerCase())) return;
        count++;
        const button = document.createElement("button");button.type = "button";button.className = "artwork-entry";button.dataset.index = String(index);
        button.classList.toggle("selected", index === this.selected);button.setAttribute("aria-pressed", String(index === this.selected));
        button.dataset.artSet = categoryName(row.category);
        const title = document.createElement("strong");title.textContent = row.name || "New set";
        const label = document.createElement("span");
        label.className = "artwork-entry-label";
        label.append(title);
        button.append(label);
        if (row.folder.trim()) {
          thumbnails.set(button, () => { void folderFiles(row).then(files => {
            if (!list.contains(button)) return;
            const path = files.find(file => !isArtworkVideo(file)) ?? files[0];
            if (!path) return;
            const thumbnail = artworkPreview(path, "", true);
            if (thumbnail instanceof HTMLVideoElement) {
              thumbnail.autoplay = false;
              thumbnail.preload = "metadata";
            }
            thumbnail.className = "artwork-entry-thumbnail";
            thumbnail.setAttribute("aria-hidden", "true");
            thumbnail.addEventListener("error", () => thumbnail.remove(), {once: true});
            button.prepend(thumbnail);
          }).catch(() => { /* The category remains selectable when browsing fails. */ }); });
          this.thumbnailObserver!.observe(button);
        }
        if(row.kind === "vehicle") {
          const summary = document.createElement("small");summary.textContent = `Vehicle · ${row.width ?? 2} × ${row.height ?? 3} · ${row.seatLayout?.seats.length ?? 0} seats`;
          label.append(summary);
        }
        button.title = row.folder;button.addEventListener("click", () => {this.selected = index;refresh();});list.append(button);
      });
      // Reveal search matches without losing the editor's manually collapsed categories.
      const folds = search.value.trim() ? new Set<string>() : this.collapsed;
      artworkTree(list,expanded,name=>{expanded=name;},folds);
      root.querySelector('[data-count]')!.textContent = `${count} of ${this.rows.length} artwork sets`;
      if (!count) {const empty = document.createElement("p");empty.textContent = "No matching artwork sets.";list.append(empty);}
    };
    const refresh = () => {
      const row = this.rows[this.selected];editor.disabled = !row;editor.hidden = !row;
      root.querySelector<HTMLElement>('[data-empty]')!.hidden = !!row;
      root.querySelector<HTMLButtonElement>('[data-action="remove"]')!.disabled = !row;
      if (row) {
        expanded = categoryName(row.category);
        const names = [...new Set(this.rows.map(set => categoryName(set.category)))].filter(name => name !== "Uncategorized");
        names.sort((a,b)=>a.localeCompare(b,undefined,{numeric:true,sensitivity:"base"}));
        category.replaceChildren(new Option("Uncategorized","Uncategorized"), ...names.map(name=>new Option(name,name)), new Option("+ New category…",""));
        category.value = expanded;
        create.hidden = true;
        field("category").value = "";
        for (const key of ["name", "folder"] as const) field(key).value = row[key];
        for (const key of ["width", "height", "scale"] as const) field(key).value = String(row[key] ?? (key === "width" ? 2 : key === "height" ? 3 : 1));
        root.querySelector<HTMLElement>(".artwork-vehicle")!.hidden = row.kind !== "vehicle";
        root.querySelector<HTMLElement>('[data-border-override]')!.hidden = row.kind !== 'mook';
        borderEnabled.checked = !!row.border;
        borderConfig.disabled = !row.border;
        root.querySelector<HTMLElement>('[data-name-override]')!.hidden=row.kind!=='mook';
        root.querySelector<HTMLInputElement>('[data-name-enabled]')!.checked=!!row.nameRecipe;
        root.querySelector<HTMLButtonElement>('[data-name-config]')!.disabled=!row.nameRecipe;
        syncSlider();
      }
      drawList();void loadPreview();
    };
    category.addEventListener("change", () => {
      create.hidden = !!category.value;
      field("category").value = category.value;
      field("category").dispatchEvent(new Event("input"));
      if (!create.hidden) field("category").focus();
    });
    root.querySelectorAll<HTMLInputElement | HTMLSelectElement>('[data-field]').forEach(input => input.addEventListener("input", () => {
      const row = this.rows[this.selected];if (!row) return;
      const key = input.dataset.field!;
      if (["width", "height", "scale"].includes(key)) Object.assign(row, {[key]: Number(input.value)});
      else Object.assign(row, {[key]: input.value});
      if (key === "category") {
        expanded = categoryName(row.category);
        this.collapsed.delete(expanded.toLocaleLowerCase());
        search.value = "";
      }
      root.querySelector<HTMLElement>(".artwork-vehicle")!.hidden = row.kind !== "vehicle";drawList();
      if (key === "scale") syncSlider();
      if (key === "folder") void loadPreview();
    }));
    root.querySelector('[data-name-enabled]')!.addEventListener('change',event=>{
      const row=this.rows[this.selected];if(!row)return;
      if((event.target as HTMLInputElement).checked)row.nameRecipe=defaultNameRecipe();else delete row.nameRecipe;
      root.querySelector<HTMLButtonElement>('[data-name-config]')!.disabled=!row.nameRecipe;
    });
    root.querySelector('[data-name-config]')!.addEventListener('click',async()=>{
      const row=this.rows[this.selected];if(!row?.nameRecipe)return;
      try {const recipe=await editNameRecipe(row.nameRecipe,`${row.name} — Name RollTables`);if(recipe&&this.rows.includes(row)&&row.nameRecipe)row.nameRecipe=recipe;}
      catch(error){root.querySelector('[role=alert]')!.textContent=String(error);}
    });
    borderEnabled.addEventListener('change', () => {
      const row = this.rows[this.selected];
      if (row?.kind !== 'mook') return;
      if (borderEnabled.checked) {
        const preferred = game.settings!.get(MODULE_ID,'tokenCreatorRing');
        const frame = game.settings!.get(MODULE_ID,'tokenFrames')?.find(entry => 'frame:'+entry.path === preferred);
        row.border = {
          shape:frame ? 'custom' : preferred === 'hex' || preferred === 'square' || preferred === 'round' ? preferred : 'tech',
          frame:frame?.path ?? '', color:game.settings!.get(MODULE_ID,'tokenCreatorColor') || '#e24935',
          resolution:Number(game.settings!.get(MODULE_ID,'tokenCreatorSize')) || 512,
          background:'#20242a', transparent:true, tint:'#ffffff', strength:0,
          x:0, y:0, zoom:100, angle:0, replace:false, padding:3, radius:.87,
        };
      } else delete row.border;
      borderConfig.disabled = !row.border;
    });
    borderConfig.addEventListener('click', async () => {
      const row = this.rows[this.selected];
      const border = row?.border;
      if (!row || !border) return;
      const alert = root.querySelector<HTMLElement>('[role=alert]')!;
      alert.textContent = '';
      borderConfig.disabled = true;
      const files = row.folder.trim() ? folderFiles(row) : Promise.resolve([]);
      const sample = files.then(paths => paths.find(path => !isArtworkVideo(path))).catch(() => undefined);
      try {
        await editMookBorder({name:row.name, sample, border, apply:next => {
          if (this.rows.includes(row) && row.border === border) row.border = next;
        }});
      } catch (error) {
        alert.textContent = 'Cannot open token border editor. ' + String(error);
        ui.notifications?.error(alert.textContent);
      } finally {
        borderConfig.disabled = !this.rows[this.selected]?.border;
      }
    });
    search.addEventListener("input", drawList);
    root.querySelector('[data-action="add"]')!.addEventListener("click", () => {
      this.collapsed.delete(expanded.toLocaleLowerCase());
      this.rows.push({kind: this.kind, name: "", folder: "", category: expanded});this.selected = this.rows.length - 1;search.value = "";refresh();field("name").focus();
    });
    root.querySelector('[data-action="remove"]')!.addEventListener("click", () => {
      this.rows.splice(this.selected, 1);this.selected = Math.max(0, Math.min(this.selected, this.rows.length - 1));refresh();
    });
    root.querySelector('[data-action="browse"]')!.addEventListener("click", () => {
      const row = this.rows[this.selected];if (!row) return;
      void import("./artwork-folder-picker.js").then(({ArtworkFolderPickerClass}) => {
        const picker = new (ArtworkFolderPickerClass())({type: "folder", current: row.folder,
          ...(row.source ? {activeSource:row.source} : {}), callback: path => {
            row.folder = path;
            row.source = picker.activeSource;
            row.bucket = row.source === "s3" ? picker.sources.s3?.bucket : undefined;
            refresh();
          }});
        void picker.render(true);
      }).catch(error => {root.querySelector('[role="alert"]')!.textContent = String(error);});
    });
    refresh();
  }
  protected override async saveForm(): Promise<void> {
    const message = this.element.querySelector<HTMLElement>('[role="alert"]')!;
    const workspace = this.element.querySelector<HTMLElement>(".artwork-workspace")!;
    const remove = this.element.querySelector<HTMLButtonElement>('[data-action="remove"]')!;
    message.textContent = "";
    workspace.inert = true;
    remove.disabled = true;
    try {
      if (!game.user?.isGM) throw new Error("Only GMs can configure artwork sets.");
      const updated = normalizeCategories(this.rows);
      // Read the other dialog's latest saved rows, not the snapshot from when this dialog opened.
      const other = artworkCategories().filter(row => row.kind !== this.kind);
      const next = [...other, ...updated];
      await game.settings!.set(MODULE_ID, "tokenArtworkCategories", next);
      if (JSON.stringify(artworkCategories()) !== JSON.stringify(next)) {
        throw new Error("Foundry did not confirm the saved artwork sets. Your edits are still open.");
      }
      ui.notifications?.info?.(this.kind === "mook" ? "Mook artwork saved." : "Vehicle artwork saved.");
      await this.close();
    } catch (error) {
      message.textContent = error instanceof Error ? error.message : String(error);
      ui.notifications?.error(message.textContent);
    } finally {
      workspace.inert = false;
      remove.disabled = !this.rows.length;
    }
  }
}

class MookArtworkForm extends ArtworkCategoriesForm {
  constructor() {super("mook");}
  static override DEFAULT_OPTIONS: typeof foundry.applications.api.ApplicationV2.DEFAULT_OPTIONS = {window: {title: "Mook Artwork"}};
}

class VehicleArtworkForm extends ArtworkCategoriesForm {
  constructor() {super("vehicle");}
  static override DEFAULT_OPTIONS: typeof foundry.applications.api.ApplicationV2.DEFAULT_OPTIONS = {window: {title: "Vehicle Artwork"}};
}

export function registerArtworkSettings(): void {
  game.settings!.register(MODULE_ID, "tokenArtworkCategories", {scope: "world", config: false, type: Array, default: []});
  game.settings!.register(MODULE_ID, "mookArtworkExpanded", {scope: "user" as NativeSettingScope, config: false, type: String, default: ""});
  game.settings!.registerMenu(MODULE_ID, "mookArtworkMenu", {name: "Mook Artwork", label: "Configure Mook Artwork", hint: "Group artwork sets into categories and configure folders and previews.", icon: "fas fa-images", type: MookArtworkForm, restricted: true});
  game.settings!.registerMenu(MODULE_ID, "vehicleArtworkMenu", {name: "Vehicle Artwork", label: "Configure Vehicle Artwork", hint: "Manage vehicle artwork, footprints, scale, and seat positions.", icon: "fas fa-car", type: VehicleArtworkForm, restricted: true});
}

export function chooseArtworkCategory(kind: SpawnKind, rows: ArtworkCategory[]): Promise<ArtworkCategory | null> {
  const escape = (value: string) => value.replace(/[&<>"']/g, char => ({"&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;"})[char]!);
  return new Promise(resolve => {
    choiceDialog({title: kind === "mook" ? "What kind of Mook is this?" : "What kind of vehicle is this?",
      content: `<form><div class="form-group"><label>Artwork set</label><select name="category">${rows.map((row, i) => `<option value="${i}">${escape(row.name)}</option>`).join("")}</select></div></form>`,
      buttons: {spawn: {label: "Spawn", callback: html => resolve(rows[Number((html as JQuery).find('[name="category"]').val())] ?? null)}, cancel: {label: "Cancel", callback: () => resolve(null)}},
      default: "spawn", close: () => resolve(null),
    }).render(true);
  });
}
