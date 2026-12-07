import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { qrcode } from 'vite-plugin-qrcode'

const apiProxyTarget = process.env.VITE_PROXY_TARGET ?? "http://localhost:4000";

export default defineConfig({
  plugins: [react(), tailwindcss(), qrcode(), {
    name: "offline-app-shell",
    generateBundle(_, bundle) {
      const assets = Object.keys(bundle).filter((name) => /\.(?:js|css)$/.test(name)).sort();
      const version = createHash("sha256").update(assets.join("\n")).digest("hex").slice(0, 16);
      const template = readFileSync(new URL("./public/sw.js", import.meta.url), "utf8");
      this.emitFile({
        type: "asset",
        fileName: "sw.js",
        source: template.replaceAll("v13-dev", version)
          .replace("/* built assets */", assets.map((name) => JSON.stringify("/" + name)).join(", "))
      });
    }
  }],
  server: {
    host: true,
    port: 5173,
    proxy: {
      "/api": apiProxyTarget,
      "/graphql": apiProxyTarget,
      "/socket.io": { target: apiProxyTarget, ws: true }
    }
  },
  preview: {
    host: true,
    port: 5173,
    proxy: {
      "/api": apiProxyTarget,
      "/graphql": apiProxyTarget,
      "/socket.io": { target: apiProxyTarget, ws: true }
    }
  },
  build: {
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            { name: "vendor-tensorflow-layers", test: /node_modules[\\/]@tensorflow[\\/]tfjs-layers[\\/]/, priority: 60 },
            { name: "vendor-tensorflow-core", test: /node_modules[\\/]@tensorflow[\\/]tfjs-core[\\/]/, priority: 59 },
            { name: "vendor-tensorflow-webgl", test: /node_modules[\\/]@tensorflow[\\/]tfjs-backend-webgl[\\/]/, priority: 58 },
            { name: "vendor-tensorflow-converter", test: /node_modules[\\/]@tensorflow[\\/]tfjs-converter[\\/]/, priority: 57 },
            { name: "vendor-tensorflow", test: /node_modules[\\/]@tensorflow[\\/]/, priority: 50 },
            { name: "vendor-firebase", test: /node_modules[\\/](@firebase|firebase)[\\/]/, priority: 40 },
            { name: "vendor-maps", test: /node_modules[\\/](leaflet|react-leaflet)[\\/]/, priority: 35 },
            { name: "vendor-motion", test: /node_modules[\\/]framer-motion[\\/]/, priority: 30 }
          ]
        }
      }
    }
  }
});
