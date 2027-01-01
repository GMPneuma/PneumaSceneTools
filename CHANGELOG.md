# Changelog

## 2.1.4 - 2027-01-01

- Minor font adjustment only. Modular Scene, Hazards and Mook Promotion headings now use the surrounding interface font.

## 2.1.3 - 2027-01-01

- Mook Maker now inherits the template's enabled Token Creator border for still images. Each Art Set can override it with its own design. Video tokens remain unframed.
- Fixed Configure Token Border so GMs can edit and preview a border even when actor editing controls are disabled.
- Moved vehicle Enter and Exit below shared HUD controls to prevent overlap with Combat Tools and NETTools.
- Limited the artwork preview height in Private Tweaks Explorer for Mook Artwork, Vehicle Artwork and Modular Scene Creator.

## 2.1.2 - 2026-12-29

- Use the configured Foundry file picker throughout Scene Tools, including Mook Maker, vehicle artwork and scene creation.
- Remember the selected storage source for artwork sets. Older sets on Forge can find artwork in Forge Assets when User Data has no matches.
- Support Forge Assets for Token Creator folder previews and uploads.

## 2.1.1 - 2026-12-27

- Reconcile seated riders and orphaned vehicle assignments at startup and when the active GM changes.
- Reduce patrol polling work by checking the cached enabled state before reading routes.

## 2.1.0 - 2026-12-26

- Add GM-only Token Creator to actor portraits and Token Properties. Create dynamic artwork or save WebP tokens beside actor artwork or in a configured folder.
- Customize framing, rings, tint, backgrounds and personal presets. Manage custom frames and export browser downloads.
- Assign artwork separately to scene tokens and prototypes. See current and mixed usage at a glance. Save updates existing dynamic assignments without replacing files.
- Show dynamic artwork on the canvas and combat tracker, and on compatible chat portraits. Visual Tools is optional.

## 2.0.7 - 2026-12-24

- Organize mook and vehicle artwork sets by category. Editors allow multiple open categories. MookMaker remembers the last category and keeps long lists inside the artwork panel.
- Use Manual to browse any image and ignore artwork-set name overrides. The MookMaker layout groups name actions beside Promote to actor. Promote and Purge use theme colors with gold and red outlines.
- Roll male, female or custom names from default or artwork-specific RollTables. Matching (M) and (F) tables work in either direction. Shared name parts stay available.
- Fix saving artwork sets and skill classifications. Artwork editors keep changes open if the save fails.

## 2.0.6 - 2026-12-24

- Save hazards and place access points in regions without elevation limits. New tokens default to elevation zero when no bound is set. Replacements retain their existing elevation.
- Skip hazard chat scans, patrol checks, vehicle seat checks and map pin dismissal for NET-only updates.

## 2.0.5 - 2026-12-19

- Apply the selected vehicle HUD icon color to all vehicle control groups and preserve native button styling when the HUD opens.

## 2.0.4 - 2026-12-16

- Add Electronics/Security Tech counters for configured hazards. Success grants temporary ownership and pauses automatic triggers. Operated hazards use their own attack stats.
- Keep NET Control Node links when a Hazard Actor is replaced, and reveal linked hazards when a player takes NET control.
- Reject Scene Tools placement and creation in NetSpace scenes and explain the restriction to the GM.

## 2.0.3 - 2026-12-16

- Add a GM Soundboard menu beside Players in the Visual Tools 2.0.2 Bottom Dock Bar.
- Open all dock Soundboard groups by default and close the menu when a sound is played or stopped. Dock search and group expansion are independent of the floating Soundboard and playlist directory.

## 2.0.2 - 2026-12-10

- Declare verified compatibility with Foundry VTT 13 so the Setup screen displays the correct version badge.

## 2.0.1 - 2026-12-10

- Update Foundry v13 map pin handlers for permissions, right-click menus, and double-click actions.
- Use the v13 rendering hooks for vehicle footprint sizing and seated token artwork.

## 1.0.1 - 2026-11-25

- Align Save and Apply at the bottom right in Scene Tools editors, including MookMaker Skill Classifications and Mook Name RollTables.
- Let GMs exit a vehicle seat directly from its occupied row. The character picker is used for boarding.
- Apply the bundled car artwork to existing Vehicle Templates at the first active-GM startup. Carry over seat positions and clear saved status effects from the Bike template.

## 1.0.0 - 2026-11-18

- Spread blocked walking patrol searches across ticks and reduce repeated occupancy checks while preserving collision checks before movement.
- Reuse patrol configuration between edits and load fresh token data when opening the patrol editor.

## 0.8.12 - 2026-11-16

- Hide empty settings-group headings when Foundry search filters out their settings. Groups with matching descendants remain visible; clearing search restores the headings.
- Extend native-search browser regressions to check group visibility and nested groups. Builds and browser checks pass; live Foundry verification remains pending.

## 0.8.11 - 2026-11-16

- Fix Foundry settings search hiding matching module settings after they are organized into groups. Preserve the native category identifier on each row's immediate container, including nested groups.
- Add regression coverage using Foundry v12's native search method for labels, hints, clearing search and retaining draft controls. Original layouts reproduce the bug; corrected layouts pass. Live Foundry verification remains pending.

## 0.8.10 - 2026-11-15

- Skip map-pin scans during translation-only panning and batch zoom-driven scaling updates once per animation frame.

Validation: builds and relevant automated regression checks passed. Live Foundry verification remains pending.

## 0.8.9 - 2026-11-14

- Use collision-checked direct segments for clear square-grid patrol routes before falling back to A*, preserving individual grid steps.
- Browse artwork-category folders as entries approach the visible list area, with at most four folder requests in flight per dialog. Skip queued obsolete requests after closing or rebuilding the dialog.

Validation: build, automated tests, and artwork browser regression. Live Foundry verification remains pending.

## 0.8.8 - 2026-11-12

- Keep Pan to Note in the journal reader and prevent the oversized duplicate button in the page editor.

## 0.8.7 - 2026-11-11

- Show a thumbnail from each category’s artwork folder on Mook Artwork and Vehicle Artwork tiles.

## 0.8.6 - 2026-11-11

- Delay full POI previews until the pointer stays on a pin for half a second.
- Refresh all three Quick Scene Importer steps with shared navigation, responsive variant selection, collapsible settings and compact grid choices.
- Keep settings groups open or closed when switching variants. Group foreground selection with the scene name and compact the map preview details.
- Simplify the Modular Scene Creator opening dialog and compact the Scanner, with scanner controls on the left and NetArch color on the right.

## 0.8.5 - 2026-11-11

- Add wide and narrow Patrol controller views, flat token rows, status icons, and a map highlight on hover.
- Separate scene controls from token actions. Disabling a saved patrol immediately stops it and hides its row while retaining its settings.
- Add Cancel and confirmed Delete to the patrol editor. Limit new waypoint placement to 10 per patrol.

## 0.8.4 - 2026-11-01

- Replace optional square walking with animated eight-direction steps for all non-vehicle patrols on square grids.
- Use clear diagonals when they shorten travel.
- Support collision-checked grid side tracks for Loop and Back & Forth.
- Default the adjustable pause after each square to 0.2 seconds.
- Keep vehicle driving behavior unchanged.

Validation: production build and automated checks. Live Foundry verification remains pending.

## 0.8.3 - 2026-10-28

- Scan hazard chat history once per target batch and avoid unchanged movement-progress writes.
- Restrict map-pin and access-point refreshes to relevant document changes.
- Reuse paused patrol state until occupancy, reservations or geometry changes.
- Clean up deleted-token hazard progress and unused generated hazard actors.

Validation: production build and automated checks. Live Foundry multiplayer verification remains pending.

## 0.8.2 - 2026-10-28

- Prevent access point tokens and actors from being newly added to combat; hide their native combat toggle. Leave existing combat entries unchanged.
- Give the Scanner reveal button semantic styling hooks for Visual Tools and native fallback styling.

Validation: production build and automated checks. Live Foundry multiplayer verification remains pending.

## 0.8.1 - 2026-10-23

- Limit ordinary camera movement checks to affected targets and batch queued vehicle/passenger updates. Retain full checks when cameras or light sources move.
- Cache passenger membership during vehicle animation and Netrunner role qualification in the Scanner, with document-change invalidation.
- Process only enabled patrols, stop polling while idle or paused, and resume on lifecycle changes. Restrict geometry invalidation to relevant scene changes.
- Run access-point animation only while pulses need it; rebuild local lighting only when lighting inputs change.

Validation: strict TypeScript/module builds and automated runtime/browser regression fixtures. Live Foundry performance and multiplayer verification remain pending.

## 0.8.0 - 2026-10-21

- Add Unchanged as the default MookMaker Hit Points choice. Preserve current/max HP and BODY/WILL when selected, and use current WILL for skill adjustments.
- Sort MookMaker and vehicle artwork categories alphabetically with natural number ordering, keeping Keep Current and Manual artwork first. Preserve category selections while editing.
- Remove redundant Mook subtitles from artwork categories while retaining vehicle footprint and seat summaries.
- Limit name-generator RollTable choices to names beginning with Mook or Names, case-insensitively, without rewriting saved recipes.
- Clarify Promote Mook confirmation with token identity, Actor destination, warning, optional gear cleanup and a Promote Actor button. Keep Cancel as the default.

Validation: strict TypeScript/module build, automated runtime tests and browser fixtures. Live Foundry/multiplayer verification remains pending.


## 0.7.1 - 2026-10-18

- Move Promote to actor onto the Role/Level row so the Mook name field has more space.
- Fix GitHub browser validation by installing a pinned, checksum-verified CombatTools dependency.



## 0.7.0 - 2026-10-18

- Advise duplicating starter name tables before building personal name lists.

- Add three-part Mook name generation with horizontal RollTable selectors, artwork-category overrides, instant rerolls, and a manual generator with editable names. Bundle three five-entry starter tables and a custom name-generator icon.
- Reorganize Mook Maker into Name/generation/Promote, Role/Level, and Display Name/Disposition rows. Match name dialogs to Mook Maker styling and separate artwork name overrides clearly.
- Move Mook Maker to the left Scene Tools HUD, add Purge Unequipped Gear to the HUD and Promote dialog, and visibly disable purge until the mook has been saved.
- Rename shared HUD settings to Scene Tools HUD and match icon sizing to native icon buttons rather than elevation controls. Add Edit Patrol and Start/Stop Patrol controls for configured tokens.
- Add square-to-square patrol movement for regular tokens, preferring horizontal/vertical steps while allowing exact 45-degree diagonals. Add optional per-square pauses with one decimal place. Vehicle routing is unchanged.
- Replace the Hazard Actor dropdown with current actor/template details and a separate replacement picker.
- Suppress POI hover previews while the right-click menu is open.
- Highlight the active modular tile area during Place Tile and Edit Tile, following canvas pan and zoom.
- Expand automated runtime and browser coverage. Live Foundry and multiplayer verification remains separate.

## 0.6.6 - 2026-10-18

- Replace separate POI import/export buttons with one Import / Export dialog explaining the custom SceneTools POI JSON format. Add the requested world-backup warning before import.
- Export journal headings as readable named sections, with plain text or HTML directly in string values. Support all heading levels, editor attributes, line breaks, and both managed image layouts.
- Export Note hover selections as comma-separated names, preserving empty selections and headings containing commas with arrays.
- Remove POI section-hiding rules and old-template cleanup. Player visibility uses journal/page permissions.
- Make journal pages authoritative for managed POI images. Relinking Notes no longer overwrites destination images; ordinary Note custom image paths survive import.
- Validate imported POI settings before creating documents, supply defaults for handwritten files, batch page and Note creation, and clean partial imports using fresh IDs.
- Resolve template page references from current pages and cache journal-button link lookups until Notes or Scenes change.
- Expand automated import/export and browser regressions. Live Foundry and multiplayer verification remains separate.

## 0.6.5 - 2026-10-18

- Add vehicle promotion to permanent Actors while preserving functioning vehicle prototype tokens and seat layouts.
- Style vehicle and patrol editors consistently with MookMaker, and remember the patrol widget's last position.
- Match vehicle HUD icon sizing and spacing to native controls; add custom colors and optional Combat Tools color matching.
- Open POI journals from right-click controls and Token-layer double-clicks; retain Note configuration on Journal Notes-layer double-clicks.
- Add Pan to Note at the top of POI journals. Players pan only on their current scene; GMs can view the associated scene first.
- Add JSON import/export for scene Notes and linked journals, with editable named journal sections, separate image paths, link remapping, and legacy HTML import support.
- Remove GM Notes from the default POI template and hover choices, including existing default templates. Combine template selection and hover fields in Map POI Defaults and remove obsolete page selectors.
- Improve malformed-hazard diagnostics and restrict automatic hazard validation, detection, and maintenance to the currently viewed scene.
- Automated source, runtime, and browser checks remain separate from live Foundry and multiplayer verification.

## 0.6.0 - 2026-10-17

- Add live modular scene building with named tile collections, placement, rotation, expansion, shrinking, Undo, and persistent browser thumbnails for static and animated tiles.
- Add Loop, Back & Forth, and Random Region patrols with compact scene controls, configurable movement and pauses, vehicle-aware routing, traffic waits, and rider synchronization.
- Add vehicle artwork, footprint, facing, seat layout, boarding, exit, and player driving controls.
- Add scene POIs with searchable icons, journal-backed hover fields, live journal updates, pin editing, and bulk styling.
- Add scene-stored hazards with GM-confirmed activations, default armed hazard Actors, Regions, access points, and Combat Tools attack/damage/effect integration.
- Refine scene importing, shared review settings, map scale, thumbnail handling, directory buttons, MookMaker workflows, and access-point management.
- Remove obsolete module migration and legacy storage paths. Preserve native Foundry document behavior and GM permissions.
- Automated source, runtime, and browser checks are separate from live Foundry and multiplayer verification.


## 0.2.6 - 2026-10-08

- Remove default-template identity from promoted Actors and exclude promoted Actors from template lookup.
- Keep failed or cancelled default-template Item upgrades retryable.
- Wait for confirmed Purge to finish before refreshing the MookMaker form.
- Rematch foreground, tile, token and sound assets when switching JSON preview to editing.
- Verify token linking before reporting promotion success; remove an unused Actor when linking is cancelled.
- Add regressions for all five defects. Live Foundry verification remains pending.

## 0.2.5 - 2026-10-08

- Guard Apply, Purge and Promote against overlapping operations on the same token within a client.
- Delete unfinished Scene imports after failure; retain completed Scenes and preserve retry state when cleanup itself fails. Import original JSON before applying overrides.
- Preserve moved and current-version Mook templates, including intentionally empty templates; bound default-template fetches.
- Isolate feature loading/registration and run ready tasks independently.
- Filter and batch Scanner refreshes; resolve referenced documents without scanning the entire world on every panel render.
- Add cancellable folder scanning and media preparation, bounded reads, and four concurrent JSON reads.
- Move MookMaker markup into Handlebars and split view data, typed input validation, and event wiring.
- Expand failure, rollback, cancellation, startup-isolation and rendered-form regressions. Live Foundry and multiplayer verification remains pending.

## 0.2.4 - 2026-10-08

- Save in two phases: import untouched original JSON using Foundry's native import, then apply overrides through native updates.
- Update only changed supported fields; preserve the imported settings, flags, and embedded data outside those overrides. Background assignments also happen after import.
- Apply embedded asset rematches and create selected overlay tiles after the native import. Retrying an override failure reuses the same Scene.
- Verify original import payloads, import/update ordering, minimal override updates, overlay creation, and failed-override retry in browser regressions. Live-world verification remains pending.

## 0.2.3 - 2026-10-08

- Restore JSON-first choice: import according to JSON or make changes. Review uses imported values; unchanged imports keep the JSON Scene name and settings.
- Give each map layout an explicit Scene JSON assignment, allowing several variants to reuse one JSON. Discover all exports in conventional Foundry folders, including generically named files.
- Use Foundry's asynchronous `Scene.fromImport()` for migration and `scene.importFromJSON()` for saving complete Scene data. Remove custom field stripping; Foundry owns import identity/state policies.
- Show source files, embedded-content counts, imported walls, and light-source markers in the preview. Explicit map assignments replace the background source; other JSON data remains intact in unchanged mode.
- Reuse pending destination documents when native import fails, avoiding duplicates on retry. Add four-variant/two-JSON, full-payload, preview, and import-retry browser regressions. Live-world persistence remains unverified.

## 0.2.2 - 2026-10-08

- Move all selection/review controls into one native Handlebars template with final field names and automatic escaping. Remove generated form HTML, regex field rewriting, and per-scene builder closures.
- Keep matching/ranking intact; use plain selection and prepared Scene data with one validated Scene builder.
- Mark saved scenes and disable their controls after a partial batch save, preserving unsaved values for retry.
- Render the real Handlebars template in browser tests and verify partial-save retry without duplicate Scenes. Live-world persistence remains unverified.

## 0.2.1 - 2026-10-08

- Render final per-scene input names before Foundry attaches form listeners, and read creation values directly from the registered form.
- Support Foundry's root form element during selection setup. Validate required numeric values before Scene creation instead of converting missing fields to zero.
- Match the browser fixture to Foundry's form root and reject invalid Scene dimensions/grid values. Verify the cached native v12 serializer in an isolated browser; live-world persistence remains unverified.

## 0.2.0 - 2026-10-08

- Consolidate folder discovery and creation, including renamed folders identified by legacy MookMaker flags.
- Use a single native Quick Scene Importer window for batch review, shared lighting/vision, per-scene overrides, overlays, validation and creation. Keep failed imports open and retry only unsaved scenes.
- Filter unrelated JSON/media candidates before loading and rendering; retain native file-picker overrides.
- Restore native Foundry types and explicit Scanner data models; remove untyped globals and redundant startup checks.
- Reduce the public API to openSceneCreator and netArchScanner; remove duplicate Scanner aliases and empty/internal API entries.
- Consolidate browser fixtures and run startup and import contract checks in CI. Actual live-world persistence remains unverified.

## 0.1.3 - 2026-10-08

- Remove all scanner global and constructor proxy wrappers; use Foundry globals directly.
- Route scene importer buttons and Enter through native Dialog submission, preserving validation and cancellation.
- Create SceneTools/Imported Scenes folders when the GM loads the world.

## 0.1.2 - 2026-10-08

- Fix module startup failing before hook registration: use Foundry's lexical global classes and services instead of assuming they are globalThis properties. Add a browser regression that runs init and ready with lexical globals and verifies the sidebar button and MookMaker/AP provisioning.

## 0.1.1 - 2026-10-08

- Fix the missing Quick Scene Importer button by supporting native sidebar header actions, the generic sidebar render hook, and already-rendered Scenes sidebars. Prevent duplicate buttons and retain GM-only visibility.

## 0.1.0 - 2026-10-08

- Initialize the TypeScript Foundry v12 module scaffold using Combat Tools tooling conventions.
- Add the GM Quick Scene Importer: native map picker, recursive nearby import discovery, Foundry Scene/Universal VTT import, editable grid suggestions and preview, lighting defaults, and opt-in overlays.
- Add convention-aware regex matching, all-variant imports, Static/Animated/Both Scene choices, and closely matching overlay/foreground images and videos.
- Consolidate MookMaker v0.93.4 and NetArch Scanner v0.9.0 functionality, source, assets, documentation, and regressions; port scanner runtime to TypeScript.
- Use `pneuma-scenetools` for integrated module paths/storage and document-type-specific `SceneTools` world folders with the requested child names.

