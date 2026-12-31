// Static hosts such as GitHub Pages answer an unknown path with 404.html.
// The customer link (/q/<code>) is such a path, so 404.html is the app itself.
import { copyFileSync } from 'node:fs';

copyFileSync('dist/index.html', 'dist/404.html');
