import { createDeck, shuffleDeck } from '../engine/card';
import { evaluateHand, compareHands } from '../engine/handEvaluator';
export function calculateEquity(holeCards, communityCards, numOpponents, numSimulations = 2000) {
    if (numOpponents <= 0) {
        return { equity: 1, winRate: 1, tieRate: 0 };
    }
    let wins = 0;
    let ties = 0;
    for (let i = 0; i < numSimulations; i++) {
        let deck = createDeck();
        // Remove known cards before shuffling
        deck = deck.filter(c => !holeCards.some(hc => hc.rank === c.rank && hc.suit === c.suit) &&
            !communityCards.some(cc => cc.rank === c.rank && cc.suit === c.suit));
        deck = shuffleDeck(deck);
        let opponentHands = [];
        for (let o = 0; o < numOpponents; o++) {
            opponentHands.push([deck.pop(), deck.pop()]);
        }
        let board = [...communityCards];
        while (board.length < 5) {
            board.push(deck.pop());
        }
        let myHand = evaluateHand([...holeCards, ...board]);
        let isWin = true;
        let isTie = false;
        let tieCount = 1;
        for (let o = 0; o < numOpponents; o++) {
            let oppEval = evaluateHand([...opponentHands[o], ...board]);
            let result = compareHands(myHand, oppEval);
            if (result < 0) {
                isWin = false;
                isTie = false;
                break;
            }
            else if (result === 0) {
                isWin = false;
                isTie = true;
                tieCount++;
            }
        }
        if (isWin) {
            wins++;
        }
        else if (isTie) {
            ties += (1 / tieCount);
        }
    }
    const winRate = wins / numSimulations;
    const tieRate = ties / numSimulations;
    const equity = Math.min(1, Math.max(0, winRate + tieRate));
    return { equity, winRate, tieRate };
}
export function calculateEquityVsRange(holeCards, communityCards, range, numSimulations = 2000) {
    let wins = 0;
    let ties = 0;
    if (range.length === 0)
        return { equity: 1, winRate: 1, tieRate: 0 };
    for (let i = 0; i < numSimulations; i++) {
        let oppHand = range[Math.floor(Math.random() * range.length)];
        let deck = createDeck();
        deck = deck.filter(c => !holeCards.some(hc => hc.rank === c.rank && hc.suit === c.suit) &&
            !communityCards.some(cc => cc.rank === c.rank && cc.suit === c.suit) &&
            !oppHand.some(oc => oc.rank === c.rank && oc.suit === c.suit));
        deck = shuffleDeck(deck);
        let board = [...communityCards];
        while (board.length < 5) {
            board.push(deck.pop());
        }
        let myHand = evaluateHand([...holeCards, ...board]);
        let oppEval = evaluateHand([...oppHand, ...board]);
        let result = compareHands(myHand, oppEval);
        if (result > 0) {
            wins++;
        }
        else if (result === 0) {
            ties += 0.5;
        }
    }
    const winRate = wins / numSimulations;
    const tieRate = ties / numSimulations;
    const equity = Math.min(1, Math.max(0, winRate + tieRate));
    return { equity, winRate, tieRate };
}
