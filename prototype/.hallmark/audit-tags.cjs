const fs = require('fs');
const void_ = new Set(['area','base','br','col','embed','hr','img','input','link','meta','param','source','track','wbr','path','circle','rect','line','polygon','polyline','ellipse','use','stop']);
for (const f of ['side-panel','manager','reader','inject','dialogs','states']) {
  const s = fs.readFileSync(`prototype/${f}.html`, 'utf8');
  const stack = [];
  const problems = [];
  const re = /<(\/?)([a-zA-Z][a-zA-Z0-9-]*)([^>]*?)(\/?)>/g;
  let m;
  while ((m = re.exec(s))) {
    const [, closing, rawName, attrs, selfClose] = m;
    const name = rawName.toLowerCase();
    if (name === '!doctype' || void_.has(name) || selfClose === '/') continue;
    if (!closing) stack.push({ name, at: m.index });
    else {
      const top = stack.pop();
      if (!top || top.name !== name) problems.push(`</${name}> at ${m.index} but open was ${top ? top.name + ' at ' + top.at : 'none'}`);
    }
  }
  stack.forEach(t => problems.push(`unclosed <${t.name}> at ${t.at}`));
  console.log(`${f}.html | ${problems.length ? problems.slice(0,5).join(' | ') : 'balanced'}`);
}
