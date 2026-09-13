import { HandState, Player, ActionType, Pot, Street, PlayerAction, Card } from '../types/index';
import { evaluateHand, compareHands } from './handEvaluator';
import { createDeck, shuffleDeck, dealCards } from './card';
import { dealTopTierHoleCards } from '../analysis/preflopMatrix';

export class GameEngine {
    state: HandState;

    constructor(state: HandState) {
        this.state = state;
    }

    startHand(smallBlind: number, bigBlind: number, ante: number = 0, isPostflopTrainer: boolean = false) {
        this.state.phase = 'dealing';
        this.state.deck = shuffleDeck(createDeck());
        this.state.communityCards = [];
        this.state.pots = [{ amount: 0, eligiblePlayerIds: this.getActivePlayers().map(p => p.id) }];
        this.state.actions = [[], [], [], []];
        this.state.minRaise = bigBlind;
        this.state.lastRaiseAmount = bigBlind;
        this.state.smallBlind = smallBlind;
        this.state.bigBlind = bigBlind;
        
        // Reset player states for new hand
        this.state.players.forEach(p => {
            p.folded = false;
            p.allIn = false;
            p.currentBet = 0;
            p.holeCards = [];
        });

        if (isPostflopTrainer) {
            this.startPostflopTrainerHand(smallBlind, bigBlind);
            return;
        }

        this.state.currentStreet = 'preflop';

        // Ante
        if (ante > 0) {
            this.state.players.forEach(p => {
                if (!p.isEliminated && p.chips > 0) {
                    const amount = Math.min(p.chips, ante);
                    p.chips -= amount;
                    this.state.pots[0].amount += amount;
                    if (p.chips === 0) p.allIn = true;
                }
            });
        }
        
        this.postBlinds(smallBlind, bigBlind);
        this.dealHoleCards();
        this.state.phase = 'betting';
    }

    private startPostflopTrainerHand(smallBlind: number, bigBlind: number) {
        // 1. Deal top 25% holding to human player
        const human = this.state.players.find(p => p.type === 'human' || p.id === 'human') || this.state.players[0];
        const [heroCards, remDeck] = dealTopTierHoleCards(this.state.deck);
        human.holeCards = heroCards;
        this.state.deck = remDeck;

        // 2. Deal 2 cards to each other active player
        const active = this.getActivePlayers();
        for (const p of active) {
            if (p.id !== human.id) {
                const [c, rem] = dealCards(this.state.deck, 2);
                p.holeCards = c;
                this.state.deck = rem;
            }
        }

        // 3. Select 1 or 2 bot opponents to see the flop with Hero (Head-up or 3-way pot)
        const bots = active.filter(p => p.id !== human.id);
        const opponentCount = Math.min(bots.length, bots.length > 2 ? (Math.random() < 0.6 ? 1 : 2) : 1);
        
        // Shuffle bots and pick active opponents
        const shuffledBots = [...bots].sort(() => Math.random() - 0.5);
        const enteringBots = shuffledBots.slice(0, opponentCount);
        const foldingBots = shuffledBots.slice(opponentCount);

        foldingBots.forEach(b => {
            b.folded = true;
        });

        // 4. Preflop bet contribution (standard 3x BB open raise and call)
        const preflopContribution = bigBlind * 3;
        const participatingPlayers = [human, ...enteringBots];

        let potSum = 0;
        participatingPlayers.forEach(p => {
            const betAmt = Math.min(p.chips, preflopContribution);
            p.chips -= betAmt;
            potSum += betAmt;
        });

        this.state.pots = [{
            amount: potSum,
            eligiblePlayerIds: participatingPlayers.map(p => p.id)
        }];

        // Record simulated preflop actions
        participatingPlayers.forEach((p, idx) => {
            this.state.actions[0].push({
                playerId: p.id,
                action: idx === 0 ? 'raise' : 'call',
                amount: preflopContribution,
                timestamp: Date.now()
            });
        });

        // 5. Deal the Flop (3 community cards)
        const [flopCards, remAfterFlop] = dealCards(this.state.deck, 3);
        this.state.communityCards = flopCards;
        this.state.deck = remAfterFlop;

        // 6. Action starts on Flop
        this.state.currentStreet = 'flop';
        this.state.lastRaiseAmount = 0;
        this.state.minRaise = bigBlind;
        this.state.activePlayerIndex = this.getNextActiveIndex(this.state.dealerIndex);
        this.state.phase = 'betting';
    }

    private postBlinds(smallBlind: number, bigBlind: number) {
        const active = this.getActivePlayers();
        if (active.length < 2) return;
        
        // Heads up logic: dealer posts SB
        const isHeadsUp = active.length === 2;
        let sbIndex = isHeadsUp ? this.state.dealerIndex : this.getNextActiveIndex(this.state.dealerIndex);
        let bbIndex = this.getNextActiveIndex(sbIndex);
        
        this.forceBet(this.state.players[sbIndex], smallBlind);
        this.forceBet(this.state.players[bbIndex], bigBlind);
        
        // Action is on the player after BB
        this.state.activePlayerIndex = this.getNextActiveIndex(bbIndex);
    }

    private forceBet(player: Player, amount: number) {
        const betAmount = Math.min(player.chips, amount);
        player.chips -= betAmount;
        player.currentBet += betAmount;
        if (player.chips === 0) player.allIn = true;
    }

    dealHoleCards() {
        this.state.players.forEach(p => {
            if (!p.isEliminated && p.chips >= 0 && !p.folded) {
                const [cards, remaining] = dealCards(this.state.deck, 2);
                p.holeCards = cards;
                this.state.deck = remaining;
            }
        });
    }

    handleAction(playerId: string, action: ActionType, amount: number = 0): boolean {
        const player = this.state.players.find(p => p.id === playerId);
        if (!player || player.id !== this.state.players[this.state.activePlayerIndex].id) return false;
        
        const validActions = this.getValidActions(playerId);
        if (!validActions.includes(action)) return false;

        const maxBet = Math.max(...this.state.players.map(p => p.currentBet));
        const amountToCall = maxBet - player.currentBet;
        
        let actualBet = 0;
        
        if (action === 'fold') {
            player.folded = true;
        } else if (action === 'check') {
            // do nothing
        } else if (action === 'call') {
            actualBet = Math.min(player.chips, amountToCall);
        } else if (action === 'bet' || action === 'raise') {
            // validate amount
            if (amount < this.state.minRaise + amountToCall && amount !== player.chips) return false;
            actualBet = Math.min(player.chips, amount);
            
            const raiseAmount = actualBet - amountToCall;
            if (raiseAmount >= this.state.lastRaiseAmount) {
                this.state.lastRaiseAmount = raiseAmount;
                this.state.minRaise = raiseAmount;
            }
        } else if (action === 'all_in') {
            actualBet = player.chips;
            const raiseAmount = actualBet - amountToCall;
            if (raiseAmount >= this.state.lastRaiseAmount) {
                this.state.lastRaiseAmount = raiseAmount;
                this.state.minRaise = raiseAmount;
            }
        }
        
        if (actualBet > 0) {
            player.chips -= actualBet;
            player.currentBet += actualBet;
            if (player.chips === 0) player.allIn = true;
        }
        
        this.recordAction(playerId, action, actualBet);
        
        if (this.isRoundComplete()) {
            this.advanceToNextStreet();
        } else {
            this.state.activePlayerIndex = this.getNextActiveIndex(this.state.activePlayerIndex);
        }
        return true;
    }

    private recordAction(playerId: string, action: ActionType, amount: number) {
        const streetIdx = ['preflop', 'flop', 'turn', 'river'].indexOf(this.state.currentStreet);
        if (streetIdx >= 0) {
            this.state.actions[streetIdx].push({
                playerId, action, amount, timestamp: Date.now()
            });
        }
    }

    getValidActions(playerId: string): ActionType[] {
        const player = this.state.players.find(p => p.id === playerId);
        if (!player || player.folded || player.allIn || player.isEliminated) return [];
        
        const maxBet = Math.max(...this.state.players.map(p => p.currentBet));
        const toCall = maxBet - player.currentBet;
        const canCheck = toCall === 0;

        const active = this.state.players.filter(p => !p.isEliminated && !p.folded);
        if (active.length <= 1) return [];

        const ableToAct = active.filter(p => !p.allIn && p.chips > 0);
        if (ableToAct.length <= 1) {
            // At most one player has chips left.
            if (canCheck) {
                return ['check'];
            }
            // Facing an all-in bet: player can fold or call/all_in
            const actions: ActionType[] = ['fold'];
            if (player.chips <= toCall) {
                actions.push('all_in', 'call');
            } else {
                actions.push('call');
            }
            return actions;
        }
        
        const actions: ActionType[] = ['fold', 'all_in'];
        if (canCheck) {
            actions.push('check');
            if (player.chips >= this.state.minRaise) actions.push('bet');
        } else {
            if (player.chips >= toCall) actions.push('call');
            // If the player has more chips than toCall, they can always raise (either standard raise or all-in raise)
            if (player.chips > toCall) {
                actions.push('raise');
            }
        }
        
        return actions;
    }

    isRoundComplete(): boolean {
        const active = this.state.players.filter(p => !p.isEliminated && !p.folded);
        if (active.length <= 1) return true; // Everyone else folded
        
        const maxBet = Math.max(...active.map(p => p.currentBet));
        
        // Check if everyone has matched the maximum bet
        const unactedPlayers = active.filter(p => p.currentBet < maxBet && !p.allIn && p.chips > 0);
        if (unactedPlayers.length > 0) return false;

        const ableToAct = active.filter(p => !p.allIn && p.chips > 0);
        if (ableToAct.length <= 1) return true;
        
        // Check if everyone able to act has made at least one action this street
        const streetIdx = ['preflop', 'flop', 'turn', 'river'].indexOf(this.state.currentStreet);
        const currentActions = this.state.actions[streetIdx] || [];
        const playersWhoActed = new Set(currentActions.map(a => a.playerId));
        
        for (const p of ableToAct) {
            if (!playersWhoActed.has(p.id)) return false;
        }
        
        return true;
    }

    advanceToNextStreet() {
        this.calculatePots();
        
        // Reset bets
        this.state.players.forEach(p => p.currentBet = 0);
        // On every new street, the minimum bet/raise resets to the big blind
        this.state.minRaise = this.state.bigBlind;
        this.state.lastRaiseAmount = this.state.bigBlind;
        
        const active = this.state.players.filter(p => !p.isEliminated && !p.folded);
        if (active.length <= 1) {
            this.state.phase = 'showdown';
            this.determineWinners();
            return;
        }

        const ableToAct = active.filter(p => !p.allIn && p.chips > 0);

        if (this.state.currentStreet === 'preflop') {
            this.dealFlop();
            this.state.currentStreet = 'flop';
        } else if (this.state.currentStreet === 'flop') {
            this.dealTurn();
            this.state.currentStreet = 'turn';
        } else if (this.state.currentStreet === 'turn') {
            this.dealRiver();
            this.state.currentStreet = 'river';
        } else {
            this.state.phase = 'showdown';
            this.determineWinners();
            return;
        }

        // If at most 1 player can act and 5 community cards are out, proceed directly to showdown!
        if (ableToAct.length <= 1 && this.state.communityCards.length >= 5) {
            this.state.phase = 'showdown';
            this.determineWinners();
            return;
        }
        
        // Active player is first after dealer
        this.state.activePlayerIndex = this.getNextActiveIndex(this.state.dealerIndex);
    }

    dealFlop() {
        const [cards, remaining] = dealCards(this.state.deck, 3);
        this.state.communityCards.push(...cards);
        this.state.deck = remaining;
    }

    dealTurn() {
        const [cards, remaining] = dealCards(this.state.deck, 1);
        this.state.communityCards.push(...cards);
        this.state.deck = remaining;
    }

    dealRiver() {
        const [cards, remaining] = dealCards(this.state.deck, 1);
        this.state.communityCards.push(...cards);
        this.state.deck = remaining;
    }

    isAllInRunout(): boolean {
        const active = this.state.players.filter(p => !p.isEliminated && !p.folded);
        if (active.length <= 1) return false;
        
        // Critical fix: An all-in runout can ONLY happen if the current betting round is completely settled!
        if (!this.isRoundComplete()) return false;

        const ableToAct = active.filter(p => !p.allIn && p.chips > 0);
        return ableToAct.length <= 1 && this.state.phase !== 'showdown' && this.state.phase !== 'hand_complete';
    }

    dealNextRunoutStreet(): boolean {
        // Ensure any uncollected bets are swept into pots and bets reset
        this.calculatePots();
        this.state.players.forEach(p => p.currentBet = 0);

        if (this.state.communityCards.length >= 5 || this.state.phase === 'showdown' || this.state.phase === 'hand_complete') {
            this.state.currentStreet = 'river';
            this.state.phase = 'showdown';
            this.determineWinners();
            return false;
        }

        if (this.state.currentStreet === 'preflop') {
            this.dealFlop();
            this.state.currentStreet = 'flop';
        } else if (this.state.currentStreet === 'flop') {
            this.dealTurn();
            this.state.currentStreet = 'turn';
        } else if (this.state.currentStreet === 'turn') {
            this.dealRiver();
            this.state.currentStreet = 'river';
        }

        if (this.state.communityCards.length >= 5) {
            this.state.phase = 'showdown';
            this.determineWinners();
            return false;
        }
        return true;
    }

    calculatePots() {
        const bets = this.state.players.filter(p => p.currentBet > 0)
            .map(p => ({ p, amount: p.currentBet }))
            .sort((a, b) => a.amount - b.amount);
            
        if (bets.length === 0) return;

        let previousBet = 0;
        for (const bet of bets) {
            const amountToContribute = bet.amount - previousBet;
            if (amountToContribute > 0) {
                let currentPot = this.state.pots[this.state.pots.length - 1];
                
                const tierContributors = this.state.players.filter(p => p.currentBet >= bet.amount && !p.folded);
                
                let potSum = 0;
                this.state.players.forEach(p => {
                    if (p.currentBet > previousBet) {
                        const contrib = Math.min(p.currentBet - previousBet, amountToContribute);
                        potSum += contrib;
                    }
                });
                
                currentPot.amount += potSum;
                
                // Preserve all active eligible players who have not folded
                const existingEligible = currentPot.eligiblePlayerIds.filter(id => {
                    const pl = this.state.players.find(p => p.id === id);
                    return pl && !pl.folded;
                });
                const merged = Array.from(new Set([...existingEligible, ...tierContributors.map(p => p.id)]));
                currentPot.eligiblePlayerIds = merged;
                
                // If this bet is from an all-in player and someone bet more, create a new side pot for the excess
                if (bet.p.allIn && bet.amount < Math.max(...this.state.players.map(p => p.currentBet))) {
                    const higherEligible = this.state.players.filter(p => p.currentBet > bet.amount && !p.folded).map(p => p.id);
                    this.state.pots.push({
                        amount: 0,
                        eligiblePlayerIds: higherEligible
                    });
                }
                previousBet = bet.amount;
            }
        }
    }

    determineWinners() {
        this.calculatePots(); // final pot calculation
        
        // Ensure community cards has 5 cards if there are active players at showdown
        const activeNonFolded = this.state.players.filter(p => !p.folded && !p.isEliminated);
        if (activeNonFolded.length > 1 && this.state.communityCards.length < 5) {
            while (this.state.communityCards.length < 5 && this.state.deck && this.state.deck.length > 0) {
                const [cards, remaining] = dealCards(this.state.deck, 1);
                this.state.communityCards.push(...cards);
                this.state.deck = remaining;
            }
        }

        const handWinners: { playerId: string; amount: number; handEval?: any }[] = [];
        
        for (const pot of this.state.pots) {
            if (pot.amount === 0) continue;
            
            let eligiblePlayers = this.state.players.filter(p => 
                pot.eligiblePlayerIds.includes(p.id) && !p.folded
            );
            
            // Safety fallback: If eligiblePlayers is empty, fallback to non-folded or non-eliminated players
            if (eligiblePlayers.length === 0) {
                eligiblePlayers = this.state.players.filter(p => !p.folded && !p.isEliminated);
            }
            if (eligiblePlayers.length === 0) {
                eligiblePlayers = this.state.players.filter(p => !p.isEliminated);
            }
            if (eligiblePlayers.length === 0) continue;
            
            if (eligiblePlayers.length === 1) {
                // Everyone else folded
                eligiblePlayers[0].chips += pot.amount;
                handWinners.push({ playerId: eligiblePlayers[0].id, amount: pot.amount });
                continue;
            }
            
            const evaluations = eligiblePlayers.map(p => {
                const allCards = [...p.holeCards, ...this.state.communityCards];
                return {
                    player: p,
                    eval: allCards.length >= 5 ? evaluateHand(allCards) : null
                };
            }).filter(e => e.eval !== null) as { player: Player; eval: any }[];
            
            evaluations.sort((a, b) => compareHands(b.eval, a.eval));
            
            if (evaluations.length === 0) {
                eligiblePlayers[0].chips += pot.amount;
                handWinners.push({ playerId: eligiblePlayers[0].id, amount: pot.amount });
                continue;
            }

            const winningEval = evaluations[0].eval;
            const winners = evaluations.filter(e => compareHands(e.eval, winningEval) === 0);
            
            const winnersCount = Math.max(1, winners.length);
            const splitAmount = Math.floor(pot.amount / winnersCount);
            let remainder = pot.amount % winnersCount;
            
            winners.forEach((w, idx) => {
                const wonAmount = splitAmount + (idx < remainder ? 1 : 0);
                w.player.chips += wonAmount;
                handWinners.push({ playerId: w.player.id, amount: wonAmount, handEval: w.eval });
            });
        }
        
        this.state.winners = handWinners;
        this.state.phase = 'hand_complete';
    }

    getActivePlayers(): Player[] {
        return this.state.players.filter(p => !p.isEliminated && p.chips > 0);
    }

    getNextActiveIndex(currentIndex: number): number {
        const numPlayers = this.state.players.length;
        // Priority 1: Player who is active and has chips to bet
        for (let i = 1; i <= numPlayers; i++) {
            const idx = (currentIndex + i) % numPlayers;
            const p = this.state.players[idx];
            if (!p.isEliminated && !p.folded && !p.allIn && p.chips > 0) {
                return idx;
            }
        }
        // Fallback 1: Any player who is still in the hand (e.g. all-in)
        for (let i = 1; i <= numPlayers; i++) {
            const idx = (currentIndex + i) % numPlayers;
            const p = this.state.players[idx];
            if (!p.isEliminated && !p.folded) {
                return idx;
            }
        }
        // Fallback 2: Any non-eliminated player
        for (let i = 1; i <= numPlayers; i++) {
            const idx = (currentIndex + i) % numPlayers;
            const p = this.state.players[idx];
            if (!p.isEliminated) {
                return idx;
            }
        }
        return currentIndex;
    }
}
