// The installed declaration package exposes these v13 helpers under their former globals.
function handlebars() {
  return (foundry.applications as unknown as {handlebars: {renderTemplate: typeof renderTemplate; loadTemplates: typeof loadTemplates}}).handlebars;
}
export const renderSceneTemplate: typeof renderTemplate = (...args) => handlebars().renderTemplate(...args);
export const loadSceneTemplates: typeof loadTemplates = (...args) => handlebars().loadTemplates(...args);
