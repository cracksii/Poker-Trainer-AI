const evaluator = require('poker-evaluator');
const fs = require('fs');

const ranks = '23456789TJQKA';
const deck = [];
for (const r of ranks) {
    for (const s of ['s', 'h', 'd', 'c']) {
        deck.push(r + s);
    }
}

const hands = [];
for(let i=0; i<13; i++){
    for(let j=i; j<13; j++){
        const r1 = ranks[j];
        const r2 = ranks[i];
        if(i===j) hands.push(r1+r2);
        else {
            hands.push(r1+r2+'s');
            hands.push(r1+r2+'o');
        }
    }
}

function shuffle(array) {
    let currentIndex = array.length, randomIndex;
    while (currentIndex !== 0) {
        randomIndex = Math.floor(Math.random() * currentIndex);
        currentIndex--;
        [array[currentIndex], array[randomIndex]] = [array[randomIndex], array[currentIndex]];
    }
    return array;
}

const lut = {};
const iter = 4000;

console.time('Generate LUT');
for(const h of hands) {
    lut[h] = {};
    let c1, c2;
    if(h.length === 2) { c1 = h[0]+'s'; c2 = h[1]+'h'; }
    else if(h[2] === 's') { c1 = h[0]+'s'; c2 = h[1]+'s'; }
    else { c1 = h[0]+'s'; c2 = h[1]+'h'; }

    for(let opps=1; opps<=8; opps++) {
        let wins = 0;
        let ties = 0;
        for(let i=0; i<iter; i++) {
            let d = deck.filter(c => c !== c1 && c !== c2);
            shuffle(d);
            
            const board = [d.pop(), d.pop(), d.pop(), d.pop(), d.pop()];
            const myEval = evaluator.evalHand([c1, c2, ...board]).value;
            
            let isWin = true;
            let tieCount = 1;
            
            for(let o=0; o<opps; o++) {
                const oppCards = [d.pop(), d.pop()];
                const oppEval = evaluator.evalHand([...oppCards, ...board]).value;
                if(oppEval > myEval) {
                    isWin = false;
                    break;
                } else if(oppEval === myEval) {
                    isWin = false;
                    tieCount++;
                }
            }
            if(isWin) wins++;
            else if(tieCount > 1) ties += (1/tieCount);
        }
        lut[h][opps] = Number(((wins + ties)/iter).toFixed(4));
    }
}
console.timeEnd('Generate LUT');
const tsContent = `export const PREFLOP_EQUITY_LUT: Record<string, Record<number, number>> = ${JSON.stringify(lut, null, 2)};\n`;
fs.writeFileSync('src/analysis/preflopLUT.ts', tsContent);
console.log('Saved to src/analysis/preflopLUT.ts');
