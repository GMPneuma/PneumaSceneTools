import {MODULE_ID} from './settings.js';

// V13 stores user preferences alongside world settings, keyed by user ID.
// Only copy absent keys. Keep the original settings for rollback.
export async function migrateTokenCreator() {
  const settings = game.settings!;
  const storage = settings.storage?.get('world') as {
    getItem(key:string,userId?:string):string|null;
  } | undefined;
  if (!storage?.getItem || !game.user?.isGM || !game.user.id) return;
  const keys = ['tokenCreatorAuto','tokenCreatorRing','tokenCreatorColor',
    'tokenCreatorSize','tokenCreatorFolder','tokenFrames'] as const;
  for (const key of keys) {
    const world = key === 'tokenFrames';
    if (world && game.users?.activeGM?.id !== game.user.id) continue;
    const user = world ? undefined : game.user.id;
    if (storage.getItem(MODULE_ID+'.'+key,user) != null) continue;
    const old = storage.getItem('pneuma-visualtools.'+key,user);
    if (old == null) continue;
    let value:unknown;
    try { value = JSON.parse(old); } catch { value = old; }
    if (key === 'tokenFrames') {
      if (Array.isArray(value) && value.every(row=>typeof row?.name === 'string' && typeof row?.path === 'string'))
        await settings.set(MODULE_ID,key,value);
    } else if (key === 'tokenCreatorAuto') {
      if (typeof value === 'boolean') await settings.set(MODULE_ID,key,value);
    } else if (typeof value === 'string' || (key === 'tokenCreatorSize' && typeof value === 'number')) {
      await settings.set(MODULE_ID,key,String(value));
    }
  }
}
