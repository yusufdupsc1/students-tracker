import type { StorybookConfig } from "@storybook/react-vite";

const config: StorybookConfig = {
  stories: [
    "../src/components/atoms/**/*.stories.@(ts|tsx)",
    "../src/components/molecules/**/*.stories.@(ts|tsx)",
  ],
  addons: ["@storybook/addon-essentials", "@storybook/addon-a11y"],
  framework: {
    name: "@storybook/react-vite",
    options: {},
  },
  viteFinal: (viteConfig) => {
    viteConfig.plugins = (viteConfig.plugins ?? []).filter((plugin) => {
      if (!plugin) return true;
      const pluginsList = Array.isArray(plugin) ? plugin : [plugin];
      return !pluginsList.some(
        (p) =>
          p &&
          typeof p === "object" &&
          "name" in p &&
          typeof p.name === "string" &&
          p.name.startsWith("vite-plugin-pwa"),
      );
    });
    return viteConfig;
  },
};

export default config;
