import type { Preview } from "@storybook/react";
import { useEffect } from "react";
import "../src/index.css";

const preview: Preview = {
  globalTypes: {
    theme: {
      description: "Light / Dark theme toggle",
      defaultValue: "light",
      toolbar: {
        title: "Theme",
        icon: "mirror",
        items: [
          { value: "light", title: "লাইট (Light)" },
          { value: "dark", title: "ডার্ক (Dark)" },
        ],
        dynamicTitle: true,
      },
    },
  },
  decorators: [
    (Story, context) => {
      const theme = (context.globals.theme as string) ?? "light";

      useEffect(() => {
        document.documentElement.lang = "bn";
        document.documentElement.classList.toggle("dark", theme === "dark");
      }, [theme]);

      return (
        <div
          lang="bn"
          className={`${theme === "dark" ? "dark bg-slate-950 text-slate-100" : "bg-surface text-text-primary"} p-4 rounded-xl min-h-[120px]`}
        >
          <Story />
        </div>
      );
    },
  ],
  parameters: {
    controls: {
      matchers: {
        color: /(background|color)$/i,
        date: /Date$/i,
      },
    },
    a11y: {
      test: "error",
    },
  },
};

export default preview;
