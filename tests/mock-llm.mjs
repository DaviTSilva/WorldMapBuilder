// A fake OpenAI-compatible server for offline tests. It recognises each analysis stage by a phrase of
// its prompt and answers with canned content. The first "world" answer contains deliberate mistakes
// (a capital in the sea, a city far offshore, a river that ends inland) so that the deterministic
// autofix and the validate -> repair loop are both exercised.
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';

const EXAMPLE = new URL('../examples/vesper/world.json', import.meta.url);

const DIGEST = {
  worldName: 'Vesper',
  language: 'pt-BR',
  nations: [{ id: 'aldrenor', name: 'Aldrenor' }],
  places: [],
  constraints: [],
  contradictions: [],
  gaps: [],
  suggestedStyle: 'fantasy-parchment',
  artDirection: 'test',
};

function brokenWorld(good) {
  const bad = structuredClone(good);
  Object.assign(
    bad.cities.find(c => c.id === 'aldren'),
    { x: 30, y: 2 },
  ); // just off the north coast
  bad.cities.push({
    id: 'ghost',
    name: 'Ghost',
    x: 50,
    y: 1,
    nation: 'aldrenor',
    side: 'right',
    reason: 'x',
  });
  bad.rivers[2].path.pop();
  bad.rivers[2].path.push([26, 30]); // the mouth is now inland
  return bad;
}

/** @returns {Promise<{ url: string, calls: string[], close: () => void }>} */
export function startMock() {
  const good = JSON.parse(readFileSync(EXAMPLE, 'utf8'));
  const calls = [];
  const answer = prompt => {
    if (prompt.includes('Read the STORY given above')) return ['digest', JSON.stringify(DIGEST)];
    if (prompt.includes('Design the geography')) return ['design', '# Geography\n\n(mock design)'];
    if (prompt.includes('Convert the approved geography'))
      return ['world', '```json\n' + JSON.stringify(brokenWorld(good)) + '\n```'];
    if (prompt.includes('failed automatic validation')) return ['repair', JSON.stringify(good)];
    return ['unknown', '{}'];
  };
  const server = createServer((req, res) => {
    let body = '';
    req.on('data', d => (body += d));
    req.on('end', () => {
      const prompt = JSON.parse(body)
        .messages.map(m => m.content)
        .join('\n');
      const [stage, content] = answer(prompt);
      calls.push(stage);
      res.setHeader('content-type', 'application/json');
      res.end(JSON.stringify({ choices: [{ message: { content } }] }));
    });
  });
  return new Promise(ready =>
    server.listen(0, '127.0.0.1', () =>
      ready({
        url: `http://127.0.0.1:${server.address().port}/v1`,
        calls,
        close: () => server.close(),
      }),
    ),
  );
}
