import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {defineConfig} from 'vite';
import {viteStaticCopy} from 'vite-plugin-static-copy';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export default defineConfig({
	optimizeDeps: {
		entries: ['index.html', 'feature_test.html', 'example/index.js', 'example/feature_test.js'],
	},
	build: {
		outDir: 'dist',
		emptyOutDir: true,
		sourcemap: true,
		minify: false,
		lib: {
			entry: path.resolve(__dirname, 'src/potree_module.js'),
			formats: ['es'],
			fileName: () => 'potree_module.js',
		},
		rollupOptions: {
			external: ['three', '@tweenjs/tween.js', 'proj4'],
		},
	},
	plugins: [
		{
			name: 'html-rewrite',
			configureServer(server) {
				server.middlewares.use((req, res, next) => {
					if (req.url === '/feature_test') {
						req.url = '/feature_test.html';
					} else if (req.url === '/catalogue') {
						req.url = '/catalogue.html';
					} else if (req.url === '/api/catalogue') {
						const exampleDir = path.resolve(__dirname, 'example');
						const thumbDir = path.resolve(exampleDir, 'thumbnails');
						const thumbFiles = fs.existsSync(thumbDir) ? new Set(fs.readdirSync(thumbDir)) : new Set();

						const findThumb = (base) => {
							for (const ext of ['.png', '.jpg', '.jpeg', '.webp']) {
								if (thumbFiles.has(base + ext)) {
									return `/example/thumbnails/${encodeURIComponent(base + ext)}`;
								}
							}
							return null;
						};

						const formatLabel = (filename) => filename
							.replace(/\.html$/i, '')
							.replace(/[_-]+/g, ' ')
							.replace(/\b\w/g, c => c.toUpperCase());

						const categorize = (filename) => {
							const lower = filename.toLowerCase();
							if (lower.startsWith('extra_attributes')) return 'Extra Attributes';
							if (lower.startsWith('cesium')) return 'Cesium';
							if (lower.startsWith('ept') || lower.startsWith('copc') || lower.includes('las') || lower.includes('laz') || lower === 'arena4d.html') return 'Formats / EPT';
							if (lower.startsWith('vr_')) return 'VR';
							return 'General';
						};

						const items = [
							{
								label: 'Basic Example',
								file: 'index.html (example/index.js)',
								url: '/index.html',
								thumb: findThumb('viewer'),
								category: 'Featured',
								featured: true,
							},
							{
								label: 'Feature Test Suite',
								file: 'feature_test.html (example/feature_test.js)',
								url: '/feature_test.html',
								thumb: null,
								category: 'Featured',
								featured: true,
							},
						];

						if (fs.existsSync(exampleDir)) {
							const files = fs.readdirSync(exampleDir)
								.filter(f => f.toLowerCase().endsWith('.html'))
								.sort((a, b) => a.localeCompare(b));

							for (const file of files) {
								const base = file.replace(/\.html$/i, '');
								items.push({
									label: formatLabel(file),
									file: `example/${file}`,
									url: `/example/${encodeURIComponent(file)}`,
									thumb: findThumb(base),
									category: categorize(file),
									featured: false,
								});
							}
						}

						res.setHeader('Content-Type', 'application/json');
						res.end(JSON.stringify({items}));
						return;
					} else if (req.url === '/api/geojson') {
						const pcDir = path.resolve(__dirname, 'pointclouds');
						const items = [];
						const walk = (dir, relBase) => {
							if (!fs.existsSync(dir)) return;
							for (const entry of fs.readdirSync(dir, {withFileTypes: true})) {
								const full = path.join(dir, entry.name);
								const rel = relBase ? `${relBase}/${entry.name}` : entry.name;
								if (entry.isDirectory()) {
									walk(full, rel);
								} else if (entry.name.toLowerCase().endsWith('.geojson')) {
									items.push({
										name: entry.name,
										file: `pointclouds/${rel}`,
										url: `../pointclouds/${rel.split('/').map(encodeURIComponent).join('/')}`,
									});
								}
							}
						};
						walk(pcDir, '');
						items.sort((a, b) => a.name.localeCompare(b.name));
						res.setHeader('Content-Type', 'application/json');
						res.end(JSON.stringify({items}));
						return;
					}
					next();
				});
			},
		},
		viteStaticCopy({
			targets: [
				{src: 'src/viewer/potree.css', dest: 'potree'},

				{src: 'src/viewer/*.html', dest: 'potree'},

				{src: 'src/lines/**/*', dest: 'lines'},
				{src: 'example/workers/**/*', dest: 'workers'},
				{src: 'resources/**/*', dest: 'resources'},
				{src: 'resources/**/*', dest: 'potree/resources'},
				{src: 'examples/resources/**/*', dest: 'resources'},
				{src: 'examples/resources/**/*', dest: 'potree/resources'},
			],
		}),
	],
});
