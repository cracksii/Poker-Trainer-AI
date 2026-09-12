import { TournamentState, TournamentConfig, HandState } from '../types/index';
import { GameEngine } from './game';

export class TournamentManager {
    state: TournamentState;
    currentGame: GameEngine | null = null;
    handState: HandState | null = null;

    constructor(config: TournamentConfig) {
        this.state = {
            config,
            currentLevelIndex: 0,
            handsPlayedInLevel: 0,
            totalHandsPlayed: 0,
            placements: [],
            isFinished: false
        };
    }

    startTournament(players: any[]) {
        this.handState = {
            handNumber: 0,
            players: players,
            communityCards: [],
            pots: [],
            currentStreet: 'preflop',
            phase: 'waiting',
            dealerIndex: 0,
            activePlayerIndex: 0,
            actions: [[], [], [], []],
            minRaise: 0,
            lastRaiseAmount: 0,
            deck: [],
            smallBlind: 0,
            bigBlind: 0
        };
    }

    startNextHand() {
        if (!this.handState) return;

        const isPostflop = this.state.config.postflopTrainer === true;

        if (isPostflop) {
            // Postflop Trainer Mode: Preserve player stacks between hands, only reload if busted
            this.state.isFinished = false;
            this.handState.players.forEach(p => {
                if (p.chips <= 0) {
                    p.chips = this.state.config.startingChips;
                }
                p.isEliminated = false;
                p.folded = false;
                p.allIn = false;
                p.currentBet = 0;
            });

            // Rotate dealer
            this.handState.dealerIndex = (this.handState.dealerIndex + 1) % this.handState.players.length;
            this.handState.handNumber++;
            this.state.totalHandsPlayed++;
            this.state.handsPlayedInLevel++;

            const level = this.state.config.blindLevels[this.state.currentLevelIndex];
            this.currentGame = new GameEngine(this.handState);
            this.currentGame.startHand(level.smallBlind, level.bigBlind, level.ante, true);
            return;
        }

        this.checkLevelUp();
        
        this.eliminatePlayers();
        
        if (this.isFinished()) {
            return;
        }

        const level = this.state.config.blindLevels[this.state.currentLevelIndex];
        
        // Rotate dealer
        this.handState.dealerIndex = this.getNextActiveIndex(this.handState.dealerIndex);
        this.handState.handNumber++;
        this.state.totalHandsPlayed++;
        this.state.handsPlayedInLevel++;
        
        this.currentGame = new GameEngine(this.handState);
        this.currentGame.startHand(level.smallBlind, level.bigBlind, level.ante, false);
    }

    checkLevelUp() {
        if (this.state.handsPlayedInLevel >= this.state.config.handsPerLevel) {
            if (this.state.currentLevelIndex < this.state.config.blindLevels.length - 1) {
                this.state.currentLevelIndex++;
                this.state.handsPlayedInLevel = 0;
            }
        }
    }

    eliminatePlayers() {
        if (!this.handState) return;
        
        const activePlayersCount = this.handState.players.filter(p => !p.isEliminated).length;
        
        for (const player of this.handState.players) {
            if (!player.isEliminated && player.chips <= 0) {
                player.isEliminated = true;
                player.folded = true;
                player.allIn = false;
                this.state.placements.push({
                    playerId: player.id,
                    position: this.handState.players.length - this.state.placements.length
                });
            }
        }
        
        if (this.handState.players.filter(p => !p.isEliminated).length === 1) {
            this.state.isFinished = true;
            const winner = this.handState.players.find(p => !p.isEliminated);
            if (winner) {
                this.state.placements.push({
                    playerId: winner.id,
                    position: 1
                });
            }
        }
    }

    isFinished(): boolean {
        return this.state.isFinished;
    }

    getResults() {
        return this.state.placements.sort((a, b) => a.position - b.position);
    }
    
    private getNextActiveIndex(currentIndex: number): number {
        if (!this.handState) return currentIndex;
        const numPlayers = this.handState.players.length;
        for (let i = 1; i <= numPlayers; i++) {
            const idx = (currentIndex + i) % numPlayers;
            const p = this.handState.players[idx];
            if (!p.isEliminated) {
                return idx;
            }
        }
        return currentIndex;
    }
}
