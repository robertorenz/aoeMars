/* Runs the headless checks side by side, a few processes at a time: node test/run.js [matches] */
const { spawn } = require('child_process'), path = require('path'), os = require('os');
const n = +process.argv[2] || 7, jobs = [['sim', 'maps'], ['systems', 'rules'], ['systems', 'counters', '1000'], ['systems', 'counters', '2000'], ...Array.from({ length: n }, (_, i) => ['sim', 'match', String(i)])];
const width = Math.max(2, Math.min(12, Math.floor(os.cpus().length / 2))); let next = 0, bad = 0; const wins = {};
const go = () => new Promise(done => {
  const j = jobs[next++]; if (!j) return done();
  let out = ''; const p = spawn(process.execPath, [path.join(__dirname, j[0] + '.test.js'), ...j.slice(1)]);
  p.stdout.on('data', d => out += d); p.stderr.on('data', d => out += d);
  p.on('close', c => { if (c) bad++; const w = /by (terra|vorr|quorum)/.exec(out); if (w) wins[w[1]] = (wins[w[1]] || 0) + 1; console.log((c ? 'FAIL ' : 'ok   ') + out.trim()); go().then(done); });
});
Promise.all(Array.from({ length: width }, go)).then(() => { console.log('wins by faction', wins); console.log(bad ? bad + ' part(s) FAILED' : 'all checks passed'); process.exit(bad ? 1 : 0); });
