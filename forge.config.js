import appConfig from "./app.config.js";

export default {
  packagerConfig: {
    name: appConfig.appName,
    executableName: appConfig.appSlug,
    icon: "./electron/assets/icon",
    asar: true,
    ignore: [
      /^\/src($|\/)/,
      /^\/out($|\/)/,
      /^\/vite\.config\.ts$/,
      /^\/tsconfig\.json$/,
      /^\/postcss\.config\.mjs$/,
    ],
  },
  rebuildConfig: {},
  makers: [
    {
      name: "@electron-forge/maker-squirrel",
      config: {
        name: appConfig.appSlug,
        authors: appConfig.appName,
        description: appConfig.appDescription,
        setupIcon: "./electron/assets/icon.ico",
      },
    },
    {
      name: "@electron-forge/maker-zip",
      platforms: ["win32", "darwin", "linux"],
    },
  ],
};
