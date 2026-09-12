export const SUITS = ['hearts', 'diamonds', 'clubs', 'spades'];
export const RANKS = ['2', '3', '4', '5', '6', '7', '8', '9', 'T', 'J', 'Q', 'K', 'A'];
export function createDeck() {
    const deck = [];
    for (const suit of SUITS) {
        for (const rank of RANKS) {
            deck.push({ rank, suit });
        }
    }
    return deck;
}
export function shuffleDeck(deck) {
    const shuffled = [...deck];
    for (let i = shuffled.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
    }
    return shuffled;
}
export function dealCards(deck, n) {
    return [deck.slice(0, n), deck.slice(n)];
}
export function cardToString(card) {
    return `${card.rank}${card.suit.charAt(0).toLowerCase()}`;
}
export function parseCard(s) {
    const rank = s.charAt(0);
    const suitChar = s.charAt(1).toLowerCase();
    let suit = 'spades';
    if (suitChar === 'h')
        suit = 'hearts';
    else if (suitChar === 'd')
        suit = 'diamonds';
    else if (suitChar === 'c')
        suit = 'clubs';
    return { rank, suit };
}
export function rankValue(rank) {
    const values = {
        '2': 2, '3': 3, '4': 4, '5': 5, '6': 6, '7': 7, '8': 8, '9': 9,
        'T': 10, 'J': 11, 'Q': 12, 'K': 13, 'A': 14
    };
    return values[rank];
}
export function suitSymbol(suit) {
    switch (suit) {
        case 'hearts': return '♥';
        case 'diamonds': return '♦';
        case 'clubs': return '♣';
        case 'spades': return '♠';
    }
}
