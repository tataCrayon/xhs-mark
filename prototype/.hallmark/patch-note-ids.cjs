// One-shot: give every note card and every tree note row the same stable id, so the tree, the
// card grid and the manager's actions all address one entity instead of matching on titles.
// Idempotent; safe to rerun.
const fs = require('node:fs');
const path = require('node:path');

const file = path.join(__dirname, '..', 'manager.html');
let html = fs.readFileSync(file, 'utf8');

const strip = attrs => attrs
  .replace(/\sdata-note-id="[^"]*"/g, '')
  .replace(/\sdata-tags="[^"]*"/g, '');

// Pass 1: cards own the ids. The tag list becomes machine-readable so a filter can read it.
const titles = [];
const legitTags = /<div class="notecard__tags">([\s\S]*?)<\/div>/;
let index = 0;
html = html.replace(/<a class="notecard"([^>]*)>([\s\S]*?)<\/a>/g, (whole, attrs, body) => {
  index += 1;
  const id = `n${index}`;
  const title = /<p class="notecard__title">([^<]+)<\/p>/.exec(body)?.[1]?.trim() || '';
  const tags = [...(/<div class="notecard__tags">([\s\S]*?)<\/div>/.exec(body)?.[1] || '')
    .matchAll(/<span class="tag tag--live">([^<]+)<\/span>/g)].map(match => match[1].trim());
  titles.push({ id, title });
  return `<a class="notecard" data-note-id="${id}" data-tags="${tags.join(',')}"${strip(attrs)}>${body}</a>`;
});

// Pass 2: match each tree note row to its card by title, then let the id carry the link.
const byTitle = new Map(titles.map(entry => [entry.title, entry.id]));
const unmatched = [];
let rows = 0;
html = html.replace(/<a class="node node--note"([^>]*)>([\s\S]*?)<\/a>/g, (whole, attrs, body) => {
  const title = /<span class="node__name">([^<]+)<\/span>/.exec(body)?.[1]?.trim() || '';
  const id = byTitle.get(title);
  if (!id) { unmatched.push(title); return whole; }
  rows += 1;
  return `<a class="node node--note" data-note-id="${id}"${strip(attrs)}>${body}</a>`;
});

fs.writeFileSync(file, html, 'utf8');
console.log(JSON.stringify({ cards: titles.length, rows, unmatched }, null, 1));
if (unmatched.length || rows !== titles.length) process.exitCode = 1;
