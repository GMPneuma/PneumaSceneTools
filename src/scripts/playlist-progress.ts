interface ProgressRow {
  element: HTMLElement;
  slider: HTMLInputElement;
  back: HTMLButtonElement;
  forward: HTMLButtonElement;
  visible: boolean;
  dragging: boolean;
}

const rowSelector = '.currently-playing .sound[data-playlist-id][data-sound-id]';
const durations = new WeakMap<PlaylistSound, {path: PlaylistSound['path']; seconds: number}>();
const seeking = new WeakSet<PlaylistSound>();

function rowTrack(row: HTMLElement): PlaylistSound | undefined {
  return game.playlists?.get(row.dataset.playlistId ?? '')?.sounds.get(row.dataset.soundId ?? '');
}

function durationOf(track: PlaylistSound): number {
  const seconds = track.sound?.duration;
  const cached = durations.get(track);
  if (typeof seconds === 'number' && Number.isFinite(seconds) && seconds > 0) {
    if (!cached || cached.path !== track.path || cached.seconds !== seconds) durations.set(track, {path: track.path, seconds});
    return seconds;
  }
  // A streaming Sound may briefly lose its metadata while restarting at the new position.
  return cached && cached.path === track.path ? cached.seconds : 0;
}

function positionOf(track: PlaylistSound): number {
  const position = track.playing && track.sound?.playing ? track.sound.currentTime : null;
  return typeof position === 'number' && Number.isFinite(position) ? position : track.pausedTime ?? 0;
}

function timeLabel(seconds: number): string {
  const whole = Math.max(0, Math.floor(seconds));
  return Math.floor(whole / 60) + ':' + String(whole % 60).padStart(2, '0');
}

/** An already playing v13 Sound consumes pausedTime only when playback restarts. */
async function seekTrack(track: PlaylistSound, target: number, duration: number): Promise<void> {
  const offset = Math.max(0, Math.min(target, duration - Math.min(0.01, duration / 2)));
  // Zero means stopped to Foundry. Keep a positive pause to preserve the row and suppress stop fades.
  const pausedTime = offset || Math.min(0.0001, duration / 2);
  const options = {render: false, sceneToolsSeek: true};
  if (!track.playing) {
    await track.update({pausedTime}, options);
    return;
  }
  const path = track.path;
  await track.update({playing: false, pausedTime}, options);
  if (track.parent?.sounds.get(track.id!) !== track || track.path !== path || track.playing || track.pausedTime !== pausedTime) return;
  await track.update({playing: true, pausedTime: offset}, options);
}

/** Add shared playback seeking alongside the native v13 timestamps and volume controls. */
export function registerPlaylistProgress(): void {
  const rows = new Map<HTMLElement, ProgressRow>();
  let observer: IntersectionObserver | undefined;
  let timer: number | undefined;

  function paint(row: ProgressRow, track: PlaylistSound | undefined): void {
    const duration = track ? durationOf(track) : 0;
    const active = track && (track.playing || track.pausedTime) && !track.sound?.failed;
    const busy = !!track && seeking.has(track);
    const disabled = !game.user?.isGM || !active || !duration;
    row.slider.disabled = disabled;
    row.back.disabled = row.forward.disabled = disabled || busy;
    if (busy) row.slider.setAttribute('aria-busy', 'true');
    else row.slider.removeAttribute('aria-busy');
    if (row.dragging || busy) return;
    const position = track ? Math.max(0, Math.min(duration, positionOf(track))) : 0;
    row.slider.max = String(duration);
    row.slider.value = String(position);
    row.slider.setAttribute('aria-valuetext', timeLabel(position));
  }

  function remove(row: ProgressRow): void {
    observer?.unobserve(row.element);
    rows.delete(row.element);
  }

  function refresh(): void {
    let playing = false;
    for (const row of rows.values()) {
      if (!row.element.isConnected) {remove(row); continue;}
      if (document.hidden || !row.visible) continue;
      const track = rowTrack(row.element);
      paint(row, track);
      if (track?.playing && !track.sound?.failed) playing = true;
    }
    if (playing && timer === undefined) timer = window.setInterval(refresh, 500);
    if (!playing && timer !== undefined) {window.clearInterval(timer); timer = undefined;}
  }

  function onVisibility(entries: IntersectionObserverEntry[]): void {
    for (const entry of entries) {
      const row = rows.get(entry.target as HTMLElement);
      if (row) row.visible = entry.isIntersecting;
    }
    refresh();
  }

  async function seek(row: ProgressRow, seconds: number, relative: boolean): Promise<void> {
    const track = rowTrack(row.element);
    if (!game.user?.isGM || !track || (!track.playing && !track.pausedTime) || track.sound?.failed || seeking.has(track)) return;
    const duration = durationOf(track);
    if (!duration || !Number.isFinite(seconds)) return;
    const target = relative ? positionOf(track) + seconds : seconds;
    seeking.add(track);
    refresh();
    try {await seekTrack(track, target, duration);}
    catch (error) {ui.notifications?.error(`Could not change playback position: ${String(error)}`);}
    finally {seeking.delete(track); refresh();}
  }

  function skipButton(seconds: number, label: string): HTMLButtonElement {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = seconds < 0 ? '−20s' : '+20s';
    button.dataset.stSkip = String(seconds);
    button.title = label;
    button.setAttribute('aria-label', label);
    return button;
  }

  function mount(element: HTMLElement): void {
    if (rows.has(element)) return;
    const group = document.createElement('div');
    group.className = 'st-playlist-progress';
    const slider = document.createElement('input');
    slider.type = 'range';
    slider.min = '0';
    slider.step = '0.1';
    slider.dataset.stPlaybackPosition = '';
    slider.title = 'Playback position';
    slider.setAttribute('aria-label', slider.title);
    const back = skipButton(-20, 'Back 20 seconds');
    const forward = skipButton(20, 'Forward 20 seconds');
    const row = {element, slider, back, forward, visible: false, dragging: false};
    group.append(back, slider, forward);
    element.append(group);
    rows.set(element, row);
    paint(row, rowTrack(element));
    observer ??= new IntersectionObserver(onVisibility);
    observer.observe(element);
    back.addEventListener('click', () => {void seek(row, -20, true);});
    forward.addEventListener('click', () => {void seek(row, 20, true);});
    slider.addEventListener('pointerdown', () => {row.dragging = true;});
    const endDrag = (): void => {row.dragging = false;};
    for (const event of ['pointerup','pointercancel','lostpointercapture','blur']) slider.addEventListener(event, endDrag);
    slider.addEventListener('input', () => slider.setAttribute('aria-valuetext', timeLabel(slider.valueAsNumber)));
    slider.addEventListener('change', () => {endDrag(); void seek(row, slider.valueAsNumber, false);});
  }

  Hooks.on('renderPlaylistDirectory', (_app: unknown, root: HTMLElement) => {
    for (const element of root.querySelectorAll<HTMLElement>(rowSelector)) mount(element);
    refresh();
  });
  Hooks.on('closePlaylistDirectory', (app: {element: HTMLElement}) => {
    for (const row of rows.values()) if (app.element?.contains(row.element)) remove(row);
    refresh();
  });
  Hooks.on('updatePlaylistSound', refresh);
  document.addEventListener('visibilitychange', refresh);
  window.addEventListener('pagehide', () => {
    if (timer !== undefined) window.clearInterval(timer);
    timer = undefined;
  });
  window.addEventListener('pageshow', refresh);
}
