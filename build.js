// Inline core.js and frozen eval results into a single self-contained index.html
const fs = require('fs');
const core = fs.readFileSync(__dirname + '/core.js', 'utf8');
const ev = fs.readFileSync(__dirname + '/eval_results.json', 'utf8');
let html = fs.readFileSync(__dirname + '/app.html', 'utf8');
html = html.replace('/*CORE*/', () => core).replace('/*EVAL*/null', () => ev.trim());
fs.mkdirSync(__dirname + '/dist', { recursive: true });
fs.writeFileSync(__dirname + '/dist/index.html', html);
console.log('built dist/index.html', html.length, 'bytes');
