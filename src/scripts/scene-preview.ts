import type {NativeSettingScope} from "./user-scope.js";
async function openSceneArtwork(scene: Scene): Promise<void> {
  const src = scene.background.src;
  if (!src) return;
  // This branch still uses the v12 declaration package.
  const {ImagePopout} = (foundry.applications as unknown as {apps: {ImagePopout: new (options: {
    src: string; window: {title: string}; classes: string[];
  }) => {render(options: {force: boolean}): Promise<unknown>; setPosition(position: Partial<Application.Position>): unknown}}}).apps;
  const popout = new ImagePopout({src, window: {title: scene.name ?? 'Scene'}, classes: ['pvt-scene-image-popout']});
  await popout.render({force: true});
  const bounds = document.getElementById('board')?.getBoundingClientRect();
  const width = Math.floor(Math.min(bounds?.width || innerWidth, innerWidth) * 0.75);
  const height = Math.floor(Math.min(bounds?.height || innerHeight, innerHeight) * 0.75);
  popout.setPosition({width, height, left: (innerWidth - width) / 2, top: (innerHeight - height) / 2});
}
declare global {
  interface SettingConfig { 'pneuma-scenetools.scenePreviewsEnabled': boolean }
}
export function registerScenePreviews(): void {
  const moduleId = 'pneuma-scenetools';
  game.settings!.register(moduleId, 'scenePreviewsEnabled', {
    name: 'Enable scene previews', hint: 'Hover scene compendium entries and open scene artwork. Reload to apply.',
    scope: "user" as NativeSettingScope, config: true, type: Boolean, requiresReload: true,
    default: true,
  });
  const boundRows = new WeakSet<HTMLElement>();
  let popup: HTMLElement | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let dismissTimer: ReturnType<typeof setTimeout> | undefined;
  let generation = 0;
  const hide = (): void => { generation++; clearTimeout(timer); clearTimeout(dismissTimer); popup?.remove(); popup = null; };
  const keepOpen = (): void => {clearTimeout(dismissTimer);};
  const dismiss = (): void => {clearTimeout(dismissTimer); dismissTimer = setTimeout(hide, 250);};
  const position = (row: HTMLElement): void => {
    if (!popup) return;
    const rect = row.getBoundingClientRect();
    const left = rect.left >= popup.offsetWidth + 12 ? rect.left - popup.offsetWidth - 8 : rect.right + 8;
    popup.style.left = `${Math.max(8, Math.min(left, innerWidth - popup.offsetWidth - 8))}px`;
    popup.style.top = `${Math.max(8, Math.min(rect.top, innerHeight - popup.offsetHeight - 8))}px`;
  };
  Hooks.on('renderCompendium', (app: { collection: { documentName: string; getDocument(id: string): Promise<unknown> } }, root: HTMLElement) => {
    const pack = app.collection;
    if (!game.user?.isGM || pack.documentName !== 'Scene' || !game.settings!.get(moduleId, 'scenePreviewsEnabled')) return;
    root.querySelectorAll<HTMLElement>('.entry[data-entry-id]').forEach(row => {
      if (boundRows.has(row)) return;
      boundRows.add(row);
      const open = (event: Event): void => {
        const target = event.target;
        if (!(target instanceof Element) || !target.closest('.document-name, .entry-name, .thumbnail, h3, h4, img')) return;
        event.preventDefault(); event.stopImmediatePropagation(); hide();
        void pack.getDocument(row.dataset.entryId!).then(scene => {
          if (!(scene instanceof Scene) || !scene.background.src) return;
          return openSceneArtwork(scene);
        }).catch(error => ui.notifications?.error(String(error)));
      };
      row.addEventListener('click', open, true);
      row.addEventListener('keydown', event => {if (event.key === 'Enter' || event.key === ' ') open(event);}, true);
      const show = (): void => {
        hide();
        const request = generation;
        timer = setTimeout(() => { void (async () => {
          try {
            const scene = await pack.getDocument(row.dataset.entryId!);
            if (request !== generation || !row.isConnected || !(scene instanceof Scene)) return;
            popup = document.createElement('aside');
            popup.className = 'pvt-scene-preview'; popup.setAttribute('role', 'tooltip'); popup.setAttribute('aria-label', 'Scene preview');
            popup.addEventListener('mouseenter', keepOpen); popup.addEventListener('mouseleave', dismiss);
            popup.addEventListener('focusin', keepOpen); popup.addEventListener('focusout', dismiss);
            const heading = document.createElement('strong'); heading.textContent = scene.name ?? 'Scene'; popup.append(heading);
            if (scene.thumb) {
              const image = document.createElement('img'); image.src = scene.thumb; image.alt = scene.name ?? 'Scene thumbnail';
              image.addEventListener('load', () => position(row)); popup.append(image);
            }
            const grids = ['Gridless', 'Square', 'Hex (odd rows)', 'Hex (even rows)', 'Hex (odd columns)', 'Hex (even columns)'];
            const info = document.createElement('div');
            info.className = 'pvt-scene-preview-info';
            const background = (scene.background.src ?? '').split(/[?#]/)[0] ?? '';
            const animated = /\.(webm|mp4|m4v|mov|ogv|ogg|gif)$/i.test(background);
            const columns = [
              [`Dimensions: ${scene.width} × ${scene.height} px`, animated ? 'Animated' : 'Image'],
              [`Grid Type: ${grids[scene.grid.type] ?? 'Grid'}`, `Grid Size: ${scene.grid.size} px`, `Grid Scale: ${scene.grid.distance} ${scene.grid.units}`]
            ];
            for (const lines of columns) {
              const column = document.createElement('div');
              column.textContent = lines.join('\n');
              info.append(column);
            }
            popup.append(info);
            document.body.append(popup); position(row);
          } catch { if (request === generation) hide(); }
        })(); }, 250);
      };
      row.addEventListener('mouseenter', show); row.addEventListener('mouseleave', dismiss);
      row.addEventListener('focusin', show); row.addEventListener('focusout', dismiss); row.addEventListener('dragstart', hide);
    });
  });
  Hooks.on('closeCompendium', hide);
  document.addEventListener('keydown', event => { if (event.key === 'Escape') hide(); });
  window.addEventListener('resize', hide); document.addEventListener('scroll', hide, true);
}


