import appConfig from "./app.config.js";

export default {
  packagerConfig: {
    name: appConfig.appName,
    executableName: appConfig.appSlug,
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
      },
    },
    {
      name: "@electron-forge/maker-zip",
      platforms: ["win32", "darwin", "linux"],
    },
  ],
};
