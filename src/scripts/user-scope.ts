// The pinned Foundry declarations omit v13 user scope. Use the native parameter type at registration only.
export type NativeSettingScope = NonNullable<Parameters<NonNullable<typeof game.settings>["register"]>[2]["scope"]>;
