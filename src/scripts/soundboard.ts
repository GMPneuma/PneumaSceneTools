import type {NativeSettingScope} from "./user-scope.js";
import {SceneWindow} from "./scene-window.js";
import {loadSceneTemplates, renderSceneTemplate} from './scene-templates.js';

declare module "fvtt-types/configuration" {
  namespace Hooks {
    interface HookConfig { pvtRenderDockButtons: (host: HTMLElement) => void }
  }
}

const MODULE = 'pneuma-scenetools';
// New writes belong to Scene Tools. Read existing Visual Tools metadata in place.
function soundboardFlag(flags:object,key:string):unknown {
  return foundry.utils.getProperty(flags,MODULE+'.'+key) ?? foundry.utils.getProperty(flags,'pneuma-visualtools.'+key);
}
declare global {interface SettingConfig {'pneuma-scenetools.soundboardEnabled':boolean}}
export function registerSoundboard():void {
  game.settings!.register(MODULE,'soundboardEnabled',{name:'Enable Soundboard',hint:'Show the Soundboard in the Playlists sidebar. GMs can also open it from the Visual Tools bottom dock, Token Controls or with Alt+Shift+S by default. Reload to apply.',scope:"user" as NativeSettingScope,config:true,type:Boolean,requiresReload:true,
    default:true});
  Hooks.once('setup', () => { registerSoundboardOnce();
    if(game.user?.isGM && game.settings!.get(MODULE,'soundboardEnabled')) registerAudioTools(); });
}
const ONCE_FLAG = MODULE + '.soundboardOnce';
const pendingSoundboardTracks = new Set<PlaylistSound>();
function isOneShot(track: PlaylistSound): boolean { return soundboardFlag(track.flags,'soundboardOnce') === true; }
export async function playSoundboardOnce(track: PlaylistSound): Promise<void> {
  if (!game.user?.isGM || track.parent?.mode !== CONST.PLAYLIST_MODES.DISABLED) return;
  const flag = `flags.${ONCE_FLAG}`;
  const stop = {playing: false, pausedTime: 0.0001, [flag]: true};
  const start = {playing: true, pausedTime: null, [flag]: true};
  if (track.playing) await track.update(stop);
  await track.update(start);
}
/** Apply the shared playback marker to each client's runtime Sound, preserving Repeat. */
export function registerSoundboardOnce(): void {
  const watched = new WeakSet<foundry.audio.Sound>();
  const soundClass = CONFIG.PlaylistSound.documentClass;
  const nativeSync = soundClass.prototype.sync;
  soundClass.prototype.sync = function (): void {
    nativeSync.call(this);
    const sound = this.sound;
    if (!sound) return;
    if (!watched.has(sound)) {
      watched.add(sound);
      sound.addEventListener('play', () => {if (isOneShot(this)) sound.loop = false;});
    }
    if (sound.playing && isOneShot(this)) sound.loop = false;
  };
  const clearForNativePlay = (change: Record<string, unknown>): void => {
    const flag = `flags.${ONCE_FLAG}`;
    const marked = change[flag] === true || foundry.utils.getProperty(change, flag) === true;
    if (change.playing === true && !marked) change[flag] = false;
  };
  Hooks.on('preUpdatePlaylistSound', (_track: PlaylistSound, change: Record<string, unknown>, options?: {sceneToolsSeek?: boolean}) => {
    if (!options?.sceneToolsSeek) clearForNativePlay(change);
  });
  Hooks.on('preUpdatePlaylist', (_playlist: Playlist, change: Record<string, unknown>) => {
    if (Array.isArray(change.sounds)) for (const sound of change.sounds) clearForNativePlay(sound as Record<string, unknown>);
  });
}
export function updateSoundboardIndicators(): void {
  document.querySelectorAll<HTMLElement>(':is(#pvt-soundboard,#st-dock-soundboard) [data-track]').forEach(row => {
    const track = game.playlists?.get(row.dataset.playlist ?? '')?.sounds.get(row.dataset.track ?? '');
    const button = row.querySelector<HTMLButtonElement>('.pvt-sound-tile');
    if (!track || !button) return;
    button.classList.toggle('playing', track.playing);
    button.setAttribute('aria-pressed', String(track.playing));
    button.setAttribute('aria-label', `${track.playing ? 'Stop' : 'Play'} ${track.name ?? ''}`);
    button.disabled = pendingSoundboardTracks.has(track) || !game.user?.isGM || !track.path || !!track.sound?.failed;
  });
}
function description(track: PlaylistSound): string {
  return String(track.description ?? '').trim() || String(soundboardFlag(track.flags,'soundDescription') ?? '').trim();
}

// The v13 Playlists directory supplies ordered documents at every level.
interface PlaylistTree {
  folder: Folder | null;
  entries: Playlist[];
  children: PlaylistTree[];
}
function playlistGroup(playlist: Playlist, isGM: boolean, open: boolean) {
  const sounds = [];
  for (const id of playlist.playbackOrder) {
    const track = playlist.sounds.get(id);
    if (track) sounds.push({id:track.id, name:track.name, description:description(track), playing:track.playing,
      missing:!track.path || track.sound?.failed, image:soundboardFlag(track.flags,'soundImage'), playlist:playlist.id, isGM});
  }
  return {id:playlist.id, name:playlist.name, open, sounds};
}
type PlaylistGroup = ReturnType<typeof playlistGroup>;
interface BoardFolder {
  id: string;
  uuid: string;
  name: string;
  collapsed: boolean;
  children: BoardFolder[];
  playlists: PlaylistGroup[];
}
export class Soundboard extends SceneWindow {
  static override DEFAULT_OPTIONS: typeof foundry.applications.api.ApplicationV2.DEFAULT_OPTIONS = {id: 'pvt-soundboard', window: {title: 'Scene Tools - Soundboard', resizable: false}, position: {width: 220, height: 320}};
  static override PARTS = {body: {
    template: `modules/${MODULE}/templates/soundboard.hbs`,
    templates: ['soundboard-folder','soundboard-playlist','soundboard-tile'].map(name => `modules/${MODULE}/templates/${name}.hbs`)
  }};
  private readonly board = new SoundboardContent();
  override getData() { return this.board.getData(); }
  protected override _onClose(options: object) {
    super._onClose(options);
    this.board.searchQuery = '';
  }
  protected override bindContent(html: JQuery): void {
    if (html[0]) this.board.bind(html[0]);
  }
}

class SoundboardContent {
  constructor(private readonly dismiss?: () => void) {}
  searchQuery = '';
  private readonly collapsedFolders = new Set<string>();
  private folderOpen(uuid: string) {
    if (this.dismiss) return !this.collapsedFolders.has(uuid);
    const expanded = foundry.utils.getProperty(game.folders ?? {}, '_expanded') as Record<string, boolean> | undefined;
    return !!expanded?.[uuid];
  }
  private readonly collapsedPlaylists = new Set<string>();
  getData() {
    const isGM = !!game.user?.isGM;
    const boards: PlaylistGroup[] = [];
    const collect = (node: PlaylistTree): {children: BoardFolder[]; playlists: PlaylistGroup[]} => {
      const children: BoardFolder[] = [];
      for (const child of node.children) {
        const folder = child.folder;
        if (!folder) continue;
        const contents = collect(child);
        if (contents.children.length || contents.playlists.length) {
          children.push({id:folder.id!, uuid:folder.uuid, name:folder.name ?? 'Folder', collapsed:!this.folderOpen(folder.uuid), ...contents});
        }
      }
      const playlists: PlaylistGroup[] = [];
      for (const playlist of node.entries) {
        if (!playlist.visible || playlist.mode !== CONST.PLAYLIST_MODES.DISABLED || soundboardFlag(playlist.flags,'includeSoundboard') !== true) continue;
        const group = playlistGroup(playlist, isGM, !this.collapsedPlaylists.has(playlist.id!));
        boards.push(group);
        if (group.sounds.length) playlists.push(group);
      }
      return {children, playlists};
    };
    const tree = game.playlists?.tree as unknown as PlaylistTree | undefined;
    const root = tree ? collect(tree) : {children:[], playlists:[]};
    return {isGM, boards, folders:root.children, playlists:root.playlists, hasSounds:!!(root.children.length || root.playlists.length), searchQuery:this.searchQuery};
  }
  private bindSearch(root: HTMLElement): void {
    const input = root.querySelector<HTMLInputElement>('input[name="soundboardSearch"]');
    const empty = root.querySelector<HTMLElement>('[data-search-empty]');
    if (!input || !empty) return;
    const tracks = Array.from(root.querySelectorAll<HTMLElement>('[data-track]'), cell => {
      const button = cell.querySelector<HTMLButtonElement>('.pvt-sound-tile')!;
      return {cell, text: `${button.textContent} ${button.title}`.toLowerCase()};
    });
    const groups = root.querySelectorAll<HTMLElement>('[data-soundboard-playlist], [data-folder-id]');
    for (const group of groups) {
      if (!(group instanceof HTMLDetailsElement)) continue;
      group.querySelector('summary')?.addEventListener('click', event => {
        event.preventDefault();
        group.open = !group.open;
        if (this.searchQuery.trim()) return;
        const id = group.dataset.soundboardPlaylist!;
        if (group.open) this.collapsedPlaylists.delete(id);
        else this.collapsedPlaylists.add(id);
      });
    }
    const filter = (): void => {
      const terms = this.searchQuery.toLowerCase().trim().split(/\s+/).filter(Boolean);
      const searching = terms.length > 0;
      let matches = 0;
      for (const {cell, text} of tracks) {
        const match = terms.every(term => text.includes(term));
        cell.hidden = !match;
        if (match) matches++;
      }
      for (const group of groups) {
        group.hidden = searching && !group.querySelector('[data-track]:not([hidden])');
        if (group instanceof HTMLDetailsElement) {
          group.open = searching || !this.collapsedPlaylists.has(group.dataset.soundboardPlaylist!);
          continue;
        }
        if (!group.dataset.uuid) continue;
        const open = searching || this.folderOpen(group.dataset.uuid);
        group.classList.toggle('collapsed', !open);
        group.querySelector('.folder-header')?.setAttribute('aria-expanded', String(open));
      }
      empty.hidden = !searching || matches > 0;
    };
    input.value = this.searchQuery;
    if (this.searchQuery) filter();
    input.addEventListener('input', () => {
      this.searchQuery = input.value;
      filter();
    });
  }
  bind(root: HTMLElement): void {
    this.bindSearch(root);
    root.querySelectorAll<HTMLButtonElement>('[data-action="play"]').forEach(button => button.addEventListener('click', () => {
      if (!game.user?.isGM) return;
      const row = button.closest<HTMLElement>('[data-track]');
      const track = game.playlists?.get(row?.dataset.playlist ?? '')?.sounds.get(row?.dataset.track ?? '');
      if (!track || pendingSoundboardTracks.has(track)) return;
      pendingSoundboardTracks.add(track);
      button.disabled = true;
      const playback = track.playing ? track.update({playing: false, pausedTime: null}) : playSoundboardOnce(track);
      this.dismiss?.();
      void playback.catch(error => ui.notifications?.error(String(error))).finally(() => {
        pendingSoundboardTracks.delete(track);
        button.disabled = !game.user?.isGM || !track.path || !!track.sound?.failed;
        updateSoundboardIndicators();
      });
    }));
    root.querySelectorAll<HTMLElement>('.folder-header').forEach(header => {
      const toggle = (event: Event): void => {
        event.preventDefault();
        const folder = header.parentElement;
        if (!folder?.dataset.uuid) return;
        const expanded = !folder.classList.toggle('collapsed');
        if (this.dismiss) {
          if (expanded) this.collapsedFolders.delete(folder.dataset.uuid);
          else this.collapsedFolders.add(folder.dataset.uuid);
        } else if (!this.searchQuery.trim()) {
          const folderState = foundry.utils.getProperty(game.folders ?? {}, '_expanded') as Record<string, boolean>;
          if (expanded) folderState[folder.dataset.uuid] = true;
          else delete folderState[folder.dataset.uuid];
        }
        header.setAttribute('aria-expanded', String(expanded));
      };
      header.addEventListener('click', toggle);
      header.addEventListener('keydown', event => {if (event.key === 'Enter' || event.key === ' ') toggle(event);});
    });
  }
}

let soundboardApp: Soundboard;
export function toggleSoundboard(): void {
  if (!game.user?.isGM) return;
  soundboardApp ??= new Soundboard();
  if (soundboardApp.rendered) void soundboardApp.close(); else soundboardApp.render(true);
}
function addDockSoundboard(host: HTMLElement) {
  if (!game.user?.isGM || host.querySelector('#st-dock-soundboard')) return;
  const menu = document.createElement('section');
  menu.id = 'st-dock-soundboard';
  menu.popover = 'auto';
  menu.setAttribute('aria-label', 'Soundboard');
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'ui-control';
  button.title = 'Soundboard';
  button.setAttribute('aria-label', 'Soundboard');
  button.innerHTML = '<i class="fas fa-volume-up" aria-hidden="true"></i>';
  button.popoverTargetElement = menu;
  host.append(button, menu);

  let generation = 0;
  menu.addEventListener('beforetoggle', event => {
    const current = ++generation;
    menu.replaceChildren();
    if ((event as ToggleEvent).newState !== 'open') return;
    menu.style.setProperty('--st-button-left', button.getBoundingClientRect().left + 'px');
    const board = new SoundboardContent(() => menu.hidePopover());
    const {template, templates} = Soundboard.PARTS.body;
    void loadSceneTemplates(templates).then(() => renderSceneTemplate(template, board.getData())).then(html => {
      if (generation !== current || !menu.isConnected) return;
      menu.innerHTML = html;
      board.bind(menu);
      menu.scrollTop = 0;
      updateSoundboardIndicators();
    }).catch(error => {
      if (generation !== current || !menu.isConnected) return;
      menu.hidePopover();
      ui.notifications?.error(String(error));
    });
  });
}

export function registerAudioTools(): void {
  Hooks.on('pvtRenderDockButtons', addDockSoundboard);
  // Foundry v13 registers core.keybindings after init and initializes the keyboard after setup.
  {
    const {MODIFIER_KEYS}=(foundry.helpers as unknown as {interaction:{KeyboardManager:typeof KeyboardManager}}).interaction.KeyboardManager;
    const previous=game.settings!.get('core','keybindings')?.['pneuma-visualtools.toggleSoundboard'];
    game.keybindings!.register(MODULE, 'toggleSoundboard', {
      name: 'Toggle Scene Tools - Soundboard', hint: 'Open or close the compact soundboard.',
      editable: previous ?? [{key: 'KeyS', modifiers: [MODIFIER_KEYS.ALT, MODIFIER_KEYS.SHIFT]}],
      onDown: () => {toggleSoundboard(); return true;}, restricted: true,
    });
  }
  Hooks.on('getSceneControlButtons', (controls: {tokens?: {tools: Record<string, unknown>}}) => {
    const tools = controls.tokens?.tools;
    if (!tools || tools['st-soundboard']) return;
    tools['st-soundboard'] = {name: 'st-soundboard', title: 'Scene Tools - Soundboard', icon: 'fas fa-volume-up',
      order: Object.keys(tools).length, button: true, visible: !!game.user?.isGM, onChange: toggleSoundboard};
  });
  let refreshTimer: ReturnType<typeof setTimeout> | undefined;
  const refresh = (): void => {
    if (!soundboardApp?.rendered || refreshTimer !== undefined) return;
    refreshTimer = setTimeout(() => {
      refreshTimer = undefined;
      if (soundboardApp?.rendered) void soundboardApp.render(false);
    }, 0);
  };
  let directoryTree: object | undefined;
  Hooks.on('renderPlaylistDirectory', (_app: unknown, root: HTMLElement) => {
    const tree = game.playlists?.tree;
    if (directoryTree !== tree) {directoryTree = tree; refresh();}
    if (root.querySelector('[data-pvt-soundboard-open]')) return;
    const boardButton = document.createElement('button'); boardButton.type = 'button'; boardButton.dataset.pvtSoundboardOpen = '';
    const nativeButton = root.querySelector<HTMLButtonElement>('.directory-footer button, .directory-header button');
    if (nativeButton) boardButton.className = nativeButton.className;
    boardButton.innerHTML = '<i class="fas fa-volume-up" aria-hidden="true"></i> Scene Tools - Soundboard';    boardButton.title = 'Toggle Scene Tools - Soundboard (Alt+Shift+S; configurable in Configure Controls)';
    boardButton.addEventListener('click', toggleSoundboard);
    (root.querySelector('.directory-header') ?? root).prepend(boardButton);
  });
  Hooks.on('renderPlaylistConfig', (app: {document: Playlist}, root: HTMLElement) => {
    if (!game.user?.isGM || root.querySelector('[data-pvt-include-soundboard]')) return;
    const group = document.createElement('div'); group.className = 'form-group'; group.dataset.pvtIncludeSoundboard = '';
    const label = document.createElement('label'); label.textContent = 'Include in Scene Tools - Soundboard';
    const checkbox = document.createElement('input'); checkbox.type = 'checkbox'; checkbox.name = `flags.${MODULE}.includeSoundboard`;
    checkbox.checked = soundboardFlag(app.document.flags,'includeSoundboard') === true;
    group.append(label, checkbox);
    root.querySelector('[name="mode"]')?.closest('.form-group')?.after(group);
    const mode = root.querySelector<HTMLSelectElement>('[name="mode"]');
    const syncAvailability = (): void => {
      const available = Number(mode?.value ?? app.document.mode) === CONST.PLAYLIST_MODES.DISABLED;
      group.hidden = !available;
      checkbox.disabled = !available;
    };
    mode?.addEventListener('change', syncAvailability);
    syncAvailability();
  });
  Hooks.on('renderPlaylistSoundConfig', (app: {document: {flags:object}}, root: HTMLElement) => {
    if (!game.user?.isGM || root.querySelector('[data-pvt-sound-image]')) return;
    const group = document.createElement('div');
    group.className = 'form-group';
    group.dataset.pvtSoundImage = '';
    const label = document.createElement('label');
    label.textContent = 'Soundboard image path';
    const picker = document.createElement('file-picker');
    picker.setAttribute('name', `flags.${MODULE}.soundImage`);
    picker.setAttribute('type', 'image');
    picker.setAttribute('value', String(soundboardFlag(app.document.flags,'soundImage') ?? ''));
    group.append(label, picker);
    root.querySelector('[name="path"]')?.closest('.form-group')?.after(group);
  });
  for (const hook of ['createPlaylist', 'updatePlaylist', 'deletePlaylist', 'createPlaylistSound', 'deletePlaylistSound'] as const) Hooks.on(hook, refresh);
  Hooks.on('updatePlaylistSound', (_track: PlaylistSound, _change: unknown, options?: {sceneToolsSeek?: boolean}) => {
    updateSoundboardIndicators();
    if (!options?.sceneToolsSeek) refresh();
  });
  for (const hook of ['createFolder', 'updateFolder', 'deleteFolder'] as const) Hooks.on(hook, refresh);
}




