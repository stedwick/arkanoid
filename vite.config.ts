import { defineConfig } from "vite";

const CRAZYGAMES_SDK = '<script src="https://sdk.crazygames.com/crazygames-sdk-v3.js"></script>';

export default defineConfig(({ mode }) => ({
  base: "./",
  build: {
    outDir: mode === "crazygames" ? "dist-crazygames" : "dist",
  },
  plugins: [
    {
      name: "crazygames-sdk",
      transformIndexHtml(html) {
        if (mode !== "crazygames") return html;
        return html.replace("</head>", `    ${CRAZYGAMES_SDK}\n  </head>`);
      },
    },
  ],
}));
