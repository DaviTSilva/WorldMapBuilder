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

const CRITIQUE = {
  verdict: 'revise',
  looksLikeAPlace: 5,
  scores: { coast: 4 },
  findings: [
    { severity: 'low', category: 'labels', problem: 'small', fix: 'compose' },
    {
      severity: 'high',
      category: 'coast',
      where: 'west [0, 0, 20, 20]',
      problem: 'straight',
      fix: 'world',
      suggestion: 'add bays',
    },
  ],
};

/**
 * @param {{ terrain?: object }} [options]  terrain: the world answer carries this terrain plan and no
 *   drawn land, rivers or biomes (the terrain-first answer); the repair answer is the good world
 * @returns {Promise<{ url: string, calls: string[], prompts: string[], images: number[], close: () => void }>}
 */
export function startMock({ terrain } = {}) {
  const good = JSON.parse(readFileSync(EXAMPLE, 'utf8'));
  const planned = terrain && {
    ...good,
    terrain,
    ...Object.fromEntries(
      ['land', 'islands', 'mountains', 'volcanoes', 'rivers', 'lakes', 'biomes'].map(k => [k, []]),
    ),
  };
  const calls = [],
    prompts = [];
  const images = []; // image parts per request
  const answer = prompt => {
    if (prompt.includes('Read the STORY given above')) return ['digest', JSON.stringify(DIGEST)];
    if (prompt.includes('Design the geography')) return ['design', '# Geography\n\n(mock design)'];
    if (prompt.includes('Convert the approved geography'))
      return ['world', '```json\n' + JSON.stringify(planned || brokenWorld(good)) + '\n```'];
    if (prompt.includes('failed automatic validation')) return ['repair', JSON.stringify(good)];
    if (prompt.includes('A reviewer looked at the map'))
      return ['critique-repair', JSON.stringify(good)];
    if (prompt.includes('looks like a real place')) return ['critique', JSON.stringify(CRITIQUE)];
    return ['unknown', '{}'];
  };
  const server = createServer((req, res) => {
    let body = '';
    req.on('data', d => (body += d));
    req.on('end', () => {
      const parts = JSON.parse(body).messages.flatMap(m =>
        typeof m.content === 'string' ? [{ type: 'text', text: m.content }] : m.content,
      );
      images.push(parts.filter(p => p.type === 'image_url').length);
      const prompt = parts.map(p => p.text || '').join('\n');
      const [stage, content] = answer(prompt);
      calls.push(stage);
      prompts.push(prompt);
      res.setHeader('content-type', 'application/json');
      // one request per connection: between two stages the analysis can work longer than the
      // server's keep-alive (5 s on a slow CI runner), and a reused socket closed meanwhile fails
      res.setHeader('connection', 'close');
      res.end(JSON.stringify({ choices: [{ message: { content } }] }));
    });
  });
  return new Promise(ready =>
    server.listen(0, '127.0.0.1', () =>
      ready({
        url: `http://127.0.0.1:${server.address().port}/v1`,
        calls,
        prompts,
        images,
        close: () => server.close(),
      }),
    ),
  );
}
