import {filePicker, forgePath, forgeSource, onForge} from "./file-picker.js";
import {bounded} from "./io.js";

const mediaPath = (path: string): string => path.split(/[?#]/, 1)[0]!;
export function isArtworkVideo(path: string): boolean {
  return VideoHelper.hasVideoExtension(mediaPath(path));
}
export interface ArtworkLocation {folder:string; source?:FilePicker.SourceType; bucket?:string}

export function artworkKey({folder,source,bucket}:ArtworkLocation) {
  return !source || source === "data" ? folder : JSON.stringify([source,bucket,folder]);
}

export async function listCategoryArtwork({folder,source,bucket}:ArtworkLocation): Promise<string[]> {
  const path = folder.trim().replaceAll("\\","/").replace(/\/+$/, "");
  async function browse(storage:FilePicker.SourceType) {
    const options:FilePicker.BrowseOptions = {};
    if (storage === "s3" && bucket) options.bucket = bucket;
    const target = storage === forgeSource ? forgePath(path) : path + "/*";
    if (storage !== forgeSource) options.wildcard = true;
    const result = await bounded(filePicker().browse(storage,target,options), new AbortController().signal);
    return result.files.filter(file => ImageHelper.hasImageExtension(mediaPath(file)) || isArtworkVideo(file));
  }
  // Old artwork sets recorded only the path. Respect explicit source choices.
  if (!source && forgePath(path) !== path) return browse(forgeSource);
  if (source || !onForge()) return browse(source ?? "data");
  try {
    const files = await browse("data");
    if (files.length) return files;
  } catch { /* The folder may exist only in Forge Assets. */ }
  return browse(forgeSource);
}
export function artworkPreview(path: string, alt: string, lazy = false): HTMLImageElement | HTMLVideoElement {
  const media = document.createElement(isArtworkVideo(path) ? "video" : "img");
  media.src = path;
  if (media instanceof HTMLVideoElement) {
    media.muted = true;
    media.autoplay = true;
    media.loop = true;
  } else {
    media.alt = alt;
    media.draggable = false;
    if (lazy) media.loading = "lazy";
  }
  return media;
}
