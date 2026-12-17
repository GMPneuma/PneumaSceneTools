const NETSPACE_MESSAGE="Scene Tools cannot add content to NetSpace. Use a MeatSpace scene.";
type NetspaceFlags={
  sourceArchitecture?:string;
  links?:{architectureUuid?:string;meatspaceSceneUuid?:string};
};

/** Match both linked and stored NetSpace scenes, including with NETTools disabled. */
export function isNetspaceScene(scene?:object|null):boolean {
  const flags=(scene as {flags?:{"pneuma-nettools"?:NetspaceFlags}}|null|undefined)?.flags?.["pneuma-nettools"];
  return Boolean(flags?.sourceArchitecture || flags?.links?.architectureUuid && flags.links.meatspaceSceneUuid);
}

export function requireSceneToolsDestination(scene?:object|null):void {
  if (isNetspaceScene(scene)) throw Error(NETSPACE_MESSAGE);
}

export function warnIfNetspace(scene?:object|null):boolean {
  if (!isNetspaceScene(scene)) return false;
  ui.notifications?.warn(NETSPACE_MESSAGE);
  return true;
}
