// vite.config.mjs
import path from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig } from "file:///S:/deepmatrix/dm-potree/node_modules/vite/dist/node/index.js";
import { viteStaticCopy } from "file:///S:/deepmatrix/dm-potree/node_modules/vite-plugin-static-copy/dist/index.js";
var __vite_injected_original_import_meta_url = "file:///S:/deepmatrix/dm-potree/vite.config.mjs";
var __filename = fileURLToPath(__vite_injected_original_import_meta_url);
var __dirname = path.dirname(__filename);
var vite_config_default = defineConfig({
  optimizeDeps: {
    entries: ["index.html", "feature_test.html", "example/index.js", "example/feature_test.js"]
  },
  build: {
    outDir: "dist",
    emptyOutDir: true,
    sourcemap: true,
    minify: false,
    lib: {
      entry: path.resolve(__dirname, "src/potree_module.js"),
      formats: ["es"],
      fileName: () => "potree_module.js"
    },
    rollupOptions: {
      external: ["three", "@tweenjs/tween.js", "proj4"]
    }
  },
  plugins: [
    {
      name: "html-rewrite",
      configureServer(server) {
        server.middlewares.use((req, res, next) => {
          if (req.url === "/feature_test") {
            req.url = "/feature_test.html";
          }
          next();
        });
      }
    },
    viteStaticCopy({
      targets: [
        { src: "src/viewer/potree.css", dest: "potree" },
        { src: "src/viewer/*.html", dest: "potree" },
        { src: "src/lines/**/*", dest: "lines" },
        { src: "example/workers/**/*", dest: "workers" },
        { src: "resources/**/*", dest: "resources" },
        { src: "resources/**/*", dest: "potree/resources" },
        { src: "examples/resources/**/*", dest: "resources" },
        { src: "examples/resources/**/*", dest: "potree/resources" }
      ]
    })
  ]
});
export {
  vite_config_default as default
};
//# sourceMappingURL=data:application/json;base64,ewogICJ2ZXJzaW9uIjogMywKICAic291cmNlcyI6IFsidml0ZS5jb25maWcubWpzIl0sCiAgInNvdXJjZXNDb250ZW50IjogWyJjb25zdCBfX3ZpdGVfaW5qZWN0ZWRfb3JpZ2luYWxfZGlybmFtZSA9IFwiUzpcXFxcZGVlcG1hdHJpeFxcXFxkbS1wb3RyZWVcIjtjb25zdCBfX3ZpdGVfaW5qZWN0ZWRfb3JpZ2luYWxfZmlsZW5hbWUgPSBcIlM6XFxcXGRlZXBtYXRyaXhcXFxcZG0tcG90cmVlXFxcXHZpdGUuY29uZmlnLm1qc1wiO2NvbnN0IF9fdml0ZV9pbmplY3RlZF9vcmlnaW5hbF9pbXBvcnRfbWV0YV91cmwgPSBcImZpbGU6Ly8vUzovZGVlcG1hdHJpeC9kbS1wb3RyZWUvdml0ZS5jb25maWcubWpzXCI7aW1wb3J0IHBhdGggZnJvbSAnbm9kZTpwYXRoJztcclxuaW1wb3J0IHtmaWxlVVJMVG9QYXRofSBmcm9tICdub2RlOnVybCc7XHJcbmltcG9ydCB7ZGVmaW5lQ29uZmlnfSBmcm9tICd2aXRlJztcclxuaW1wb3J0IHt2aXRlU3RhdGljQ29weX0gZnJvbSAndml0ZS1wbHVnaW4tc3RhdGljLWNvcHknO1xyXG5cclxuY29uc3QgX19maWxlbmFtZSA9IGZpbGVVUkxUb1BhdGgoaW1wb3J0Lm1ldGEudXJsKTtcclxuY29uc3QgX19kaXJuYW1lID0gcGF0aC5kaXJuYW1lKF9fZmlsZW5hbWUpO1xyXG5cclxuZXhwb3J0IGRlZmF1bHQgZGVmaW5lQ29uZmlnKHtcclxuXHRvcHRpbWl6ZURlcHM6IHtcclxuXHRcdGVudHJpZXM6IFsnaW5kZXguaHRtbCcsICdmZWF0dXJlX3Rlc3QuaHRtbCcsICdleGFtcGxlL2luZGV4LmpzJywgJ2V4YW1wbGUvZmVhdHVyZV90ZXN0LmpzJ10sXHJcblx0fSxcclxuXHRidWlsZDoge1xyXG5cdFx0b3V0RGlyOiAnZGlzdCcsXHJcblx0XHRlbXB0eU91dERpcjogdHJ1ZSxcclxuXHRcdHNvdXJjZW1hcDogdHJ1ZSxcclxuXHRcdG1pbmlmeTogZmFsc2UsXHJcblx0XHRsaWI6IHtcclxuXHRcdFx0ZW50cnk6IHBhdGgucmVzb2x2ZShfX2Rpcm5hbWUsICdzcmMvcG90cmVlX21vZHVsZS5qcycpLFxyXG5cdFx0XHRmb3JtYXRzOiBbJ2VzJ10sXHJcblx0XHRcdGZpbGVOYW1lOiAoKSA9PiAncG90cmVlX21vZHVsZS5qcycsXHJcblx0XHR9LFxyXG5cdFx0cm9sbHVwT3B0aW9uczoge1xyXG5cdFx0XHRleHRlcm5hbDogWyd0aHJlZScsICdAdHdlZW5qcy90d2Vlbi5qcycsICdwcm9qNCddLFxyXG5cdFx0fSxcclxuXHR9LFxyXG5cdHBsdWdpbnM6IFtcclxuXHRcdHtcclxuXHRcdFx0bmFtZTogJ2h0bWwtcmV3cml0ZScsXHJcblx0XHRcdGNvbmZpZ3VyZVNlcnZlcihzZXJ2ZXIpIHtcclxuXHRcdFx0XHRzZXJ2ZXIubWlkZGxld2FyZXMudXNlKChyZXEsIHJlcywgbmV4dCkgPT4ge1xyXG5cdFx0XHRcdFx0aWYgKHJlcS51cmwgPT09ICcvZmVhdHVyZV90ZXN0Jykge1xyXG5cdFx0XHRcdFx0XHRyZXEudXJsID0gJy9mZWF0dXJlX3Rlc3QuaHRtbCc7XHJcblx0XHRcdFx0XHR9XHJcblx0XHRcdFx0XHRuZXh0KCk7XHJcblx0XHRcdFx0fSk7XHJcblx0XHRcdH0sXHJcblx0XHR9LFxyXG5cdFx0dml0ZVN0YXRpY0NvcHkoe1xyXG5cdFx0XHR0YXJnZXRzOiBbXHJcblx0XHRcdFx0e3NyYzogJ3NyYy92aWV3ZXIvcG90cmVlLmNzcycsIGRlc3Q6ICdwb3RyZWUnfSxcclxuXHJcblx0XHRcdFx0e3NyYzogJ3NyYy92aWV3ZXIvKi5odG1sJywgZGVzdDogJ3BvdHJlZSd9LFxyXG5cclxuXHRcdFx0XHR7c3JjOiAnc3JjL2xpbmVzLyoqLyonLCBkZXN0OiAnbGluZXMnfSxcclxuXHRcdFx0XHR7c3JjOiAnZXhhbXBsZS93b3JrZXJzLyoqLyonLCBkZXN0OiAnd29ya2Vycyd9LFxyXG5cdFx0XHRcdHtzcmM6ICdyZXNvdXJjZXMvKiovKicsIGRlc3Q6ICdyZXNvdXJjZXMnfSxcclxuXHRcdFx0XHR7c3JjOiAncmVzb3VyY2VzLyoqLyonLCBkZXN0OiAncG90cmVlL3Jlc291cmNlcyd9LFxyXG5cdFx0XHRcdHtzcmM6ICdleGFtcGxlcy9yZXNvdXJjZXMvKiovKicsIGRlc3Q6ICdyZXNvdXJjZXMnfSxcclxuXHRcdFx0XHR7c3JjOiAnZXhhbXBsZXMvcmVzb3VyY2VzLyoqLyonLCBkZXN0OiAncG90cmVlL3Jlc291cmNlcyd9LFxyXG5cdFx0XHRdLFxyXG5cdFx0fSksXHJcblx0XSxcclxufSk7XHJcbiJdLAogICJtYXBwaW5ncyI6ICI7QUFBK1AsT0FBTyxVQUFVO0FBQ2hSLFNBQVEscUJBQW9CO0FBQzVCLFNBQVEsb0JBQW1CO0FBQzNCLFNBQVEsc0JBQXFCO0FBSCtILElBQU0sMkNBQTJDO0FBSzdNLElBQU0sYUFBYSxjQUFjLHdDQUFlO0FBQ2hELElBQU0sWUFBWSxLQUFLLFFBQVEsVUFBVTtBQUV6QyxJQUFPLHNCQUFRLGFBQWE7QUFBQSxFQUMzQixjQUFjO0FBQUEsSUFDYixTQUFTLENBQUMsY0FBYyxxQkFBcUIsb0JBQW9CLHlCQUF5QjtBQUFBLEVBQzNGO0FBQUEsRUFDQSxPQUFPO0FBQUEsSUFDTixRQUFRO0FBQUEsSUFDUixhQUFhO0FBQUEsSUFDYixXQUFXO0FBQUEsSUFDWCxRQUFRO0FBQUEsSUFDUixLQUFLO0FBQUEsTUFDSixPQUFPLEtBQUssUUFBUSxXQUFXLHNCQUFzQjtBQUFBLE1BQ3JELFNBQVMsQ0FBQyxJQUFJO0FBQUEsTUFDZCxVQUFVLE1BQU07QUFBQSxJQUNqQjtBQUFBLElBQ0EsZUFBZTtBQUFBLE1BQ2QsVUFBVSxDQUFDLFNBQVMscUJBQXFCLE9BQU87QUFBQSxJQUNqRDtBQUFBLEVBQ0Q7QUFBQSxFQUNBLFNBQVM7QUFBQSxJQUNSO0FBQUEsTUFDQyxNQUFNO0FBQUEsTUFDTixnQkFBZ0IsUUFBUTtBQUN2QixlQUFPLFlBQVksSUFBSSxDQUFDLEtBQUssS0FBSyxTQUFTO0FBQzFDLGNBQUksSUFBSSxRQUFRLGlCQUFpQjtBQUNoQyxnQkFBSSxNQUFNO0FBQUEsVUFDWDtBQUNBLGVBQUs7QUFBQSxRQUNOLENBQUM7QUFBQSxNQUNGO0FBQUEsSUFDRDtBQUFBLElBQ0EsZUFBZTtBQUFBLE1BQ2QsU0FBUztBQUFBLFFBQ1IsRUFBQyxLQUFLLHlCQUF5QixNQUFNLFNBQVE7QUFBQSxRQUU3QyxFQUFDLEtBQUsscUJBQXFCLE1BQU0sU0FBUTtBQUFBLFFBRXpDLEVBQUMsS0FBSyxrQkFBa0IsTUFBTSxRQUFPO0FBQUEsUUFDckMsRUFBQyxLQUFLLHdCQUF3QixNQUFNLFVBQVM7QUFBQSxRQUM3QyxFQUFDLEtBQUssa0JBQWtCLE1BQU0sWUFBVztBQUFBLFFBQ3pDLEVBQUMsS0FBSyxrQkFBa0IsTUFBTSxtQkFBa0I7QUFBQSxRQUNoRCxFQUFDLEtBQUssMkJBQTJCLE1BQU0sWUFBVztBQUFBLFFBQ2xELEVBQUMsS0FBSywyQkFBMkIsTUFBTSxtQkFBa0I7QUFBQSxNQUMxRDtBQUFBLElBQ0QsQ0FBQztBQUFBLEVBQ0Y7QUFDRCxDQUFDOyIsCiAgIm5hbWVzIjogW10KfQo=
