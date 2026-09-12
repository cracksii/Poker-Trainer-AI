const { calculateEquity } = require('./src/analysis/equity.js');
console.time('100 sims');
calculateEquity([{rank: 'A', suit: 's'}, {rank: 'K', suit: 's'}], [], 8, 100);
console.timeEnd('100 sims');
