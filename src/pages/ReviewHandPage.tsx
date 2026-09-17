import React, { useState, useEffect, useMemo, useRef } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useGameStore } from '../store/gameStore';
import { DecisionRecord, HandSnapshot, Player, PlayerAction, Card, Pot, Street } from '../types';
import { CardDisplay } from '../components/CardDisplay';
import { PokerTable } from '../components/PokerTable';
import { exportTournamentToJson, exportHandToJson, deduplicateTournament, loadTournamentHistories } from '../store/handHistory';
import { calculatePlayerPosition } from '../analysis/preflopMatrix';
import { AICoachModal } from '../components/AICoachModal';
import { TournamentAICoachModal } from '../components/TournamentAICoachModal';
import { MarkdownRenderer } from '../components/MarkdownRenderer';
import { formatTournamentForAI, askTournamentAICoach, getStoredApiKey, getStoredModel } from '../services/geminiService';

interface ReplayFrame {
  street: 'preflop' | 'flop' | 'turn' | 'river' | 'showdown';
  description: string;
  activePlayerId?: string;
  lastAction?: PlayerAction;
  visibleCommunityCount: number;
  currentBets: Record<string, number>;
  playerChips: Record<string, number>;
  gatheredPot: number;
  totalPot: number;
  foldedPlayerIds: string[];
  isEnd: boolean;
}

export const ReviewHandPage: React.FC = () => {
  const { tournamentId, id } = useParams<{ tournamentId?: string; id?: string }>();
  const activeId = tournamentId || id;
  const navigate = useNavigate();
  const store = useGameStore();

  const [activeTab, setActiveTab] = useState<'hands' | 'analytics'>('analytics');
  const [filter, setFilter] = useState<'all' | 'decisions'>('all');
  const [selectedHandNumber, setSelectedHandNumber] = useState<number | null>(null);
  const [showAllHoleCards, setShowAllHoleCards] = useState<boolean>(true);
  const [isAICoachOpen, setIsAICoachOpen] = useState<boolean>(false);

  // Replay State
  const [currentFrameIndex, setCurrentFrameIndex] = useState<number>(0);
  const [isPlaying, setIsPlaying] = useState<boolean>(true);
  const [playbackSpeed, setPlaybackSpeed] = useState<number>(1000); // ms per step
  const playbackTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Interactive Tournament Chart & Mistakes State
  const [hoveredMistakeHand, setHoveredMistakeHand] = useState<number | null>(null);
  const [hoveredChartHand, setHoveredChartHand] = useState<number | null>(null);
  const [breakdownMode, setBreakdownMode] = useState<'hands' | 'decisions'>('hands');

  const rawTournament = useMemo(() => {
    if (!activeId) return store.tournamentHistory;
    const inStore = store.savedTournaments?.find(t => t.id === activeId);
    if (inStore) return inStore;
    const fromStorage = loadTournamentHistories().find(t => t.id === activeId);
    return fromStorage || store.tournamentHistory;
  }, [activeId, store.savedTournaments, store.tournamentHistory]);

  // Clean deduplicated tournament
  const tournament = useMemo(() => {
    return rawTournament ? deduplicateTournament(JSON.parse(JSON.stringify(rawTournament))) : null;
  }, [rawTournament]);

  const allSavedTournaments = useMemo(() => {
    return loadTournamentHistories();
  }, [store.savedTournaments]);

  // Tournament AI Coach State
  const [isTournamentAIModalOpen, setIsTournamentAIModalOpen] = useState<boolean>(false);
  const [tournamentAISummary, setTournamentAISummary] = useState<string | null>(null);
  const [isTournamentAILoading, setIsTournamentAILoading] = useState<boolean>(false);
  const [tournamentAIError, setTournamentAIError] = useState<string | null>(null);

  const handleGenerateTournamentSummary = async () => {
    if (!tournament || isTournamentAILoading) return;
    const key = getStoredApiKey();
    if (!key) {
      setTournamentAIError('Bitte hinterlege zuerst deinen Gemini API-Key (im Einstellungs-Menü).');
      return;
    }

    setIsTournamentAILoading(true);
    setTournamentAIError(null);

    try {
      const context = formatTournamentForAI(tournament, allSavedTournaments);
      const result = await askTournamentAICoach({
        tournamentContext: context,
        userMessage: context.initialPrompt,
        chatHistory: [],
        apiKey: key,
        model: getStoredModel()
      });

      if (result.error) {
        setTournamentAIError(result.error);
      } else if (result.text) {
        setTournamentAISummary(result.text);
        try {
          localStorage.setItem(`poker_tourney_ai_summary_${tournament.id}`, result.text);
        } catch (e) {}
      }
    } catch (err: any) {
      setTournamentAIError(err?.message || 'Fehler beim Abrufen der KI-Zusammenfassung');
    } finally {
      setIsTournamentAILoading(false);
    }
  };

  // Load cached summary or auto-fetch when entering analytics tab
  useEffect(() => {
    if (!tournament) return;
    const cacheKey = `poker_tourney_ai_summary_${tournament.id}`;
    try {
      const cached = localStorage.getItem(cacheKey);
      if (cached && cached.trim()) {
        setTournamentAISummary(cached.trim());
        return;
      }
    } catch (e) {}

    if (activeTab === 'analytics') {
      const key = getStoredApiKey();
      if (key && !tournamentAISummary && !isTournamentAILoading) {
        handleGenerateTournamentSummary();
      }
    }
  }, [tournament?.id, activeTab]);

  useEffect(() => {
    store.loadSavedTournaments();
  }, []);

  // Hands filtering & sorting (newest first, deduplicated)
  const handsWithDecisions = useMemo(() => {
    return new Set((tournament?.playerDecisions || []).map(d => d.handNumber));
  }, [tournament]);

  const displayHands = useMemo(() => {
    if (!tournament) return [];
    const raw = filter === 'decisions'
      ? tournament.hands.filter(h => handsWithDecisions.has(h.handNumber))
      : tournament.hands;
    return [...raw].sort((a, b) => b.handNumber - a.handNumber);
  }, [tournament, filter, handsWithDecisions]);

  // Map of handNumber -> Hero chip delta in that hand
  const heroDeltaByHand = useMemo(() => {
    if (!tournament) return new Map<number, number>();
    const map = new Map<number, number>();
    const sortedHands = [...(tournament.hands || [])].sort((a, b) => a.handNumber - b.handNumber);
    const startingChips = tournament.config?.startingChips || 1500;
    let prevChips = startingChips;

    sortedHands.forEach(h => {
      const hero = h.players.find(p => p.id === 'human');
      const curChips = hero ? hero.chips : prevChips;
      const delta = curChips - prevChips;
      map.set(h.handNumber, delta);
      prevChips = curChips;
    });

    return map;
  }, [tournament]);

  const currentHand = useMemo(() => {
    if (!displayHands.length) return null;
    if (selectedHandNumber !== null) {
      const found = displayHands.find(h => h.handNumber === selectedHandNumber);
      if (found) return found;
    }
    return displayHands[0];
  }, [displayHands, selectedHandNumber]);

  // Decisions for current hand
  const handDecisions = useMemo(() => {
    if (!tournament || !currentHand) return [];
    return (tournament.playerDecisions || []).filter(d => d.handNumber === currentHand.handNumber);
  }, [tournament, currentHand]);

  // Construct Linear Replay Frames for the current hand
  const replayFrames = useMemo(() => {
    if (!currentHand) return [];

    const frames: ReplayFrame[] = [];
    const players = currentHand.players || [];
    const allActions = currentHand.actions || [[], [], [], []];
    const commCards = currentHand.communityCards || [];
    const sb = currentHand.blindLevel?.smallBlind || 25;
    const bb = currentHand.blindLevel?.bigBlind || 50;

    // Identify active players in hand to determine Small Blind & Big Blind positions
    const activePlayers = players.filter(p => {
      const playerHadAction = allActions.some(st => st.some(a => a.playerId === p.id));
      const isElim = p.chips <= 0 && (!playerHadAction || (p.holeCards || []).length === 0);
      return !isElim;
    });

    let sbPlayerId: string | undefined;
    let bbPlayerId: string | undefined;

    if (activePlayers.length >= 2) {
      const numPlayers = players.length;
      const getNextActive = (fromIdx: number) => {
        let cur = (fromIdx + 1) % numPlayers;
        while (cur !== fromIdx) {
          if (activePlayers.some(ap => ap.id === players[cur].id)) {
            return players[cur];
          }
          cur = (cur + 1) % numPlayers;
        }
        return players[fromIdx];
      };

      if (activePlayers.length === 2) {
        // Heads-up: Dealer posts SB, other posts BB
        const dealerPlayer = players[currentHand.dealerIndex] || activePlayers[0];
        if (activePlayers.some(ap => ap.id === dealerPlayer.id)) {
          sbPlayerId = dealerPlayer.id;
          bbPlayerId = getNextActive(currentHand.dealerIndex).id;
        } else {
          sbPlayerId = activePlayers[0].id;
          bbPlayerId = activePlayers[1].id;
        }
      } else {
        const sbPlayer = getNextActive(currentHand.dealerIndex);
        const sbIdx = players.findIndex(p => p.id === sbPlayer.id);
        const bbPlayer = getNextActive(sbIdx);
        sbPlayerId = sbPlayer.id;
        bbPlayerId = bbPlayer.id;
      }
    }

    const folded = new Set<string>();
    const ante = currentHand.blindLevel?.ante || 0;
    let gatheredPot = 0;
    const runningBets: Record<string, number> = {};

    // Determine initial starting chips for each player for this hand
    const initialChips: Record<string, number> = {};
    const handIdx = (tournament?.hands || []).findIndex(h => h.handNumber === currentHand.handNumber);
    const prevHand = handIdx > 0 ? tournament?.hands[handIdx - 1] : null;

    players.forEach(p => {
      const prevP = prevHand?.players.find(pl => pl.id === p.id);
      if (prevP !== undefined && prevP.chips !== undefined) {
        initialChips[p.id] = prevP.chips;
      } else if (handIdx === 0 && tournament?.config?.startingChips) {
        initialChips[p.id] = tournament.config.startingChips;
      } else {
        // Inferred starting chips: ending chips + all invested chips in hand - winnings
        let totalInvested = 0;
        if (ante > 0 && activePlayers.some(ap => ap.id === p.id)) totalInvested += ante;
        if (p.id === sbPlayerId) totalInvested += sb;
        if (p.id === bbPlayerId) totalInvested += bb;
        allActions.forEach(st => {
          st.forEach(a => {
            if (a.playerId === p.id && a.amount > 0) totalInvested += a.amount;
          });
        });
        const won = (currentHand.winners || [])
          .filter(w => w.playerId === p.id)
          .reduce((s, w) => s + w.amount, 0);
        initialChips[p.id] = Math.max(0, p.chips + totalInvested - won);
      }
    });

    const runningChips: Record<string, number> = { ...initialChips };

    // Ante deducted
    if (ante > 0) {
      activePlayers.forEach(p => {
        const anteAmt = Math.min(runningChips[p.id] || 0, ante);
        runningChips[p.id] = Math.max(0, (runningChips[p.id] || 0) - anteAmt);
        gatheredPot += anteAmt;
      });
    }

    // Initial Blinds posted on the table in front of SB and BB
    if (sbPlayerId) {
      const sbAmt = Math.min(runningChips[sbPlayerId] || 0, sb);
      runningChips[sbPlayerId] = Math.max(0, (runningChips[sbPlayerId] || 0) - sbAmt);
      runningBets[sbPlayerId] = sbAmt;
    }
    if (bbPlayerId) {
      const bbAmt = Math.min(runningChips[bbPlayerId] || 0, bb);
      runningChips[bbPlayerId] = Math.max(0, (runningChips[bbPlayerId] || 0) - bbAmt);
      runningBets[bbPlayerId] = bbAmt;
    }

    const currentBetsTotal = () => Object.values(runningBets).reduce((s, v) => s + v, 0);

    // Initial Preflop Deal Frame
    frames.push({
      street: 'preflop',
      description: `Hole Cards ausgeteilt • Blinds $${sb} / $${bb}${ante > 0 ? ` • Ante $${ante} (von allen)` : ''}`,
      visibleCommunityCount: 0,
      currentBets: { ...runningBets },
      playerChips: { ...runningChips },
      gatheredPot,
      totalPot: gatheredPot + currentBetsTotal(),
      foldedPlayerIds: [],
      isEnd: false
    });

    // 1. Preflop Actions
    const preActions = allActions[0] || [];
    preActions.forEach((act) => {
      const p = players.find(pl => pl.id === act.playerId);
      if (act.action === 'fold') {
        folded.add(act.playerId);
      } else if (act.amount > 0) {
        const betAmt = Math.min(runningChips[act.playerId] ?? act.amount, act.amount);
        runningBets[act.playerId] = (runningBets[act.playerId] || 0) + betAmt;
        runningChips[act.playerId] = Math.max(0, (runningChips[act.playerId] ?? 0) - betAmt);
      }

      frames.push({
        street: 'preflop',
        description: `${p?.name || act.playerId} spielt ${act.action.replace('_', ' ')}${act.amount > 0 ? ' $' + act.amount : ''}`,
        activePlayerId: act.playerId,
        lastAction: act,
        visibleCommunityCount: 0,
        currentBets: { ...runningBets },
        playerChips: { ...runningChips },
        gatheredPot,
        totalPot: gatheredPot + currentBetsTotal(),
        foldedPlayerIds: Array.from(folded),
        isEnd: false
      });
    });

    // 2. Flop Deal (if available)
    if (commCards.length >= 3) {
      gatheredPot += currentBetsTotal();
      Object.keys(runningBets).forEach(k => delete runningBets[k]);

      frames.push({
        street: 'flop',
        description: 'Flop aufgedeckt: ' + commCards.slice(0, 3).map(c => `${c.rank}${c.suit === 'hearts' ? '♥' : c.suit === 'diamonds' ? '♦' : c.suit === 'clubs' ? '♣' : '♠'}`).join(' '),
        visibleCommunityCount: 3,
        currentBets: {},
        playerChips: { ...runningChips },
        gatheredPot,
        totalPot: gatheredPot,
        foldedPlayerIds: Array.from(folded),
        isEnd: false
      });

      const flopActions = allActions[1] || [];
      flopActions.forEach((act) => {
        const p = players.find(pl => pl.id === act.playerId);
        if (act.action === 'fold') {
          folded.add(act.playerId);
        } else if (act.amount > 0) {
          const betAmt = Math.min(runningChips[act.playerId] ?? act.amount, act.amount);
          runningBets[act.playerId] = (runningBets[act.playerId] || 0) + betAmt;
          runningChips[act.playerId] = Math.max(0, (runningChips[act.playerId] ?? 0) - betAmt);
        }

        frames.push({
          street: 'flop',
          description: `${p?.name || act.playerId} spielt ${act.action.replace('_', ' ')}${act.amount > 0 ? ' $' + act.amount : ''}`,
          activePlayerId: act.playerId,
          lastAction: act,
          visibleCommunityCount: 3,
          currentBets: { ...runningBets },
          playerChips: { ...runningChips },
          gatheredPot,
          totalPot: gatheredPot + currentBetsTotal(),
          foldedPlayerIds: Array.from(folded),
          isEnd: false
        });
      });
    }

    // 3. Turn Deal (if available)
    if (commCards.length >= 4) {
      gatheredPot += currentBetsTotal();
      Object.keys(runningBets).forEach(k => delete runningBets[k]);

      frames.push({
        street: 'turn',
        description: 'Turn aufgedeckt: ' + commCards.slice(0, 4).map(c => `${c.rank}${c.suit === 'hearts' ? '♥' : c.suit === 'diamonds' ? '♦' : c.suit === 'clubs' ? '♣' : '♠'}`).join(' '),
        visibleCommunityCount: 4,
        currentBets: {},
        playerChips: { ...runningChips },
        gatheredPot,
        totalPot: gatheredPot,
        foldedPlayerIds: Array.from(folded),
        isEnd: false
      });

      const turnActions = allActions[2] || [];
      turnActions.forEach((act) => {
        const p = players.find(pl => pl.id === act.playerId);
        if (act.action === 'fold') {
          folded.add(act.playerId);
        } else if (act.amount > 0) {
          const betAmt = Math.min(runningChips[act.playerId] ?? act.amount, act.amount);
          runningBets[act.playerId] = (runningBets[act.playerId] || 0) + betAmt;
          runningChips[act.playerId] = Math.max(0, (runningChips[act.playerId] ?? 0) - betAmt);
        }

        frames.push({
          street: 'turn',
          description: `${p?.name || act.playerId} spielt ${act.action.replace('_', ' ')}${act.amount > 0 ? ' $' + act.amount : ''}`,
          activePlayerId: act.playerId,
          lastAction: act,
          visibleCommunityCount: 4,
          currentBets: { ...runningBets },
          playerChips: { ...runningChips },
          gatheredPot,
          totalPot: gatheredPot + currentBetsTotal(),
          foldedPlayerIds: Array.from(folded),
          isEnd: false
        });
      });
    }

    // 4. River Deal (if available)
    if (commCards.length >= 5) {
      gatheredPot += currentBetsTotal();
      Object.keys(runningBets).forEach(k => delete runningBets[k]);

      frames.push({
        street: 'river',
        description: 'River aufgedeckt: ' + commCards.map(c => `${c.rank}${c.suit === 'hearts' ? '♥' : c.suit === 'diamonds' ? '♦' : c.suit === 'clubs' ? '♣' : '♠'}`).join(' '),
        visibleCommunityCount: 5,
        currentBets: {},
        playerChips: { ...runningChips },
        gatheredPot,
        totalPot: gatheredPot,
        foldedPlayerIds: Array.from(folded),
        isEnd: false
      });

      const riverActions = allActions[3] || [];
      riverActions.forEach((act) => {
        const p = players.find(pl => pl.id === act.playerId);
        if (act.action === 'fold') {
          folded.add(act.playerId);
        } else if (act.amount > 0) {
          const betAmt = Math.min(runningChips[act.playerId] ?? act.amount, act.amount);
          runningBets[act.playerId] = (runningBets[act.playerId] || 0) + betAmt;
          runningChips[act.playerId] = Math.max(0, (runningChips[act.playerId] ?? 0) - betAmt);
        }

        frames.push({
          street: 'river',
          description: `${p?.name || act.playerId} spielt ${act.action.replace('_', ' ')}${act.amount > 0 ? ' $' + act.amount : ''}`,
          activePlayerId: act.playerId,
          lastAction: act,
          visibleCommunityCount: 5,
          currentBets: { ...runningBets },
          playerChips: { ...runningChips },
          gatheredPot,
          totalPot: gatheredPot + currentBetsTotal(),
          foldedPlayerIds: Array.from(folded),
          isEnd: false
        });
      });
    }

    // 5. Showdown & Win Announcement Frame
    gatheredPot += currentBetsTotal();
    Object.keys(runningBets).forEach(k => delete runningBets[k]);

    (currentHand.winners || []).forEach(w => {
      if (runningChips[w.playerId] !== undefined) {
        runningChips[w.playerId] += w.amount;
      }
    });

    const winnerStrs = (currentHand.winners || []).map(w => {
      const pl = players.find(p => p.id === w.playerId);
      return `${pl?.name || w.playerId} (+$${w.amount})`;
    }).join(' & ');

    const finalPot = currentHand.pots?.reduce((s, p) => s + p.amount, 0) || gatheredPot;

    frames.push({
      street: 'showdown',
      description: winnerStrs ? `🏆 Gewinner: ${winnerStrs}` : 'Hand beendet',
      visibleCommunityCount: commCards.length,
      currentBets: {},
      playerChips: { ...runningChips },
      gatheredPot: finalPot,
      totalPot: finalPot,
      foldedPlayerIds: Array.from(folded),
      isEnd: true
    });

    return frames;
  }, [currentHand, tournament]);

  // Restart replay on hand selection
  useEffect(() => {
    setCurrentFrameIndex(0);
    setIsPlaying(true);
  }, [selectedHandNumber]);

  // Playback timer loop
  useEffect(() => {
    if (playbackTimerRef.current) {
      clearTimeout(playbackTimerRef.current);
      playbackTimerRef.current = null;
    }

    if (isPlaying && replayFrames.length > 0) {
      playbackTimerRef.current = setTimeout(() => {
        setCurrentFrameIndex(prev => {
          if (prev < replayFrames.length - 1) {
            return prev + 1;
          } else {
            setIsPlaying(false);
            return prev;
          }
        });
      }, playbackSpeed);
    }

    return () => {
      if (playbackTimerRef.current) clearTimeout(playbackTimerRef.current);
    };
  }, [isPlaying, currentFrameIndex, replayFrames.length, playbackSpeed]);

  // Current active frame
  const currentFrame: ReplayFrame = replayFrames[currentFrameIndex] || replayFrames[0] || {
    street: 'showdown',
    description: '',
    visibleCommunityCount: 0,
    currentBets: {},
    playerChips: {},
    gatheredPot: 0,
    totalPot: 0,
    foldedPlayerIds: [],
    isEnd: true
  };

  // Keyboard navigation for Replay: Space toggles Pause/Play, Arrow Left/Right steps 1 action backward/forward when paused
  useEffect(() => {
    if (activeTab !== 'hands') return;

    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes(target?.tagName) || target?.isContentEditable) {
        return;
      }

      if (e.code === 'Space' || e.key === ' ') {
        e.preventDefault();
        setIsPlaying(prev => {
          if (!prev && currentFrameIndex >= replayFrames.length - 1) {
            setCurrentFrameIndex(0);
          }
          return !prev;
        });
      } else if (e.key === 'ArrowLeft') {
        if (!isPlaying) {
          e.preventDefault();
          setCurrentFrameIndex(prev => Math.max(0, prev - 1));
        }
      } else if (e.key === 'ArrowRight') {
        if (!isPlaying) {
          e.preventDefault();
          setCurrentFrameIndex(prev => Math.min(replayFrames.length - 1, prev + 1));
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [activeTab, isPlaying, currentFrameIndex, replayFrames.length]);

  // Reconstructed Player[] for PokerTable at this exact frame
  const framePlayers: Player[] = useMemo(() => {
    if (!currentHand) return [];

    return currentHand.players.map((p, idx) => {
      // Check if player had actions in this hand
      const playerHadAction = (currentHand.actions || []).some(st => st.some(a => a.playerId === p.id));
      // Truly eliminated players have 0 chips and took no actions or have no cards, or have isEliminated set
      const isEliminated = Boolean(p.isEliminated ?? (p.chips <= 0 && (!playerHadAction || (p.holeCards || []).length === 0)));
      const isFolded = !isEliminated && currentFrame.foldedPlayerIds.includes(p.id);
      const curChips = currentFrame.playerChips?.[p.id] ?? p.chips;
      const isAllIn = !isEliminated && curChips === 0 && (playerHadAction || (p.holeCards || []).length > 0);

      return {
        id: p.id,
        name: p.name,
        type: p.id === 'human' ? 'human' : 'bot',
        chips: curChips,
        holeCards: p.holeCards || [],
        folded: isFolded,
        allIn: isAllIn,
        currentBet: currentFrame.currentBets[p.id] || 0,
        seatIndex: idx,
        isEliminated,
        botStyle: p.botStyle
      };
    });
  }, [currentHand, currentFrame]);

  // Visible community cards at this frame
  const frameCommunityCards = useMemo(() => {
    if (!currentHand) return [];
    return (currentHand.communityCards || []).slice(0, currentFrame.visibleCommunityCount);
  }, [currentHand, currentFrame.visibleCommunityCount]);

  // Pots representation at this frame (gathered chips in center pot from prior streets)
  const framePots: Pot[] = useMemo(() => {
    return [{ amount: currentFrame.gatheredPot, eligiblePlayerIds: framePlayers.filter(p => !p.folded).map(p => p.id) }];
  }, [currentFrame.gatheredPot, framePlayers]);

  // Active player seat index
  const activeSeatIndex = useMemo(() => {
    if (!currentHand || !currentFrame.activePlayerId) return currentHand?.dealerIndex || 0;
    const idx = currentHand.players.findIndex(p => p.id === currentFrame.activePlayerId);
    return idx >= 0 ? idx : (currentHand.dealerIndex || 0);
  }, [currentHand, currentFrame.activePlayerId]);

  // Jump to specific street
  const jumpToStreet = (street: 'preflop' | 'flop' | 'turn' | 'river' | 'showdown') => {
    setIsPlaying(false);
    const targetIdx = replayFrames.findIndex(f => f.street === street);
    if (targetIdx >= 0) {
      setCurrentFrameIndex(targetIdx);
    }
  };

  // Map each handDecision in order to its exact replay frame index
  const decisionFrameIndices = useMemo(() => {
    if (!replayFrames.length || !handDecisions.length) return [];
    
    // Find all frames where Hero was the actor
    const heroFrames: number[] = [];
    replayFrames.forEach((f, idx) => {
      if (f.activePlayerId === 'human' || f.lastAction?.playerId === 'human') {
        heroFrames.push(idx);
      }
    });

    return handDecisions.map((d, i) => {
      if (i < heroFrames.length) {
        return heroFrames[i];
      }
      // Fallback search by street
      const streetIdx = replayFrames.findIndex(f => f.street === d.street);
      return streetIdx >= 0 ? streetIdx : 0;
    });
  }, [replayFrames, handDecisions]);

  // Determine active decision based dynamically on the current replay frame
  const activeDecisionIndex = useMemo(() => {
    if (!handDecisions.length) return -1;
    if (!decisionFrameIndices.length) return 0;

    // 1. If the current street has decision(s) by Hero:
    const decisionsOnCurrentStreet = handDecisions
      .map((d, i) => ({ d, i, frameIdx: decisionFrameIndices[i] }))
      .filter(item => item.d.street === currentFrame.street);

    if (decisionsOnCurrentStreet.length > 0) {
      // Find the latest decision on this street that has occurred at or before currentFrameIndex
      let match = decisionsOnCurrentStreet[0].i;
      for (const item of decisionsOnCurrentStreet) {
        if (currentFrameIndex >= item.frameIdx) {
          match = item.i;
        }
      }
      return match;
    }

    // 2. If current street has NO hero decisions (e.g. Turn, River, Showdown after all-in):
    // Show the latest decision that occurred up to this point in the hand
    let latestIdx = 0;
    for (let i = 0; i < decisionFrameIndices.length; i++) {
      if (currentFrameIndex >= decisionFrameIndices[i]) {
        latestIdx = i;
      }
    }
    return latestIdx;
  }, [handDecisions, decisionFrameIndices, currentFrame.street, currentFrameIndex]);

  // Active decision matching the current frame
  const activeStreetDecision = useMemo(() => {
    if (activeDecisionIndex < 0 || activeDecisionIndex >= handDecisions.length) {
      return handDecisions[0] || null;
    }
    return handDecisions[activeDecisionIndex];
  }, [handDecisions, activeDecisionIndex]);

  // Data Science Metrics & Biggest Mistakes
  const analytics = useMemo(() => {
    if (!tournament) return null;

    const decisions = tournament.playerDecisions || [];
    const hands = tournament.hands || [];
    const totalHands = hands.length;

    // Decision-level counts
    const optimal = decisions.filter(d => d.analysis?.rating === 'optimal').length;
    const good = decisions.filter(d => d.analysis?.rating === 'good').length;
    const acceptable = decisions.filter(d => d.analysis?.rating === 'acceptable').length;
    const suboptimal = decisions.filter(d => d.analysis?.rating === 'suboptimal').length;
    const mistake = decisions.filter(d => d.analysis?.rating === 'mistake').length;
    const blunder = decisions.filter(d => d.analysis?.rating === 'blunder').length;

    // Hand-level ratings (evaluating each hand by its most critical decision)
    const ratingRank: Record<string, number> = {
      blunder: 6,
      mistake: 5,
      suboptimal: 4,
      acceptable: 3,
      good: 2,
      optimal: 1
    };

    const handRatings = hands.map(h => {
      const handDecs = decisions.filter(d => d.handNumber === h.handNumber);
      if (handDecs.length === 0) return 'optimal';
      
      let worstRating = 'optimal';
      let maxRank = 0;
      handDecs.forEach(d => {
        const r = d.analysis?.rating || 'optimal';
        const rank = ratingRank[r] || 1;
        if (rank > maxRank) {
          maxRank = rank;
          worstRating = r;
        }
      });
      return worstRating;
    });

    const handOptimal = handRatings.filter(r => r === 'optimal').length;
    const handGood = handRatings.filter(r => r === 'good').length;
    const handAcceptable = handRatings.filter(r => r === 'acceptable').length;
    const handSuboptimal = handRatings.filter(r => r === 'suboptimal').length;
    const handMistake = handRatings.filter(r => r === 'mistake').length;
    const handBlunder = handRatings.filter(r => r === 'blunder').length;

    const totalDecisions = decisions.length;
    const accuracyScore = totalDecisions > 0 
      ? Math.round(decisions.reduce((acc, d) => acc + (d.analysis?.ratingScore || 70), 0) / totalDecisions)
      : 100;
    const optimalRatio = totalDecisions > 0 ? Math.round(((optimal + good) / totalDecisions) * 100) : 100;

    const streets = ['preflop', 'flop', 'turn', 'river'] as const;
    const streetStats = streets.map(street => {
      const streetDecs = decisions.filter(d => d.street === street);
      const streetOpt = streetDecs.filter(d => ['optimal', 'good'].includes(d.analysis?.rating || '')).length;
      const streetAcc = streetDecs.length > 0 ? Math.round((streetOpt / streetDecs.length) * 100) : null;
      return { street, total: streetDecs.length, optimal: streetOpt, accuracy: streetAcc };
    });

    // Poker Stats: VPIP, PFR, Played Hands, 3-Bet, C-Bet, Steal, AF, WTSD, W$SD
    let dealtHandsCount = 0;
    let playedHandsCount = 0;
    let vpipCount = 0;
    let pfrCount = 0;
    let threeBetOpportunities = 0;
    let threeBetCount = 0;
    let cbetOpportunities = 0;
    let cbetCount = 0;
    let stealOpportunities = 0;
    let stealCount = 0;
    let heroBetsAndRaises = 0;
    let heroCalls = 0;
    let heroShowdowns = 0;
    let heroShowdownsWon = 0;

    hands.forEach(hand => {
      const hero = hand.players.find(p => p.id === 'human');
      if (!hero || (hero.holeCards && hero.holeCards.length === 0)) return;
      dealtHandsCount++;

      const preActions = (hand.actions && hand.actions[0]) ? hand.actions[0] : [];
      const heroPreActions = preActions.filter(a => a.playerId === 'human');
      const foldedPreflop = heroPreActions.some(a => a.action === 'fold');
      if (!foldedPreflop) {
        playedHandsCount++;
      }

      const hasVoluntaryAction = heroPreActions.some(a => ['call', 'bet', 'raise', 'all_in'].includes(a.action));
      const hasRaise = heroPreActions.some(a => a.action === 'raise' || (a.action === 'all_in' && a.amount > 0));

      if (hasVoluntaryAction) vpipCount++;
      if (hasRaise) pfrCount++;

      // 3-Bet calculation
      const heroFirstActIdx = preActions.findIndex(a => a.playerId === 'human');
      if (heroFirstActIdx >= 0) {
        const priorRaises = preActions.slice(0, heroFirstActIdx).some(a => a.playerId !== 'human' && (a.action === 'raise' || (a.action === 'all_in' && a.amount > 0)));
        if (priorRaises) {
          threeBetOpportunities++;
          const heroFirstAct = preActions[heroFirstActIdx];
          if (heroFirstAct.action === 'raise' || (heroFirstAct.action === 'all_in' && heroFirstAct.amount > 0)) {
            threeBetCount++;
          }
        }
      }

      // Steal calculation (CO, BTN, SB when folded to Hero)
      const heroSeatIdx = hand.players.findIndex(p => p.id === 'human');
      if (heroSeatIdx >= 0) {
        const pos = calculatePlayerPosition(hand.dealerIndex, heroSeatIdx, hand.players.length);
        if (['CO', 'BTN', 'SB'].includes(pos) && heroFirstActIdx >= 0) {
          const priorActions = preActions.slice(0, heroFirstActIdx);
          const hadPriorAction = priorActions.some(a => a.action !== 'fold');
          if (!hadPriorAction) {
            stealOpportunities++;
            const heroFirstAct = preActions[heroFirstActIdx];
            if (heroFirstAct.action === 'raise' || (heroFirstAct.action === 'all_in' && heroFirstAct.amount > 0)) {
              stealCount++;
            }
          }
        }
      }

      // C-Bet calculation (Hero was preflop aggressor and saw the flop)
      let lastRaiserId: string | null = null;
      for (const act of preActions) {
        if (act.action === 'raise' || (act.action === 'all_in' && act.amount > 0)) {
          lastRaiserId = act.playerId;
        }
      }
      if (lastRaiserId === 'human') {
        const flopActions = (hand.actions && hand.actions[1]) ? hand.actions[1] : [];
        if (flopActions.length > 0) {
          cbetOpportunities++;
          const heroFlopAct = flopActions.find(a => a.playerId === 'human');
          if (heroFlopAct && (heroFlopAct.action === 'bet' || heroFlopAct.action === 'raise' || (heroFlopAct.action === 'all_in' && heroFlopAct.amount > 0))) {
            cbetCount++;
          }
        }
      }

      // Postflop aggression (flop, turn, river)
      (hand.actions || []).forEach((streetActions, sIdx) => {
        if (sIdx === 0) return; // skip preflop
        streetActions.filter(a => a.playerId === 'human').forEach(a => {
          if (a.action === 'bet' || a.action === 'raise') heroBetsAndRaises++;
          else if (a.action === 'call') heroCalls++;
        });
      });

      // Showdown check
      if (hand.communityCards && hand.communityCards.length === 5) {
        let heroFoldedAnywhere = false;
        (hand.actions || []).forEach(st => {
          if (st.some(a => a.playerId === 'human' && a.action === 'fold')) {
            heroFoldedAnywhere = true;
          }
        });
        if (!heroFoldedAnywhere) {
          heroShowdowns++;
          if (hand.winners && hand.winners.some(w => w.playerId === 'human')) {
            heroShowdownsWon++;
          }
        }
      }
    });

    const effectiveTotalHands = dealtHandsCount > 0 ? dealtHandsCount : totalHands;
    const playedHandsRatio = effectiveTotalHands > 0 ? Math.round((playedHandsCount / effectiveTotalHands) * 100) : 0;
    const vpip = effectiveTotalHands > 0 ? Math.round((vpipCount / effectiveTotalHands) * 100) : 0;
    const pfr = effectiveTotalHands > 0 ? Math.round((pfrCount / effectiveTotalHands) * 100) : 0;
    const threeBetRatio = threeBetOpportunities > 0 ? Math.round((threeBetCount / threeBetOpportunities) * 100) : 0;
    const cbetRatio = cbetOpportunities > 0 ? Math.round((cbetCount / cbetOpportunities) * 100) : 0;
    const stealRatio = stealOpportunities > 0 ? Math.round((stealCount / stealOpportunities) * 100) : 0;

    const totalAggressiveActions = heroBetsAndRaises + heroCalls;
    const af = totalAggressiveActions > 0 ? Math.round((heroBetsAndRaises / totalAggressiveActions) * 100) : 50;
    const afRatio = heroCalls > 0 
      ? (heroBetsAndRaises / heroCalls).toFixed(1) 
      : (heroBetsAndRaises > 0 ? '∞' : '0.0');

    const wtsd = playedHandsCount > 0 ? Math.round((heroShowdowns / playedHandsCount) * 100) : 0;
    const wsd = heroShowdowns > 0 ? Math.round((heroShowdownsWon / heroShowdowns) * 100) : 0;

    // Track eliminations across hands
    const eliminationsByHand = new Map<number, string[]>();
    const knownPlayerChips = new Map<string, number>();
    const startingChips = tournament.config?.startingChips || 1500;

    (tournament.hands || []).forEach(h => {
      h.players.forEach(p => {
        if (!knownPlayerChips.has(p.id)) {
          knownPlayerChips.set(p.id, startingChips);
        }
      });
    });

    (tournament.hands || []).forEach(h => {
      h.players.forEach(p => {
        const prev = knownPlayerChips.get(p.id) ?? startingChips;
        if (prev > 0 && p.chips === 0) {
          const list = eliminationsByHand.get(h.handNumber) || [];
          list.push(p.name || p.id);
          eliminationsByHand.set(h.handNumber, list);
        }
        knownPlayerChips.set(p.id, p.chips);
      });
    });

    const mistakeHandMap = new Map<number, string>();
    decisions.forEach(d => {
      if (['blunder', 'mistake', 'suboptimal'].includes(d.analysis?.rating || '')) {
        mistakeHandMap.set(d.handNumber, d.analysis?.rating || 'mistake');
      }
    });

    // Chip History Trajectory & Blind Increases
    const chipHistory: {
      hand: number;
      chips: number;
      diff: number;
      eliminations: string[];
      mistakeRating?: string;
      blindIncrease?: string;
    }[] = [
      { hand: 0, chips: startingChips, diff: 0, eliminations: [] }
    ];

    let prevHeroChips = startingChips;
    let prevBlindStr = '';

    hands.forEach((h, idx) => {
      const hero = h.players.find(p => p.id === 'human');
      const currentChips = hero ? hero.chips : prevHeroChips;
      const diff = currentChips - prevHeroChips;
      prevHeroChips = currentChips;

      const sb = h.blindLevel?.smallBlind || 25;
      const bb = h.blindLevel?.bigBlind || 50;
      const currentBlindStr = `${sb}/${bb}`;
      let blindIncrease: string | undefined = undefined;

      if (idx > 0 && currentBlindStr !== prevBlindStr && prevBlindStr !== '') {
        blindIncrease = currentBlindStr;
      }
      prevBlindStr = currentBlindStr;

      chipHistory.push({
        hand: h.handNumber,
        chips: currentChips,
        diff,
        eliminations: eliminationsByHand.get(h.handNumber) || [],
        mistakeRating: mistakeHandMap.get(h.handNumber),
        blindIncrease
      });
    });

    const finalChips = chipHistory.length > 0 ? chipHistory[chipHistory.length - 1].chips : startingChips;
    const netChips = finalChips - startingChips;

    // Biggest Mistakes List (sorted by severity and chip investment)
    const mistakeDecisions = decisions
      .filter(d => ['blunder', 'mistake', 'suboptimal'].includes(d.analysis?.rating || ''))
      .map(d => {
        const ratingWeight = d.analysis?.rating === 'blunder' ? 300 : d.analysis?.rating === 'mistake' ? 200 : 100;
        const invested = d.action?.amount || 0;
        const scoreLoss = 100 - (d.analysis?.ratingScore || 50);
        const severity = ratingWeight + invested + scoreLoss;
        return { ...d, invested, severity };
      })
      .sort((a, b) => b.severity - a.severity);

    const importantHandsLimit = hands.length < 54 ? 8 : Math.ceil(hands.length * 0.15);

    // Most Important Hands (Knockouts, Real Bluffs, Major Swings, Big Showdowns)
    const importantHands = hands.map((h, idx) => {
      const hero = h.players.find(p => p.id === 'human');
      const prevHand = idx > 0 ? hands[idx - 1] : null;
      const prevHero = prevHand?.players.find(p => p.id === 'human');
      const prevChips = prevHero ? prevHero.chips : startingChips;
      const curChips = hero ? hero.chips : prevChips;
      const swing = curChips - prevChips;

      const pot = h.pots ? h.pots.reduce((s, p) => s + p.amount, 0) : 0;
      const heroWon = h.winners && h.winners.some(w => w.playerId === 'human');
      const elims = eliminationsByHand.get(h.handNumber) || [];
      const hasHeroDecision = decisions.some(d => d.handNumber === h.handNumber);

      const flopActions = (h.actions && h.actions[1]) ? h.actions[1] : [];
      const turnActions = (h.actions && h.actions[2]) ? h.actions[2] : [];
      const riverActions = (h.actions && h.actions[3]) ? h.actions[3] : [];
      const postflopHeroBets = [...flopActions, ...turnActions, ...riverActions].filter(a => a.playerId === 'human' && (a.action === 'bet' || a.action === 'raise'));
      
      const isBluff = postflopHeroBets.length >= 2 && !heroWon && !h.winners?.some(w => w.playerId === 'human' && w.handEval && w.handEval.score > 2000);

      const tags: { label: string; color: string }[] = [];
      if (elims.length > 0) tags.push({ label: `💀 KO: ${elims.join(', ')}`, color: 'bg-red-950/80 text-red-400 border-red-800/60' });
      if (heroWon && swing > startingChips * 0.4) tags.push({ label: '💰 Monster Pot', color: 'bg-emerald-950/80 text-emerald-400 border-emerald-800/60' });
      else if (swing < -startingChips * 0.3) tags.push({ label: '📉 Großer Verlust', color: 'bg-rose-950/80 text-rose-400 border-rose-800/60' });
      if (isBluff && heroWon) tags.push({ label: '🎭 Gekonnter Bluff', color: 'bg-indigo-950/80 text-indigo-400 border-indigo-800/60' });
      if (h.communityCards && h.communityCards.length === 5 && pot > startingChips * 0.5) tags.push({ label: '⚔️ Big Showdown', color: 'bg-amber-950/80 text-amber-400 border-amber-800/60' });

      let importanceScore = Math.abs(swing);
      if (elims.length > 0) importanceScore += 1000;
      if (isBluff) importanceScore += 500;
      if (hasHeroDecision) importanceScore += 200;

      let reason = '';
      if (elims.length > 0 && heroWon) {
        reason = `Gegner ${elims.join(', ')} in dieser Hand aus dem Turnier eliminiert.`;
      } else if (isBluff && heroWon) {
        reason = `Erfolgreicher Bluff: Hand ohne starke Made Hand durch Aggression für dich entschieden.`;
      } else if (isBluff && !heroWon) {
        reason = `Bluff-Versuch: Aggressive Bet/Raise gegen Widerstand der Gegner.`;
      } else if (swing > 0) {
        reason = `Großer Pot-Gewinn von +$${swing} Chips (Gesamtpot $${pot}).`;
      } else if (swing < 0) {
        reason = `Empfindlicher Chip-Verlust von $${Math.abs(swing)} in dieser Hand.`;
      } else {
        reason = `Relevante Turnierhand mit einem Pot von $${pot}.`;
      }

      return {
        handNumber: h.handNumber,
        swing,
        pot,
        heroWon,
        isBluff,
        elims,
        tags,
        reason,
        importanceScore,
        heroCards: hero?.holeCards || [],
        boardCards: h.communityCards || []
      };
    })
    .filter(h => h.elims.length > 0 || h.isBluff || Math.abs(h.swing) >= Math.max(50, startingChips * 0.1) || (h.boardCards.length >= 3 && h.pot >= Math.max(100, startingChips * 0.15)) || h.importanceScore > 200)
    .sort((a, b) => b.importanceScore - a.importanceScore)
    .slice(0, importantHandsLimit);

    return {
      totalHands,
      totalDecisions,
      dealtHandsCount,
      playedHandsCount,
      playedHandsRatio,
      optimal,
      good,
      acceptable,
      suboptimal,
      mistake,
      blunder,
      handOptimal,
      handGood,
      handAcceptable,
      handSuboptimal,
      handMistake,
      handBlunder,
      accuracyScore,
      optimalRatio,
      vpip,
      pfr,
      threeBetOpportunities,
      threeBetCount,
      threeBetRatio,
      cbetOpportunities,
      cbetCount,
      cbetRatio,
      stealOpportunities,
      stealCount,
      stealRatio,
      heroBetsAndRaises,
      heroCalls,
      af,
      afRatio,
      heroShowdowns,
      heroShowdownsWon,
      wtsd,
      wsd,
      startingChips,
      finalChips,
      netChips,
      streetStats,
      chipHistory,
      mistakeDecisions,
      importantHands
    };
  }, [tournament]);

  if (!tournament) {
    return (
      <div className="min-h-screen bg-[#0a0a0a] text-white flex flex-col items-center justify-center !p-8">
        <div className="text-4xl !mb-4">⏳</div>
        <p className="text-gray-400 font-medium text-sm">Lade Turnier-Daten...</p>
        <button 
          onClick={() => navigate('/review')}
          className="!mt-4 !px-5 !py-2 bg-gray-800 hover:bg-gray-700 rounded-xl text-sm font-semibold cursor-pointer"
        >
          ← Zurück zum Verlauf
        </button>
      </div>
    );
  }

  const getRatingColor = (rating?: string) => {
    switch(rating) {
      case 'optimal': return 'text-emerald-400 bg-emerald-500/10 border-emerald-500/30';
      case 'good': return 'text-green-400 bg-green-500/10 border-green-500/30';
      case 'acceptable': return 'text-yellow-400 bg-yellow-500/10 border-yellow-500/30';
      case 'suboptimal': return 'text-orange-400 bg-orange-500/10 border-orange-500/30';
      case 'mistake': return 'text-red-400 bg-red-500/10 border-red-500/30';
      case 'blunder': return 'text-rose-500 bg-rose-500/20 border-rose-500/40 font-black';
      default: return 'text-gray-400 bg-gray-500/10 border-gray-500/30';
    }
  };

  const getPlacementBadge = (pos: number | 'DNF', isDNF?: boolean) => {
    if (pos === 'DNF' || isDNF) {
      return <span className="bg-rose-500/20 text-rose-400 border border-rose-500/40 !px-3 !py-1 rounded-full text-xs font-bold">DNF (Abgebrochen)</span>;
    }
    if (pos === 1) return <span className="bg-amber-500/20 text-amber-400 border border-amber-500/40 !px-3 !py-1 rounded-full text-xs font-bold">🏆 1. Platz (Sieger)</span>;
    if (pos === 2) return <span className="bg-slate-500/20 text-slate-300 border border-slate-500/40 !px-3 !py-1 rounded-full text-xs font-bold">🥈 2. Platz</span>;
    if (pos === 3) return <span className="bg-amber-700/20 text-amber-600 border border-amber-700/40 !px-3 !py-1 rounded-full text-xs font-bold">🥉 3. Platz</span>;
    return <span className="bg-gray-800 text-gray-400 !px-3 !py-1 rounded-full text-xs font-bold">{pos}. Platz</span>;
  };

  return (
    <div className="h-screen w-screen bg-[#090a0f] flex flex-col text-white overflow-hidden font-sans">
      
      {/* Top Header */}
      <div className="h-16 bg-gray-900 border-b border-gray-800 flex items-center justify-between !px-6 shrink-0 z-30 shadow-md">
        <div className="flex items-center gap-4">
          <button 
            onClick={() => navigate('/review')} 
            className="!px-3.5 !py-1.5 bg-gray-800 hover:bg-gray-700 text-gray-200 hover:text-white rounded-xl text-xs font-bold transition-colors flex items-center gap-1.5 cursor-pointer border border-gray-700"
          >
            ← Übersicht
          </button>
          
          <div className="flex items-center gap-3">
            <h1 className="text-base font-bold text-white flex items-center gap-2">
              Turnier-Review
              <span className="text-gray-400 text-xs font-normal">
                ({new Date(tournament.date).toLocaleDateString('de-DE')} • {new Date(tournament.date).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })})
              </span>
            </h1>
            {getPlacementBadge(tournament.finalPlacement, tournament.isDNF)}
          </div>
        </div>

        {/* Action Controls & Tab Toggle */}
        <div className="flex items-center gap-3">
          <button
            onClick={() => exportTournamentToJson(tournament)}
            className="!px-3.5 !py-1.5 bg-gray-800 hover:bg-gray-700 text-blue-400 hover:text-blue-300 rounded-xl text-xs font-bold border border-gray-700 flex items-center gap-1.5 transition-colors cursor-pointer shadow-sm"
            title="Gesamtes Turnier als JSON herunterladen"
          >
            📥 Turnier JSON
          </button>

          <div className="flex bg-black/60 !p-1 rounded-xl border border-gray-800">
            <button
              onClick={() => setActiveTab('hands')}
              className={`!px-4 !py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
                activeTab === 'hands' ? 'bg-blue-600 text-white shadow' : 'text-gray-400 hover:text-white'
              }`}
            >
              🃏 Replay & Tisch
            </button>
            <button
              onClick={() => setActiveTab('analytics')}
              className={`!px-4 !py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
                activeTab === 'analytics' ? 'bg-indigo-600 text-white shadow' : 'text-gray-400 hover:text-white'
              }`}
            >
              📊 Analytics
            </button>
          </div>
        </div>
      </div>

      {/* Main Body */}
      {activeTab === 'hands' ? (
        <div className="flex-1 flex overflow-hidden">
          
          {/* Left Panel: Hand List (Newest on top) */}
          <div className="w-84 bg-gray-900/70 border-r border-gray-800 flex flex-col shrink-0">
            <div className="!p-4 border-b border-gray-800 bg-gray-900/90 flex justify-between items-center">
              <span className="text-xs font-black text-gray-300 uppercase tracking-wider">
                Hands ({displayHands.length})
              </span>
              <div className="flex bg-black/50 rounded-lg !p-0.5 border border-gray-800 text-[11px]">
                <button 
                  onClick={() => setFilter('all')}
                  className={`!px-2.5 !py-1 rounded font-semibold transition-colors cursor-pointer ${filter === 'all' ? 'bg-gray-800 text-white' : 'text-gray-400'}`}
                >
                  All
                </button>
                <button 
                  onClick={() => setFilter('decisions')}
                  className={`!px-2.5 !py-1 rounded font-semibold transition-colors cursor-pointer ${filter === 'decisions' ? 'bg-gray-800 text-white' : 'text-gray-400'}`}
                >
                  Decisions
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto divide-y divide-gray-800/60">
              {displayHands.map((hand) => {
                const hasDecision = handsWithDecisions.has(hand.handNumber);
                const handDecs = (tournament.playerDecisions || []).filter(d => d.handNumber === hand.handNumber);
                const worstRating = handDecs.some(d => ['blunder', 'mistake'].includes(d.analysis?.rating || '')) ? 'bad' :
                                    handDecs.some(d => ['suboptimal'].includes(d.analysis?.rating || '')) ? 'sub' :
                                    hasDecision ? 'good' : 'none';
                
                const heroPlayer = hand.players.find(p => p.id === 'human');
                const isSelected = currentHand?.handNumber === hand.handNumber;
                const wonPot = hand.winners && hand.winners.some(w => w.playerId === 'human');
                const handDelta = heroDeltaByHand.get(hand.handNumber);

                return (
                  <div 
                    key={hand.handNumber}
                    onClick={() => {
                      setSelectedHandNumber(hand.handNumber);
                      setCurrentFrameIndex(0);
                      setIsPlaying(true);
                    }}
                    className={`!p-4 cursor-pointer transition-all ${
                      isSelected 
                        ? 'bg-blue-950/40 border-l-4 border-l-blue-500 !pl-3' 
                        : 'hover:bg-gray-800/40'
                    }`}
                  >
                    <div className="flex justify-between items-center !mb-1.5">
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-sm text-white">Hand #{hand.handNumber}</span>
                        {wonPot && (
                          <span className="text-[10px] bg-emerald-950/80 text-emerald-400 border border-emerald-800/60 !px-2 !py-0.5 rounded font-bold uppercase tracking-wider">
                            WON
                          </span>
                        )}
                      </div>
                      
                      {hasDecision && (
                        <div className="flex items-center gap-1.5">
                          <span className={`w-2.5 h-2.5 rounded-full ${
                            worstRating === 'bad' ? 'bg-rose-500 shadow-[0_0_8px_rgba(244,63,94,0.6)]' :
                            worstRating === 'sub' ? 'bg-amber-500 shadow-[0_0_8px_rgba(245,158,11,0.6)]' :
                            'bg-emerald-500 shadow-[0_0_8px_rgba(16,185,129,0.6)]'
                          }`} />
                          <span className="text-[11px] text-gray-400 font-mono">
                            {handDecs.length} {handDecs.length === 1 ? 'Action' : 'Actions'}
                          </span>
                        </div>
                      )}
                    </div>
                    
                    {/* Hero Cards, Hero Delta & Pot Preview */}
                    <div className="flex items-center justify-between !mt-2 gap-2">
                      <div className="flex gap-1.5 items-center">
                        {heroPlayer && heroPlayer.holeCards && heroPlayer.holeCards.length > 0 ? (
                          heroPlayer.holeCards.map((c, i) => (
                            <span 
                              key={i} 
                              className={`text-xs font-black !px-2 !py-0.5 rounded bg-gray-800 border border-gray-700 shadow-sm ${
                                c.suit === 'hearts' || c.suit === 'diamonds' ? 'text-rose-400' : 'text-slate-200'
                              }`}
                            >
                              {c.rank}
                              {c.suit === 'hearts' ? '♥' : c.suit === 'diamonds' ? '♦' : c.suit === 'clubs' ? '♣' : '♠'}
                            </span>
                          ))
                        ) : (
                          <span className="text-xs text-gray-500 italic">No Hole Cards</span>
                        )}
                      </div>
                      
                      <div className="flex items-center gap-1.5">
                        {handDelta !== undefined && (
                          <span className={`text-[11px] font-mono font-bold !px-1.5 !py-0.5 rounded border ${
                            handDelta > 0 
                              ? 'bg-emerald-950/80 text-emerald-400 border-emerald-800/60' 
                              : handDelta < 0 
                                ? 'bg-rose-950/80 text-rose-400 border-rose-800/60' 
                                : 'bg-gray-800 text-gray-400 border-gray-700'
                          }`}>
                            {handDelta > 0 ? `+$${handDelta}` : handDelta < 0 ? `-$${Math.abs(handDelta)}` : '±$0'}
                          </span>
                        )}
                        <span className="text-xs text-gray-400 font-mono font-bold bg-black/30 !px-2 !py-0.5 rounded border border-gray-800">
                          Pot: ${hand.pots ? hand.pots.reduce((s, p) => s + p.amount, 0) : 0}
                        </span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Center Column: Full Table View & Replay Controls (Large preview, zero bottom padding) */}
          <div className="flex-1 min-w-0 flex flex-col bg-[#0b0c10] overflow-y-auto !px-4 !pt-4 !pb-0 lg:!px-6 lg:!pt-4 lg:!pb-0">
            {currentHand ? (
              <div className="w-full !space-y-4">
                
                {/* Hand Information Header */}
                <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 bg-gray-900 border border-gray-800 !px-4 !py-3 sm:!px-5 sm:!py-3 rounded-2xl shadow-xl">
                  <div>
                    <div className="flex items-center gap-2.5 flex-wrap">
                      <h2 className="text-xl font-black text-white">Hand #{currentHand.handNumber}</h2>
                      <span className="text-xs bg-gray-800 text-gray-300 font-mono !px-2.5 !py-1 rounded-lg border border-gray-700">
                        Blinds: ${currentHand.blindLevel?.smallBlind || 25}/${currentHand.blindLevel?.bigBlind || 50}
                        {currentHand.blindLevel?.ante ? ` • Ante: $${currentHand.blindLevel.ante}` : ''}
                      </span>
                      {currentHand.winners && currentHand.winners.length > 0 && (
                        <span className="text-xs text-emerald-400 font-bold bg-emerald-950/80 border border-emerald-800/60 !px-2.5 !py-1 rounded-lg">
                          🏆 {currentHand.winners.map(w => {
                            const pl = currentHand.players.find(p => p.id === w.playerId);
                            return `${pl?.name || w.playerId} (+$${w.amount})`;
                          }).join(', ')}
                        </span>
                      )}
                      {heroDeltaByHand.get(currentHand.handNumber) !== undefined && (() => {
                        const heroDelta = heroDeltaByHand.get(currentHand.handNumber)!;
                        return (
                          <span className={`text-xs font-bold font-mono !px-2.5 !py-1 rounded-lg border flex items-center gap-1.5 shadow-sm ${
                            heroDelta > 0 
                              ? 'bg-emerald-950/80 text-emerald-400 border-emerald-800/60' 
                              : heroDelta < 0 
                              ? 'bg-rose-950/80 text-rose-400 border-rose-800/60' 
                              : 'bg-gray-800/80 text-gray-300 border-gray-700/60'
                          }`}>
                            <span>Hero:</span>
                            <span className={heroDelta > 0 ? 'text-emerald-300' : heroDelta < 0 ? 'text-rose-300' : 'text-gray-300'}>
                              {heroDelta > 0 ? `+$${heroDelta}` : heroDelta < 0 ? `-$${Math.abs(heroDelta)}` : '±$0'}
                            </span>
                          </span>
                        );
                      })()}
                    </div>
                  </div>

                  <div className="flex items-center gap-2.5 flex-wrap">
                    <button
                      onClick={() => setShowAllHoleCards(!showAllHoleCards)}
                      className={`!px-3 !py-1.5 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
                        showAllHoleCards 
                          ? 'bg-blue-900/60 border-blue-500 text-white' 
                          : 'bg-gray-800 border-gray-700 text-gray-300'
                      }`}
                    >
                      {showAllHoleCards ? '👁️ Alle Karten aufgedeckt' : '🙈 Gegner-Karten verdeckt'}
                    </button>

                    <button
                      onClick={() => exportHandToJson(currentHand, tournament)}
                      className="!px-3 !py-1.5 bg-gray-800 hover:bg-gray-700 text-gray-200 hover:text-white rounded-xl text-xs font-bold border border-gray-700 flex items-center gap-1.5 transition-colors cursor-pointer shadow-sm"
                      title="Diese Hand als JSON herunterladen"
                    >
                      📥 Hand JSON
                    </button>

                    <button
                      onClick={() => setIsAICoachOpen(true)}
                      className="!px-3.5 !py-1.5 bg-gradient-to-r from-purple-600 via-indigo-600 to-blue-600 hover:from-purple-500 hover:to-indigo-500 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all shadow-md shadow-purple-950/40 hover:scale-105 active:scale-95 cursor-pointer border border-purple-400/30"
                      title="Diese Hand mit Gemini AI analysieren und spezifische Fragen stellen"
                    >
                      <span>✨</span>
                      <span>AI Coach</span>
                    </button>
                  </div>
                </div>

                {/* Replay Controls & Scrubber */}
                <div className="bg-gray-900 border border-gray-800 !px-4 !py-3 rounded-2xl shadow-xl !space-y-2.5">
                  <div className="flex flex-col sm:flex-row items-center justify-between gap-3">
                    <div className="flex items-center gap-2">
                      <button
                        onClick={() => {
                          setIsPlaying(false);
                          setCurrentFrameIndex(0);
                        }}
                        className="!px-3 !py-1.5 bg-gray-800 hover:bg-gray-700 rounded-xl text-xs font-bold transition-colors cursor-pointer border border-gray-700"
                        title="Zum Anfang springen"
                      >
                        ⏮️
                      </button>

                      <button
                        onClick={() => {
                          if (!isPlaying && currentFrameIndex >= replayFrames.length - 1) {
                            setCurrentFrameIndex(0);
                          }
                          setIsPlaying(!isPlaying);
                        }}
                        className={`!px-5 !py-1.5 rounded-xl text-xs font-black transition-all cursor-pointer shadow flex items-center gap-1.5 ${
                          isPlaying 
                            ? 'bg-amber-600 hover:bg-amber-500 text-white' 
                            : 'bg-emerald-600 hover:bg-emerald-500 text-white'
                        }`}
                        title="Tastatur: Leertaste für Pause/Play, Pfeiltasten ← / → für Schritte"
                      >
                        {isPlaying ? '⏸️ Pause' : '▶️ Replay'}
                      </button>

                      <button
                        onClick={() => {
                          setIsPlaying(false);
                          setCurrentFrameIndex(replayFrames.length - 1);
                        }}
                        className="!px-3 !py-1.5 bg-gray-800 hover:bg-gray-700 rounded-xl text-xs font-bold transition-colors cursor-pointer border border-gray-700"
                        title="Zum Showdown springen"
                      >
                        ⏭️
                      </button>

                      <div className="flex bg-black/40 rounded-xl !p-0.5 border border-gray-800 text-[11px] ml-1">
                        {[
                          { label: '0.75x', ms: 1400 },
                          { label: '1x', ms: 1000 },
                          { label: '1.5x', ms: 600 }
                        ].map(sp => (
                          <button
                            key={sp.label}
                            onClick={() => setPlaybackSpeed(sp.ms)}
                            className={`!px-2.5 !py-1 rounded font-bold transition-colors cursor-pointer ${
                              playbackSpeed === sp.ms ? 'bg-gray-800 text-white' : 'text-gray-400 hover:text-white'
                            }`}
                          >
                            {sp.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* Current Replay Status */}
                    <div className="text-xs font-mono font-bold text-gray-300 bg-black/40 !px-3 !py-1.5 rounded-xl border border-gray-800 text-center">
                      <span className="text-blue-400 uppercase mr-2">{currentFrame.street}:</span>
                      {currentFrame.description}
                    </div>
                  </div>

                  {/* Scrubber & Timeline Bar */}
                  <div className="flex items-center gap-3 !pt-1">
                    <span className="text-[11px] text-gray-500 font-mono">
                      {currentFrameIndex + 1}/{replayFrames.length}
                    </span>
                    <input 
                      type="range"
                      min="0"
                      max={Math.max(0, replayFrames.length - 1)}
                      value={currentFrameIndex}
                      onChange={(e) => {
                        setIsPlaying(false);
                        setCurrentFrameIndex(parseInt(e.target.value, 10));
                      }}
                      className="w-full h-2 bg-gray-800 rounded-lg appearance-none cursor-pointer accent-blue-500"
                    />
                  </div>

                  {/* Manual Street Buttons */}
                  <div className="flex items-center justify-between gap-1.5 border-t border-gray-800/80 !pt-2 flex-wrap">
                    <div className="flex items-center gap-2">
                      <span className="text-[11px] font-bold uppercase tracking-wider text-gray-400 !px-1">
                        Schnellwahl:
                      </span>
                      <span className="text-[10px] text-gray-500 font-mono hidden md:inline-block bg-black/30 !px-2 !py-0.5 rounded border border-gray-800">
                        ⌨️ Space: Play/Pause • ← / →: Schritt
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5 sm:gap-2 flex-wrap">
                      {(['preflop', 'flop', 'turn', 'river', 'showdown'] as const).map(street => (
                        <button
                          key={street}
                          onClick={() => jumpToStreet(street)}
                          className={`!px-3 !py-1 rounded-lg text-xs font-bold uppercase tracking-wider transition-all cursor-pointer ${
                            currentFrame.street === street 
                              ? 'bg-blue-600 text-white shadow' 
                              : 'bg-gray-800 text-gray-400 hover:text-white'
                          }`}
                        >
                          {street === 'showdown' ? '🏆 Showdown' : street}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                {/* The Full Poker Table (Full size preview, no distortion, zero bottom padding on parent) */}
                <div className="bg-gray-900/90 border border-gray-800 !py-16 sm:!py-20 !px-4 sm:!px-8 rounded-3xl relative shadow-xl flex items-center justify-center">
                  <div className="absolute inset-0 bg-emerald-950/20 pointer-events-none rounded-3xl" style={{ backgroundImage: 'radial-gradient(circle, transparent 20%, #000 160%)' }}></div>
                  
                  <div className="relative z-10 w-full max-w-4xl scale-[0.88] sm:scale-[0.92] lg:scale-[0.96] xl:scale-[0.98] transform-gpu origin-center">
                    <PokerTable 
                      players={framePlayers}
                      communityCards={frameCommunityCards}
                      pots={framePots}
                      dealerIndex={currentHand.dealerIndex || 0}
                      activePlayerIndex={activeSeatIndex}
                      showAllCards={showAllHoleCards}
                      overrideShowdownResults={currentFrame.isEnd ? currentHand.winners : null}
                      className="my-1"
                    />
                  </div>
                </div>

              </div>
            ) : (
              <div className="flex-1 flex items-center justify-center text-gray-500 flex-col !p-12">
                <div className="text-4xl !mb-3">📭</div>
                <p className="text-sm">Keine Hände für den gewählten Filter gefunden.</p>
              </div>
            )}
          </div>

          {/* Right Column: Coach Review meiner Aktion */}
          <div className="w-full lg:w-88 xl:w-96 bg-[#0d0e14] border-t lg:border-t-0 lg:border-l border-gray-800 flex flex-col shrink-0 overflow-y-auto !p-5 !space-y-4">
            {currentHand ? (
              <>
                {/* Header */}
                <div className="border-b border-gray-800 pb-3 flex items-center justify-between">
                  <div>
                    <h3 className="text-sm font-black text-white uppercase tracking-wider flex items-center gap-1.5">
                      Review
                    </h3>
                    <p className="text-[11px] text-gray-400 mt-0.5">
                      Hand #{currentHand.handNumber} • Coach Feedback
                    </p>
                  </div>
                  {activeStreetDecision?.analysis && (
                    <div className={`!px-2.5 !py-1 rounded-full border text-[11px] font-bold uppercase tracking-wider ${getRatingColor(activeStreetDecision.analysis.rating)}`}>
                      {activeStreetDecision.analysis.ratingScore}/100 Pkt
                    </div>
                  )}
                </div>

                {/* Multiple Decisions Tabs in Current Hand */}
                {handDecisions.length > 1 && (
                  <div className="bg-black/50 p-1 rounded-xl border border-gray-800 flex flex-wrap items-center gap-1.5">
                    {handDecisions.map((d, i) => {
                      const isSel = activeDecisionIndex === i;
                      const rating = d.analysis?.rating;
                      const sameStreetDecs = handDecisions.filter(x => x.street === d.street);
                      const streetSeq = sameStreetDecs.findIndex(x => x === d) + 1;
                      const tabTitle = sameStreetDecs.length > 1
                        ? `${d.street} #${streetSeq}`
                        : d.street;

                      return (
                        <button
                          key={i}
                          onClick={() => {
                            const targetFrame = decisionFrameIndices[i] ?? 0;
                            setCurrentFrameIndex(targetFrame);
                            setIsPlaying(false);
                          }}
                          className={`flex-1 min-w-[75px] !py-1.5 !px-2.5 rounded-lg text-xs font-bold capitalize transition-all cursor-pointer flex items-center justify-center gap-1.5 whitespace-nowrap ${
                            isSel ? 'bg-blue-600 text-white shadow-md' : 'text-gray-400 hover:text-white hover:bg-gray-800/60'
                          }`}
                          title={`Springe zu Entscheidung: ${tabTitle}`}
                        >
                          <span>{tabTitle}</span>
                          <span className={`w-2 h-2 rounded-full shrink-0 ${
                            rating === 'optimal' || rating === 'good' ? 'bg-emerald-400' :
                            rating === 'acceptable' || rating === 'suboptimal' ? 'bg-amber-400' : 'bg-rose-500'
                          }`} />
                        </button>
                      );
                    })}
                  </div>
                )}

                {activeStreetDecision?.analysis ? (
                  <div className="!space-y-4">
                    {/* Hero's Action Card */}
                    <div className="bg-gray-900 border border-gray-800 !p-4 rounded-2xl shadow-sm">
                      <div className="flex justify-between items-center mb-1.5">
                        <span className="text-[11px] font-bold text-gray-400 uppercase tracking-wider">
                          Deine Aktion ({activeStreetDecision.street})
                        </span>
                        <span className={`text-[10px] !px-2 !py-0.5 rounded-full border font-bold uppercase tracking-wider ${getRatingColor(activeStreetDecision.analysis.rating)}`}>
                          {activeStreetDecision.analysis.rating}
                        </span>
                      </div>
                      <div className="text-lg font-black text-white capitalize font-mono">
                        {activeStreetDecision.action.action.replace('_', ' ')}
                        {activeStreetDecision.action.amount > 0 && ` auf $${activeStreetDecision.action.amount}`}
                      </div>
                    </div>

                    {/* Optimal Play Card */}
                    <div className="bg-emerald-950/20 border border-emerald-800/40 !p-4 rounded-2xl shadow-sm">
                      <span className="text-[11px] font-bold text-emerald-400 uppercase tracking-wider block mb-1.5">
                        Optimale Aktion (Coach)
                      </span>
                      <div className="text-lg font-black text-emerald-300 capitalize font-mono">
                        {activeStreetDecision.analysis.optimalAction.replace('_', ' ')}
                        {activeStreetDecision.analysis.optimalAmount !== undefined && activeStreetDecision.analysis.optimalAmount > 0 && ` auf $${activeStreetDecision.analysis.optimalAmount}`}
                      </div>
                    </div>

                    {/* Math / Strategy Stats */}
                    <div className="grid grid-cols-2 gap-2.5">
                      <div className="bg-gray-900/90 !p-3 rounded-xl border border-gray-800 text-center">
                        <div className="text-[10px] text-gray-400 uppercase font-semibold">Equity</div>
                        <div className="text-blue-400 font-bold font-mono text-base mt-0.5">
                          {(activeStreetDecision.analysis.equity * 100).toFixed(1)}%
                        </div>
                      </div>
                      <div className="bg-gray-900/90 !p-3 rounded-xl border border-gray-800 text-center">
                        <div className="text-[10px] text-gray-400 uppercase font-semibold">Pot Odds</div>
                        <div className="text-amber-400 font-bold font-mono text-base mt-0.5">
                          {(activeStreetDecision.analysis.potOdds * 100).toFixed(1)}%
                        </div>
                      </div>
                    </div>

                    {/* Explanation */}
                    <div className="bg-gray-900 border border-gray-800 !p-4 rounded-2xl !space-y-2.5 shadow-sm">
                      <h4 className="text-xs uppercase tracking-wider text-blue-400 font-bold flex items-center gap-1.5">
                        <span>📊</span> Begründung
                      </h4>
                      <p className="text-gray-300 text-xs leading-relaxed bg-black/40 !p-3.5 rounded-xl border border-gray-800/80">
                        {activeStreetDecision.analysis.explanation}
                      </p>

                      {activeStreetDecision.analysis.detailedBreakdown && activeStreetDecision.analysis.detailedBreakdown.length > 0 && (
                        <div className="!space-y-1.5 !pt-1">
                          {activeStreetDecision.analysis.detailedBreakdown.map((item, i) => (
                            <div key={i} className="text-xs bg-gray-800/70 text-gray-300 !px-3 !py-1.5 rounded-lg border border-gray-700/60 flex items-start gap-2">
                              <span className="text-blue-400 font-bold mt-0.5">•</span>
                              <span className="leading-snug">{item}</span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                    {/* Ask Gemini AI Coach */}
                    <button
                      onClick={() => setIsAICoachOpen(true)}
                      className="w-full !py-3 !px-4 bg-gradient-to-r from-purple-600 via-indigo-600 to-blue-600 hover:from-purple-500 hover:to-indigo-500 text-white font-bold text-xs rounded-xl shadow-lg shadow-purple-950/40 flex items-center justify-center gap-2 transition-all hover:scale-[1.02] active:scale-[0.98] cursor-pointer border border-purple-400/30"
                    >
                      <span className="text-base">✨</span>
                      <span>Mit Gemini AI analysieren & Fragen stellen</span>
                    </button>
                  </div>
                ) : (
                  <div className="bg-gray-900/60 border border-gray-800/80 rounded-2xl !p-6 text-center text-gray-400 flex flex-col items-center justify-center my-8">
                    <span className="text-3xl mb-2">ℹ️</span>
                    <h4 className="text-sm font-bold text-gray-200 mb-1">Keine eigene Aktion</h4>
                    <p className="text-xs text-gray-400 leading-relaxed mb-3">
                      In dieser Hand gab es keine eigene Entscheidung für dich (z.B. vor dir gefoldet oder kein Einsatz nötig).
                    </p>
                    <button
                      onClick={() => setIsAICoachOpen(true)}
                      className="px-4 py-2 bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-500 hover:to-indigo-500 text-white font-bold text-xs rounded-xl shadow-md cursor-pointer hover:scale-105 transition-all flex items-center gap-1.5"
                    >
                      <span>✨</span>
                      <span>Handverlauf mit AI analysieren</span>
                    </button>
                  </div>
                )}
              </>
            ) : null}
          </div>

        </div>
      ) : (
        /* Data Science Overview Tab with full viewport width and 50% / 25% / 25% layout */
        <div className="flex-1 overflow-y-auto !p-4 lg:!p-5 bg-[#0b0c10]">
          {analytics && (
            <div className="w-full !space-y-3.5">
              
              {/* Top KPI Cards - 2 Compact Rows with Rich Explanatory Tooltips */}
              <div className="space-y-2">
                {/* Row 1: Decision Quality & Preflop Profile */}
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
                  {/* 1. Overall Accuracy */}
                  <div className="relative group hover:z-40 bg-gray-900/90 hover:bg-gray-900 border border-gray-800/90 hover:border-gray-700 !px-3 !py-2 rounded-xl shadow-sm transition-all flex flex-col justify-between">
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-[10px] font-bold text-gray-400 uppercase tracking-wider truncate">Accuracy</span>
                      <span className="text-[10px] text-gray-500 group-hover:text-blue-400 transition-colors shrink-0 cursor-help" title="Details anzeigen">ⓘ</span>
                    </div>
                    <div className="text-xl sm:text-2xl font-black leading-tight my-0.5 text-emerald-400">
                      {analytics.accuracyScore}%
                    </div>
                    <span className="text-[10px] text-gray-500 truncate leading-none">Ø Coach Score</span>

                    {/* Tooltip */}
                    <div className="absolute z-50 pointer-events-none group-hover:pointer-events-auto opacity-0 group-hover:opacity-100 transition-all duration-150 top-full mt-1.5 left-0 w-64 sm:w-72 bg-[#12141c] border border-gray-700/90 rounded-xl p-3 shadow-2xl shadow-black/95 text-left backdrop-blur-md">
                      <div className="flex items-center justify-between gap-2 mb-1.5 pb-1.5 border-b border-gray-800">
                        <span className="font-bold text-white text-xs flex items-center gap-1.5">🎯 Overall Accuracy</span>
                        <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-emerald-950/80 text-emerald-300 border border-emerald-800/60 uppercase tracking-wider">Score</span>
                      </div>
                      <p className="text-[11px] text-gray-300 leading-relaxed mb-2">
                        Misst die mathematische Qualität all deiner Entscheidungen (0–100%) basierend auf Pot Odds, Hand-Equity, Position und EV.
                      </p>
                      <div className="bg-black/60 rounded-lg p-2 border border-gray-800/80 space-y-1 text-[10px]">
                        <div className="text-amber-300 flex items-start gap-1">
                          <span className="font-bold shrink-0">🎯 Richtwert:</span>
                          <span className="text-gray-300">&gt; 80% Exzellent • 65–80% Solide • &lt; 65% Fehleranfällig</span>
                        </div>
                        <div className="text-emerald-300 flex items-start gap-1">
                          <span className="font-bold shrink-0">💡 Praxistipp:</span>
                          <span className="text-gray-400">Vermeide teure Bluffs in Multiway-Pots, um deinen Score sofort stabil zu halten.</span>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* 2. Optimal Moves */}
                  <div className="relative group hover:z-40 bg-gray-900/90 hover:bg-gray-900 border border-gray-800/90 hover:border-gray-700 !px-3 !py-2 rounded-xl shadow-sm transition-all flex flex-col justify-between">
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-[10px] font-bold text-gray-400 uppercase tracking-wider truncate">Optimal Moves</span>
                      <span className="text-[10px] text-gray-500 group-hover:text-blue-400 transition-colors shrink-0 cursor-help" title="Details anzeigen">ⓘ</span>
                    </div>
                    <div className="text-xl sm:text-2xl font-black leading-tight my-0.5 text-blue-400">
                      {analytics.optimalRatio}%
                    </div>
                    <span className="text-[10px] text-gray-500 truncate leading-none">
                      {analytics.optimal + analytics.good}/{analytics.totalDecisions} Züge ({analytics.handOptimal + analytics.handGood}/{analytics.totalHands} Hände)
                    </span>

                    {/* Tooltip */}
                    <div className="absolute z-50 pointer-events-none group-hover:pointer-events-auto opacity-0 group-hover:opacity-100 transition-all duration-150 top-full mt-1.5 left-0 sm:left-0 lg:left-0 w-64 sm:w-72 bg-[#12141c] border border-gray-700/90 rounded-xl p-3 shadow-2xl shadow-black/95 text-left backdrop-blur-md">
                      <div className="flex items-center justify-between gap-2 mb-1.5 pb-1.5 border-b border-gray-800">
                        <span className="font-bold text-white text-xs flex items-center gap-1.5">✨ Optimal & Gute Züge</span>
                        <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-blue-950/80 text-blue-300 border border-blue-800/60 uppercase tracking-wider">Präzision</span>
                      </div>
                      <p className="text-[11px] text-gray-300 leading-relaxed mb-2">
                        Prozentualer Anteil deiner Entscheidungen, die vom Coach als "Optimal" (100/100) oder "Gut" gewertet wurden.
                      </p>
                      <div className="bg-black/60 rounded-lg p-2 border border-gray-800/80 space-y-1 text-[10px]">
                        <div className="text-amber-300 flex items-start gap-1">
                          <span className="font-bold shrink-0">🎯 Richtwert:</span>
                          <span className="text-gray-300">&gt; 75% Hohe Regeltreue • 60–75% Durchschnitt</span>
                        </div>
                        <div className="text-emerald-300 flex items-start gap-1">
                          <span className="font-bold shrink-0">💡 Praxistipp:</span>
                          <span className="text-gray-400">Halte dich an strukturierte Preflop-Ranges, um einfache Flüchtigkeitsfehler zu eliminieren.</span>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* 3. Gespielte Hände % (Saw Flop %) */}
                  <div className="relative group hover:z-40 bg-gray-900/90 hover:bg-gray-900 border border-gray-800/90 hover:border-gray-700 !px-3 !py-2 rounded-xl shadow-sm transition-all flex flex-col justify-between">
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-[10px] font-bold text-gray-400 uppercase tracking-wider truncate">Gespielte Hände</span>
                      <span className="text-[10px] text-gray-500 group-hover:text-blue-400 transition-colors shrink-0 cursor-help" title="Details anzeigen">ⓘ</span>
                    </div>
                    <div className="text-xl sm:text-2xl font-black leading-tight my-0.5 text-cyan-400">
                      {analytics.playedHandsRatio}%
                    </div>
                    <span className="text-[10px] text-gray-500 truncate leading-none">
                      {analytics.playedHandsCount}/{analytics.totalHands} Hände (Flop)
                    </span>

                    {/* Tooltip */}
                    <div className="absolute z-50 pointer-events-none group-hover:pointer-events-auto opacity-0 group-hover:opacity-100 transition-all duration-150 top-full mt-1.5 left-0 sm:right-0 lg:left-1/2 lg:-translate-x-1/2 w-64 sm:w-72 bg-[#12141c] border border-gray-700/90 rounded-xl p-3 shadow-2xl shadow-black/95 text-left backdrop-blur-md">
                      <div className="flex items-center justify-between gap-2 mb-1.5 pb-1.5 border-b border-gray-800">
                        <span className="font-bold text-white text-xs flex items-center gap-1.5">🃏 Gespielte Hände (Saw Flop %)</span>
                        <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-cyan-950/80 text-cyan-300 border border-cyan-800/60 uppercase tracking-wider">Aktivität</span>
                      </div>
                      <p className="text-[11px] text-gray-300 leading-relaxed mb-2">
                        Prozentsatz aller ausgeteilten Hände, bei denen du nicht vor dem Flop ausgestiegen bist (inklusive erzwungener BB-Checks). Zeigt deine tatsächliche Postflop-Präsenz.
                      </p>
                      <div className="bg-black/60 rounded-lg p-2 border border-gray-800/80 space-y-1 text-[10px]">
                        <div className="text-amber-300 flex items-start gap-1">
                          <span className="font-bold shrink-0">🎯 Richtwert:</span>
                          <span className="text-gray-300">20–28% Ausgewogen • &gt; 32% Zu loose • &lt; 18% Zu tight</span>
                        </div>
                        <div className="text-emerald-300 flex items-start gap-1">
                          <span className="font-bold shrink-0">💡 Praxistipp:</span>
                          <span className="text-gray-400">Liegt dieser Wert stark über deinem VPIP, checkst/verteidigst du deinen Big Blind eventuell zu passiv.</span>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* 4. VPIP */}
                  <div className="relative group hover:z-40 bg-gray-900/90 hover:bg-gray-900 border border-gray-800/90 hover:border-gray-700 !px-3 !py-2 rounded-xl shadow-sm transition-all flex flex-col justify-between">
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-[10px] font-bold text-gray-400 uppercase tracking-wider truncate">VPIP</span>
                      <span className="text-[10px] text-gray-500 group-hover:text-blue-400 transition-colors shrink-0 cursor-help" title="Details anzeigen">ⓘ</span>
                    </div>
                    <div className="text-xl sm:text-2xl font-black leading-tight my-0.5 text-purple-400">
                      {analytics.vpip}%
                    </div>
                    <span className="text-[10px] text-gray-500 truncate leading-none">Freiwillig im Pot</span>

                    {/* Tooltip */}
                    <div className="absolute z-50 pointer-events-none group-hover:pointer-events-auto opacity-0 group-hover:opacity-100 transition-all duration-150 top-full mt-1.5 left-0 sm:left-0 lg:left-1/2 lg:-translate-x-1/2 w-64 sm:w-72 bg-[#12141c] border border-gray-700/90 rounded-xl p-3 shadow-2xl shadow-black/95 text-left backdrop-blur-md">
                      <div className="flex items-center justify-between gap-2 mb-1.5 pb-1.5 border-b border-gray-800">
                        <span className="font-bold text-white text-xs flex items-center gap-1.5">💰 VPIP (Voluntarily Put in Pot)</span>
                        <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-purple-950/80 text-purple-300 border border-purple-800/60 uppercase tracking-wider">Preflop</span>
                      </div>
                      <p className="text-[11px] text-gray-300 leading-relaxed mb-2">
                        Wie oft du freiwillig Chips vor dem Flop gesetzt oder gecallt hast. Kostenlose Checks im ungeraisten Big Blind sind ausgeschlossen.
                      </p>
                      <div className="bg-black/60 rounded-lg p-2 border border-gray-800/80 space-y-1 text-[10px]">
                        <div className="text-amber-300 flex items-start gap-1">
                          <span className="font-bold shrink-0">🎯 Richtwert:</span>
                          <span className="text-gray-300">18–26% Tight-Aggressive (TAG) • &gt; 35% Calling Station</span>
                        </div>
                        <div className="text-emerald-300 flex items-start gap-1">
                          <span className="font-bold shrink-0">💡 Praxistipp:</span>
                          <span className="text-gray-400">Ein VPIP über 30% ist der häufigste Grund für unnötige Chip-Verluste vor den Antes.</span>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* 5. PFR */}
                  <div className="relative group hover:z-40 bg-gray-900/90 hover:bg-gray-900 border border-gray-800/90 hover:border-gray-700 !px-3 !py-2 rounded-xl shadow-sm transition-all flex flex-col justify-between">
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-[10px] font-bold text-gray-400 uppercase tracking-wider truncate">PFR</span>
                      <span className="text-[10px] text-gray-500 group-hover:text-blue-400 transition-colors shrink-0 cursor-help" title="Details anzeigen">ⓘ</span>
                    </div>
                    <div className="text-xl sm:text-2xl font-black leading-tight my-0.5 text-amber-400">
                      {analytics.pfr}%
                    </div>
                    <span className="text-[10px] text-gray-500 truncate leading-none">Preflop Raise</span>

                    {/* Tooltip */}
                    <div className="absolute z-50 pointer-events-none group-hover:pointer-events-auto opacity-0 group-hover:opacity-100 transition-all duration-150 top-full mt-1.5 right-0 sm:left-1/2 sm:-translate-x-1/2 lg:right-0 w-64 sm:w-72 bg-[#12141c] border border-gray-700/90 rounded-xl p-3 shadow-2xl shadow-black/95 text-left backdrop-blur-md">
                      <div className="flex items-center justify-between gap-2 mb-1.5 pb-1.5 border-b border-gray-800">
                        <span className="font-bold text-white text-xs flex items-center gap-1.5">⚡ PFR (Preflop Raise)</span>
                        <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-amber-950/80 text-amber-300 border border-amber-800/60 uppercase tracking-wider">Aggression</span>
                      </div>
                      <p className="text-[11px] text-gray-300 leading-relaxed mb-2">
                        Wie oft du vor dem Flop mit einem Raise oder All-In in die Hand eingestiegen bist.
                      </p>
                      <div className="bg-black/60 rounded-lg p-2 border border-gray-800/80 space-y-1 text-[10px]">
                        <div className="text-amber-300 flex items-start gap-1">
                          <span className="font-bold shrink-0">🎯 Richtwert:</span>
                          <span className="text-gray-300">14–22% (Differenz zu VPIP ideal 3–7%)</span>
                        </div>
                        <div className="text-emerald-300 flex items-start gap-1">
                          <span className="font-bold shrink-0">💡 Praxistipp:</span>
                          <span className="text-gray-400">Ist die Lücke zwischen VPIP und PFR groß, limpst du zu viel. Erhöhe lieber oder folde direkt!</span>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* 6. 3-Bet % */}
                  <div className="relative group hover:z-40 bg-gray-900/90 hover:bg-gray-900 border border-gray-800/90 hover:border-gray-700 !px-3 !py-2 rounded-xl shadow-sm transition-all flex flex-col justify-between">
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-[10px] font-bold text-gray-400 uppercase tracking-wider truncate">3-Bet</span>
                      <span className="text-[10px] text-gray-500 group-hover:text-blue-400 transition-colors shrink-0 cursor-help" title="Details anzeigen">ⓘ</span>
                    </div>
                    <div className="text-xl sm:text-2xl font-black leading-tight my-0.5 text-violet-400">
                      {analytics.threeBetRatio}%
                    </div>
                    <span className="text-[10px] text-gray-500 truncate leading-none">
                      {analytics.threeBetCount}/{analytics.threeBetOpportunities} Re-Raises
                    </span>

                    {/* Tooltip */}
                    <div className="absolute z-50 pointer-events-none group-hover:pointer-events-auto opacity-0 group-hover:opacity-100 transition-all duration-150 top-full mt-1.5 right-0 w-64 sm:w-72 bg-[#12141c] border border-gray-700/90 rounded-xl p-3 shadow-2xl shadow-black/95 text-left backdrop-blur-md">
                      <div className="flex items-center justify-between gap-2 mb-1.5 pb-1.5 border-b border-gray-800">
                        <span className="font-bold text-white text-xs flex items-center gap-1.5">🔥 3-Bet % (Re-Raise)</span>
                        <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-violet-950/80 text-violet-300 border border-violet-800/60 uppercase tracking-wider">Initiative</span>
                      </div>
                      <p className="text-[11px] text-gray-300 leading-relaxed mb-2">
                        Wie oft du gegen einen vor dir erfolgten Open-Raise nochmals erhöht (3-bettet) hast, wenn du die Chance hattest.
                      </p>
                      <div className="bg-black/60 rounded-lg p-2 border border-gray-800/80 space-y-1 text-[10px]">
                        <div className="text-amber-300 flex items-start gap-1">
                          <span className="font-bold shrink-0">🎯 Richtwert:</span>
                          <span className="text-gray-300">6–10% im Turnierspiel</span>
                        </div>
                        <div className="text-emerald-300 flex items-start gap-1">
                          <span className="font-bold shrink-0">💡 Praxistipp:</span>
                          <span className="text-gray-400">Isoliere schwächere Open-Raiser mit 3-Bets, um den Pot vor oder direkt am Flop mit Initiative mitzunehmen.</span>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Row 2: Postflop, Aggression, Showdown & Bilanz */}
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
                  {/* 7. Aggression (AF) */}
                  <div className="relative group hover:z-40 bg-gray-900/90 hover:bg-gray-900 border border-gray-800/90 hover:border-gray-700 !px-3 !py-2 rounded-xl shadow-sm transition-all flex flex-col justify-between">
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-[10px] font-bold text-gray-400 uppercase tracking-wider truncate">Aggression (AF)</span>
                      <span className="text-[10px] text-gray-500 group-hover:text-blue-400 transition-colors shrink-0 cursor-help" title="Details anzeigen">ⓘ</span>
                    </div>
                    <div className="text-xl sm:text-2xl font-black leading-tight my-0.5 text-rose-400">
                      {analytics.afRatio} <span className="text-xs font-normal text-gray-400">({analytics.af}%)</span>
                    </div>
                    <span className="text-[10px] text-gray-500 truncate leading-none">Bet/Raise vs Call</span>

                    {/* Tooltip */}
                    <div className="absolute z-50 pointer-events-none group-hover:pointer-events-auto opacity-0 group-hover:opacity-100 transition-all duration-150 top-full mt-1.5 left-0 w-64 sm:w-72 bg-[#12141c] border border-gray-700/90 rounded-xl p-3 shadow-2xl shadow-black/95 text-left backdrop-blur-md">
                      <div className="flex items-center justify-between gap-2 mb-1.5 pb-1.5 border-b border-gray-800">
                        <span className="font-bold text-white text-xs flex items-center gap-1.5">🥊 Aggression Factor (AF)</span>
                        <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-rose-950/80 text-rose-300 border border-rose-800/60 uppercase tracking-wider">Postflop</span>
                      </div>
                      <p className="text-[11px] text-gray-300 leading-relaxed mb-2">
                        Verhältnis deiner aktiven Bets und Raises zu deinen passiven Calls auf Flop, Turn und River.
                      </p>
                      <div className="bg-black/60 rounded-lg p-2 border border-gray-800/80 space-y-1 text-[10px]">
                        <div className="text-amber-300 flex items-start gap-1">
                          <span className="font-bold shrink-0">🎯 Richtwert:</span>
                          <span className="text-gray-300">AF 2.0–3.5 (bzw. 60–75%) • &lt; 1.5 Zu passiv</span>
                        </div>
                        <div className="text-emerald-300 flex items-start gap-1">
                          <span className="font-bold shrink-0">💡 Praxistipp:</span>
                          <span className="text-gray-400">Poker belohnt Initiative. Spiele starke Draws und gute Hände lieber als Bet/Raise statt passiv hinterherzucallen.</span>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* 8. C-Bet % */}
                  <div className="relative group hover:z-40 bg-gray-900/90 hover:bg-gray-900 border border-gray-800/90 hover:border-gray-700 !px-3 !py-2 rounded-xl shadow-sm transition-all flex flex-col justify-between">
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-[10px] font-bold text-gray-400 uppercase tracking-wider truncate">C-Bet</span>
                      <span className="text-[10px] text-gray-500 group-hover:text-blue-400 transition-colors shrink-0 cursor-help" title="Details anzeigen">ⓘ</span>
                    </div>
                    <div className="text-xl sm:text-2xl font-black leading-tight my-0.5 text-orange-400">
                      {analytics.cbetRatio}%
                    </div>
                    <span className="text-[10px] text-gray-500 truncate leading-none">
                      {analytics.cbetCount}/{analytics.cbetOpportunities} Flops
                    </span>

                    {/* Tooltip */}
                    <div className="absolute z-50 pointer-events-none group-hover:pointer-events-auto opacity-0 group-hover:opacity-100 transition-all duration-150 top-full mt-1.5 left-0 sm:left-0 lg:left-0 w-64 sm:w-72 bg-[#12141c] border border-gray-700/90 rounded-xl p-3 shadow-2xl shadow-black/95 text-left backdrop-blur-md">
                      <div className="flex items-center justify-between gap-2 mb-1.5 pb-1.5 border-b border-gray-800">
                        <span className="font-bold text-white text-xs flex items-center gap-1.5">🎯 C-Bet % (Continuation Bet)</span>
                        <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-orange-950/80 text-orange-300 border border-orange-800/60 uppercase tracking-wider">Flop</span>
                      </div>
                      <p className="text-[11px] text-gray-300 leading-relaxed mb-2">
                        Wie oft du als Preflop-Raiser auf dem Flop direkt eine Fortsetzungswette gebracht hast, um die Initiative zu behalten.
                      </p>
                      <div className="bg-black/60 rounded-lg p-2 border border-gray-800/80 space-y-1 text-[10px]">
                        <div className="text-amber-300 flex items-start gap-1">
                          <span className="font-bold shrink-0">🎯 Richtwert:</span>
                          <span className="text-gray-300">55–70% Ausgewogen • &gt; 80% Zu vorhersehbar</span>
                        </div>
                        <div className="text-emerald-300 flex items-start gap-1">
                          <span className="font-bold shrink-0">💡 Praxistipp:</span>
                          <span className="text-gray-400">Auf trockenen Boards mit Ass oder König fast immer setzen; koordinierte Boards auch mal kontrolliert checken.</span>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* 9. WTSD % */}
                  <div className="relative group hover:z-40 bg-gray-900/90 hover:bg-gray-900 border border-gray-800/90 hover:border-gray-700 !px-3 !py-2 rounded-xl shadow-sm transition-all flex flex-col justify-between">
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-[10px] font-bold text-gray-400 uppercase tracking-wider truncate">WTSD</span>
                      <span className="text-[10px] text-gray-500 group-hover:text-blue-400 transition-colors shrink-0 cursor-help" title="Details anzeigen">ⓘ</span>
                    </div>
                    <div className="text-xl sm:text-2xl font-black leading-tight my-0.5 text-indigo-400">
                      {analytics.wtsd}%
                    </div>
                    <span className="text-[10px] text-gray-500 truncate leading-none">
                      {analytics.heroShowdowns}/{analytics.playedHandsCount} Flops
                    </span>

                    {/* Tooltip */}
                    <div className="absolute z-50 pointer-events-none group-hover:pointer-events-auto opacity-0 group-hover:opacity-100 transition-all duration-150 top-full mt-1.5 left-0 sm:right-0 lg:left-1/2 lg:-translate-x-1/2 w-64 sm:w-72 bg-[#12141c] border border-gray-700/90 rounded-xl p-3 shadow-2xl shadow-black/95 text-left backdrop-blur-md">
                      <div className="flex items-center justify-between gap-2 mb-1.5 pb-1.5 border-b border-gray-800">
                        <span className="font-bold text-white text-xs flex items-center gap-1.5">👁️ WTSD (Went to Showdown)</span>
                        <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-indigo-950/80 text-indigo-300 border border-indigo-800/60 uppercase tracking-wider">River</span>
                      </div>
                      <p className="text-[11px] text-gray-300 leading-relaxed mb-2">
                        Prozentsatz der von dir gespielten Flops, bei denen du bis zum finalen Showdown im Pot geblieben bist.
                      </p>
                      <div className="bg-black/60 rounded-lg p-2 border border-gray-800/80 space-y-1 text-[10px]">
                        <div className="text-amber-300 flex items-start gap-1">
                          <span className="font-bold shrink-0">🎯 Richtwert:</span>
                          <span className="text-gray-300">24–30% Solide • &gt; 35% Zu stur ("Can't Fold")</span>
                        </div>
                        <div className="text-emerald-300 flex items-start gap-1">
                          <span className="font-bold shrink-0">💡 Praxistipp:</span>
                          <span className="text-gray-400">Ein zu hoher WTSD deutet darauf hin, dass du marginale Hände zu oft bis zum River durchcallst.</span>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* 10. Showdown Win (W$SD) */}
                  <div className="relative group hover:z-40 bg-gray-900/90 hover:bg-gray-900 border border-gray-800/90 hover:border-gray-700 !px-3 !py-2 rounded-xl shadow-sm transition-all flex flex-col justify-between">
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-[10px] font-bold text-gray-400 uppercase tracking-wider truncate">Showdown Win</span>
                      <span className="text-[10px] text-gray-500 group-hover:text-blue-400 transition-colors shrink-0 cursor-help" title="Details anzeigen">ⓘ</span>
                    </div>
                    <div className="text-xl sm:text-2xl font-black leading-tight my-0.5 text-teal-400">
                      {analytics.wsd}%
                    </div>
                    <span className="text-[10px] text-gray-500 truncate leading-none">
                      {analytics.heroShowdownsWon}/{analytics.heroShowdowns} Showdowns
                    </span>

                    {/* Tooltip */}
                    <div className="absolute z-50 pointer-events-none group-hover:pointer-events-auto opacity-0 group-hover:opacity-100 transition-all duration-150 top-full mt-1.5 left-0 sm:left-0 lg:left-1/2 lg:-translate-x-1/2 w-64 sm:w-72 bg-[#12141c] border border-gray-700/90 rounded-xl p-3 shadow-2xl shadow-black/95 text-left backdrop-blur-md">
                      <div className="flex items-center justify-between gap-2 mb-1.5 pb-1.5 border-b border-gray-800">
                        <span className="font-bold text-white text-xs flex items-center gap-1.5">🏆 W$SD (Won at Showdown)</span>
                        <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-teal-950/80 text-teal-300 border border-teal-800/60 uppercase tracking-wider">Erfolg</span>
                      </div>
                      <p className="text-[11px] text-gray-300 leading-relaxed mb-2">
                        Wie viele der von dir erreichten Showdowns du tatsächlich für dich entscheiden konntest.
                      </p>
                      <div className="bg-black/60 rounded-lg p-2 border border-gray-800/80 space-y-1 text-[10px]">
                        <div className="text-amber-300 flex items-start gap-1">
                          <span className="font-bold shrink-0">🎯 Richtwert:</span>
                          <span className="text-gray-300">50–60% Gesund • &lt; 45% Schwache River-Selektion</span>
                        </div>
                        <div className="text-emerald-300 flex items-start gap-1">
                          <span className="font-bold shrink-0">💡 Praxistipp:</span>
                          <span className="text-gray-400">Werte unter 50% bedeuten meist, dass du am River zu viele gegnerische Value-Bets bezahlst.</span>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* 11. Blind Steal */}
                  <div className="relative group hover:z-40 bg-gray-900/90 hover:bg-gray-900 border border-gray-800/90 hover:border-gray-700 !px-3 !py-2 rounded-xl shadow-sm transition-all flex flex-col justify-between">
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-[10px] font-bold text-gray-400 uppercase tracking-wider truncate">Blind Steal</span>
                      <span className="text-[10px] text-gray-500 group-hover:text-blue-400 transition-colors shrink-0 cursor-help" title="Details anzeigen">ⓘ</span>
                    </div>
                    <div className="text-xl sm:text-2xl font-black leading-tight my-0.5 text-lime-400">
                      {analytics.stealRatio}%
                    </div>
                    <span className="text-[10px] text-gray-500 truncate leading-none">
                      {analytics.stealCount}/{analytics.stealOpportunities} Steal-Spots
                    </span>

                    {/* Tooltip */}
                    <div className="absolute z-50 pointer-events-none group-hover:pointer-events-auto opacity-0 group-hover:opacity-100 transition-all duration-150 top-full mt-1.5 right-0 sm:left-1/2 sm:-translate-x-1/2 lg:right-0 w-64 sm:w-72 bg-[#12141c] border border-gray-700/90 rounded-xl p-3 shadow-2xl shadow-black/95 text-left backdrop-blur-md">
                      <div className="flex items-center justify-between gap-2 mb-1.5 pb-1.5 border-b border-gray-800">
                        <span className="font-bold text-white text-xs flex items-center gap-1.5">🥷 Blind Steal % (Late Position)</span>
                        <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-lime-950/80 text-lime-300 border border-lime-800/60 uppercase tracking-wider">Position</span>
                      </div>
                      <p className="text-[11px] text-gray-300 leading-relaxed mb-2">
                        Wie oft du aus Cutoff (CO), Button (BTN) oder Small Blind (SB) geraist hast, wenn vor dir alle Spieler gefoldet haben.
                      </p>
                      <div className="bg-black/60 rounded-lg p-2 border border-gray-800/80 space-y-1 text-[10px]">
                        <div className="text-amber-300 flex items-start gap-1">
                          <span className="font-bold shrink-0">🎯 Richtwert:</span>
                          <span className="text-gray-300">30–45% im Turnierspiel</span>
                        </div>
                        <div className="text-emerald-300 flex items-start gap-1">
                          <span className="font-bold shrink-0">💡 Praxistipp:</span>
                          <span className="text-gray-400">In mittleren und späten Blind-Levels unerlässlich, um deinen Chip-Stack ohne Showdown aufzubauen.</span>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* 12. Net Chip Swing */}
                  <div className="relative group hover:z-40 bg-gray-900/90 hover:bg-gray-900 border border-gray-800/90 hover:border-gray-700 !px-3 !py-2 rounded-xl shadow-sm transition-all flex flex-col justify-between">
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-[10px] font-bold text-gray-400 uppercase tracking-wider truncate">Turnier-Bilanz</span>
                      <span className="text-[10px] text-gray-500 group-hover:text-blue-400 transition-colors shrink-0 cursor-help" title="Details anzeigen">ⓘ</span>
                    </div>
                    <div className={`text-xl sm:text-2xl font-black leading-tight my-0.5 ${analytics.netChips >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                      {analytics.netChips >= 0 ? '+' : ''}${analytics.netChips.toLocaleString()}
                    </div>
                    <span className="text-[10px] text-gray-500 truncate leading-none">
                      Start: ${analytics.startingChips.toLocaleString()}
                    </span>

                    {/* Tooltip */}
                    <div className="absolute z-50 pointer-events-none group-hover:pointer-events-auto opacity-0 group-hover:opacity-100 transition-all duration-150 top-full mt-1.5 right-0 w-64 sm:w-72 bg-[#12141c] border border-gray-700/90 rounded-xl p-3 shadow-2xl shadow-black/95 text-left backdrop-blur-md">
                      <div className="flex items-center justify-between gap-2 mb-1.5 pb-1.5 border-b border-gray-800">
                        <span className="font-bold text-white text-xs flex items-center gap-1.5">📈 Net Chip Swing</span>
                        <span className={`text-[9px] font-bold px-1.5 py-0.5 rounded uppercase tracking-wider border ${
                          analytics.netChips >= 0 ? 'bg-emerald-950/80 text-emerald-300 border-emerald-800/60' : 'bg-rose-950/80 text-rose-300 border-rose-800/60'
                        }`}>
                          Bilanz
                        </span>
                      </div>
                      <p className="text-[11px] text-gray-300 leading-relaxed mb-2">
                        Der absolute Netto-Gewinn oder Verlust deines Chip-Stacks über das gesamte Turnier im Vergleich zum Startstack.
                      </p>
                      <div className="bg-black/60 rounded-lg p-2 border border-gray-800/80 space-y-1 text-[10px]">
                        <div className="text-amber-300 flex items-start gap-1">
                          <span className="font-bold shrink-0">🎯 Ziel:</span>
                          <span className="text-gray-300">Positiver Saldo bzw. Turniersieg / ITM-Platzierung</span>
                        </div>
                        <div className="text-emerald-300 flex items-start gap-1">
                          <span className="font-bold shrink-0">💡 Praxistipp:</span>
                          <span className="text-gray-400">Vergleiche den Chip-Gewinn mit deiner Accuracy: Gutes Spiel setzt sich über viele Hände mathematisch durch.</span>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* Main Content: 50% / 25% / 25% Layout: Chart & Stats (50%), Important Hands (25%), Blunders (25%) */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                
                {/* Column 1 (Left 50%): Tournament Trajectory & Street / Quality Stats */}
                <div className="lg:col-span-6 !space-y-4 flex flex-col">
                  
                  {/* Tournament Trajectory Chart */}
                  <div className="bg-gray-900 border border-gray-800 !p-4 rounded-2xl shadow-xl !space-y-2.5">
                    <div className="flex flex-wrap justify-between items-center gap-2">
                      <div>
                        <h3 className="text-base font-bold text-white flex items-center gap-1.5">
                          📈 Tournament Trajectory
                        </h3>
                        <p className="text-[11px] text-gray-400">
                          Entwicklung bis Turnierende. Klick auf Datenpunkt öffnet Replay.
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <div className="text-[10px] text-gray-400 bg-black/40 !px-2 !py-0.5 rounded-lg border border-gray-800 flex items-center gap-2">
                          <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-blue-500 inline-block"></span> Stack</span>
                          <span className="flex items-center gap-1"><span className="w-3 h-0.5 bg-red-500 inline-block"></span> KO</span>
                          <span className="flex items-center gap-1"><span className="w-3 h-0.5 bg-amber-500 inline-block"></span> Blinds</span>
                          <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-rose-500 inline-block"></span> Loss</span>
                        </div>
                        <div className="text-xs text-gray-300 font-mono bg-black/50 !px-2.5 !py-1 rounded-lg border border-gray-800">
                          Peak: <b className="text-emerald-400">${Math.max(...analytics.chipHistory.map(c => c.chips))}</b>
                        </div>
                      </div>
                    </div>

                    {/* SVG Interactive Line Chart (Compact height so chart fits viewport) */}
                    <div className="h-60 lg:h-64 w-full relative">
                      {(() => {
                        const data = analytics.chipHistory;
                        if (data.length <= 1) {
                          return <div className="h-full flex items-center justify-center text-gray-500 text-sm">Zu wenige Hände</div>;
                        }
                        const maxChips = Math.max(...data.map(d => d.chips), 1000);
                        const minChips = 0;
                        const width = 900;
                        const height = 300;
                        const padding = { top: 35, right: 35, bottom: 45, left: 55 };

                        const getX = (idx: number) => padding.left + (idx / Math.max(1, data.length - 1)) * (width - padding.left - padding.right);
                        const getY = (val: number) => height - padding.bottom - ((val - minChips) / Math.max(1, maxChips - minChips)) * (height - padding.top - padding.bottom);

                        const points = data.map((d, idx) => `${getX(idx)},${getY(d.chips)}`).join(' ');
                        const fillPoints = `${getX(0)},${height - padding.bottom} ${points} ${getX(data.length - 1)},${height - padding.bottom}`;

                        const activeHandNum = hoveredMistakeHand ?? hoveredChartHand;
                        const activePoint = activeHandNum !== null ? data.find(d => d.hand === activeHandNum) : null;
                        const activeIdx = activePoint ? data.findIndex(d => d.hand === activePoint.hand) : -1;

                        return (
                          <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-full overflow-visible select-none">
                            <defs>
                              <linearGradient id="chipGradient" x1="0" y1="0" x2="0" y2="1">
                                <stop offset="0%" stopColor="#3b82f6" stopOpacity="0.4" />
                                <stop offset="100%" stopColor="#3b82f6" stopOpacity="0.0" />
                              </linearGradient>
                            </defs>

                            {/* Horizontal Grid lines */}
                            {[0, 0.25, 0.5, 0.75, 1].map((ratio, i) => {
                              const val = Math.round(maxChips * ratio);
                              const y = getY(val);
                              return (
                                <g key={i}>
                                  <line
                                    x1={padding.left}
                                    y1={y}
                                    x2={width - padding.right}
                                    y2={y}
                                    stroke="#1f2937"
                                    strokeDasharray="4 4"
                                    strokeWidth="1"
                                  />
                                  <text
                                    x={padding.left - 8}
                                    y={y + 4}
                                    textAnchor="end"
                                    fill="#6b7280"
                                    fontSize="10"
                                    fontFamily="monospace"
                                  >
                                    ${val}
                                  </text>
                                </g>
                              );
                            })}

                            {/* Vertical Amber Lines & Badges for Blind Increases */}
                            {data.map((d, idx) => {
                              if (!d.blindIncrease) return null;
                              const bx = getX(idx);
                              return (
                                <g key={`blind-line-${idx}`} pointerEvents="none">
                                  <line
                                    x1={bx}
                                    y1={padding.top - 12}
                                    x2={bx}
                                    y2={height - padding.bottom}
                                    stroke="#f59e0b"
                                    strokeWidth="1.5"
                                    strokeDasharray="3 3"
                                    opacity="0.85"
                                  />
                                  {/* Small Badge / Label under the line */}
                                  <rect
                                    x={bx - 25}
                                    y={height - padding.bottom + 6}
                                    width="50"
                                    height="17"
                                    rx="4"
                                    fill="#1c1917"
                                    stroke="#f59e0b"
                                    strokeWidth="1"
                                  />
                                  <text
                                    x={bx}
                                    y={height - padding.bottom + 18}
                                    textAnchor="middle"
                                    fontSize="9"
                                    fontFamily="monospace"
                                    fontWeight="bold"
                                    fill="#f59e0b"
                                  >
                                    {d.blindIncrease}
                                  </text>
                                </g>
                              );
                            })}

                            {/* Vertical Red Lines for Eliminations / KOs */}
                            {data.map((d, idx) => {
                              if (d.eliminations.length === 0) return null;
                              const lx = getX(idx);
                              return (
                                <g key={`ko-line-${idx}`} pointerEvents="none">
                                  <line
                                    x1={lx}
                                    y1={padding.top - 10}
                                    x2={lx}
                                    y2={height - padding.bottom}
                                    stroke="#ef4444"
                                    strokeWidth="1.5"
                                    strokeDasharray="4 3"
                                    opacity="0.85"
                                  />
                                </g>
                              );
                            })}

                            {/* Gradient Area under line */}
                            <polygon points={fillPoints} fill="url(#chipGradient)" />

                            {/* Main Trajectory Line */}
                            <polyline
                              fill="none"
                              stroke="#3b82f6"
                              strokeWidth="2.5"
                              strokeLinecap="round"
                              strokeLinejoin="round"
                              points={points}
                            />

                            {/* Interactive Data Points & Hover Targets */}
                            {data.map((d, idx) => {
                              const x = getX(idx);
                              const y = getY(d.chips);
                              const hasMistake = !!d.mistakeRating;

                              return (
                                <g key={idx} className="cursor-pointer">
                                  {/* Invisible larger hover hit area */}
                                  <circle
                                    cx={x}
                                    cy={y}
                                    r={14}
                                    fill="transparent"
                                    onMouseEnter={() => setHoveredChartHand(d.hand)}
                                    onMouseLeave={() => setHoveredChartHand(null)}
                                    onClick={() => {
                                      if (d.hand > 0) {
                                        setSelectedHandNumber(d.hand);
                                        jumpToStreet('preflop');
                                        setActiveTab('hands');
                                      }
                                    }}
                                  />

                                  {/* Base Point Dot */}
                                  <circle
                                    cx={x}
                                    cy={y}
                                    r={hasMistake ? 4.5 : 3}
                                    fill={hasMistake ? '#f43f5e' : '#3b82f6'}
                                    stroke="#111827"
                                    strokeWidth="1.5"
                                    pointerEvents="none"
                                  />
                                </g>
                              );
                            })}

                            {/* Foreground Active Point Highlight (Always on top of all other points & lines) */}
                            {activeIdx >= 0 && activePoint && (() => {
                              const ax = getX(activeIdx);
                              const ay = getY(activePoint.chips);
                              const isMistake = !!activePoint.mistakeRating;
                              return (
                                <g pointerEvents="none">
                                  <circle
                                    cx={ax}
                                    cy={ay}
                                    r={9.5}
                                    fill="none"
                                    stroke={isMistake ? '#f43f5e' : '#60a5fa'}
                                    strokeWidth="2"
                                  />
                                  <circle
                                    cx={ax}
                                    cy={ay}
                                    r={6.5}
                                    fill={isMistake ? '#f43f5e' : '#60a5fa'}
                                    stroke="#ffffff"
                                    strokeWidth="2"
                                  />
                                </g>
                              );
                            })()}

                            {/* Tooltip */}
                            {activeIdx >= 0 && activePoint && (() => {
                              const px = getX(activeIdx);
                              const py = getY(activePoint.chips);
                              const tooltipY = Math.max(5, py - 52);
                              const tooltipX = Math.max(85, Math.min(width - 95, px));

                              const hasExtra = activePoint.eliminations.length > 0 || !!activePoint.mistakeRating;
                              const tooltipH = hasExtra ? 50 : 38;

                              return (
                                <g pointerEvents="none" className="transition-all duration-100">
                                  <rect
                                    x={tooltipX - 75}
                                    y={tooltipY}
                                    width="150"
                                    height={tooltipH}
                                    rx="8"
                                    fill="#090a0f"
                                    stroke={activePoint.mistakeRating ? '#f43f5e' : activePoint.eliminations.length > 0 ? '#eab308' : '#3b82f6'}
                                    strokeWidth="1.5"
                                  />
                                  <text x={tooltipX} y={tooltipY + 15} textAnchor="middle" fill="#ffffff" fontSize="11" fontWeight="bold">
                                    {activePoint.hand === 0 ? 'Start' : `Hand #${activePoint.hand}`}
                                    <tspan fill="#60a5fa" dx="6">${activePoint.chips}</tspan>
                                    {activePoint.diff !== 0 && (
                                      <tspan fill={activePoint.diff > 0 ? '#34d399' : '#f87171'} dx="4">
                                        ({activePoint.diff > 0 ? `+${activePoint.diff}` : activePoint.diff})
                                      </tspan>
                                    )}
                                  </text>
                                  {activePoint.eliminations.length > 0 && (
                                    <text x={tooltipX} y={tooltipY + 29} textAnchor="middle" fill="#facc15" fontSize="9" fontWeight="bold">
                                      💀 {activePoint.eliminations.join(', ')} raus!
                                    </text>
                                  )}
                                  {activePoint.mistakeRating && (
                                    <text x={tooltipX} y={tooltipY + (activePoint.eliminations.length > 0 ? 41 : 29)} textAnchor="middle" fill="#f87171" fontSize="9" fontWeight="bold">
                                      🚨 {activePoint.mistakeRating.toUpperCase()} (Verlust)
                                    </text>
                                  )}
                                  {!hasExtra && (
                                    <text x={tooltipX} y={tooltipY + 29} textAnchor="middle" fill="#9ca3af" fontSize="9">
                                      {activePoint.hand > 0 ? 'Klicken für Replay ↗' : ''}
                                    </text>
                                  )}
                                </g>
                              );
                            })()}
                          </svg>
                        );
                      })()}
                    </div>
                  </div>

                  {/* Street Accuracy & Quality Breakdown side-by-side in Column 1 */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {/* Street Accuracy */}
                    <div className="bg-gray-900 border border-gray-800 !p-4 rounded-2xl shadow">
                      <h4 className="text-xs font-bold text-white uppercase tracking-wider !mb-1">Street Accuracy</h4>
                      <p className="text-[11px] text-gray-400 !mb-3">Trefferquote nach Streets</p>
                      <div className="!space-y-2.5">
                        {analytics.streetStats.map(s => (
                          <div key={s.street}>
                            <div className="flex justify-between text-xs font-semibold !mb-1">
                              <span className="capitalize text-gray-300">{s.street}</span>
                              <span className="text-gray-400 font-mono text-[11px]">
                                {s.accuracy !== null ? `${s.accuracy}% (${s.optimal}/${s.total})` : '—'}
                              </span>
                            </div>
                            <div className="w-full h-1.5 bg-gray-800 rounded-full overflow-hidden">
                              <div 
                                className={`h-full rounded-full transition-all ${
                                  (s.accuracy || 0) >= 80 ? 'bg-emerald-500' :
                                  (s.accuracy || 0) >= 60 ? 'bg-amber-500' : 'bg-rose-500'
                                }`}
                                style={{ width: `${s.accuracy || 0}%` }}
                              />
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>

                    {/* Quality Breakdown */}
                    <div className="bg-gray-900 border border-gray-800 !p-4 rounded-2xl shadow">
                      <div className="flex items-center justify-between !mb-1">
                        <h4 className="text-xs font-bold text-white uppercase tracking-wider">Quality Breakdown</h4>
                        <div className="flex bg-black/40 rounded-lg !p-0.5 border border-gray-800 text-[10px]">
                          <button
                            onClick={() => setBreakdownMode('hands')}
                            className={`!px-2 !py-0.5 rounded font-bold transition-colors cursor-pointer ${
                              breakdownMode === 'hands' ? 'bg-blue-600 text-white' : 'text-gray-400 hover:text-white'
                            }`}
                          >
                            Hände ({analytics.totalHands})
                          </button>
                          <button
                            onClick={() => setBreakdownMode('decisions')}
                            className={`!px-2 !py-0.5 rounded font-bold transition-colors cursor-pointer ${
                              breakdownMode === 'decisions' ? 'bg-blue-600 text-white' : 'text-gray-400 hover:text-white'
                            }`}
                          >
                            Decisions ({analytics.totalDecisions})
                          </button>
                        </div>
                      </div>
                      <p className="text-[11px] text-gray-400 !mb-3">
                        {breakdownMode === 'hands' 
                          ? `Einstufung aller ${analytics.totalHands} Hände (nach kritischster Aktion)` 
                          : `Einstufung aller ${analytics.totalDecisions} Entscheidungen über alle Streets`}
                      </p>
                      <div className="grid grid-cols-3 gap-2 text-center">
                        <div className="bg-emerald-950/40 border border-emerald-800/40 !p-2 rounded-lg">
                          <div className="text-base font-black text-emerald-400">
                            {breakdownMode === 'hands' ? analytics.handOptimal : analytics.optimal}
                          </div>
                          <div className="text-[9px] uppercase font-bold text-emerald-300">Optimal</div>
                        </div>
                        <div className="bg-green-950/40 border border-green-800/40 !p-2 rounded-lg">
                          <div className="text-base font-black text-green-400">
                            {breakdownMode === 'hands' ? analytics.handGood : analytics.good}
                          </div>
                          <div className="text-[9px] uppercase font-bold text-green-300">Good</div>
                        </div>
                        <div className="bg-amber-950/40 border border-amber-800/40 !p-2 rounded-lg">
                          <div className="text-base font-black text-amber-400">
                            {breakdownMode === 'hands' ? analytics.handAcceptable : analytics.acceptable}
                          </div>
                          <div className="text-[9px] uppercase font-bold text-amber-300">Accept.</div>
                        </div>
                        <div className="bg-orange-950/40 border border-orange-800/40 !p-2 rounded-lg">
                          <div className="text-base font-black text-orange-400">
                            {breakdownMode === 'hands' ? analytics.handSuboptimal : analytics.suboptimal}
                          </div>
                          <div className="text-[9px] uppercase font-bold text-orange-300">Subopt.</div>
                        </div>
                        <div className="bg-rose-950/40 border border-rose-800/40 !p-2 rounded-lg">
                          <div className="text-base font-black text-rose-400">
                            {breakdownMode === 'hands' ? analytics.handMistake : analytics.mistake}
                          </div>
                          <div className="text-[9px] uppercase font-bold text-rose-300">Mistake</div>
                        </div>
                        <div className="bg-red-950/60 border border-red-700/60 !p-2 rounded-lg">
                          <div className="text-base font-black text-red-500">
                            {breakdownMode === 'hands' ? analytics.handBlunder : analytics.blunder}
                          </div>
                          <div className="text-[9px] uppercase font-bold text-red-400">Blunder</div>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Tournament AI Coach Summary Card */}
                  <div className="bg-gray-900 border border-purple-900/40 !p-5 rounded-2xl shadow-xl flex flex-col relative overflow-hidden transition-all hover:border-purple-700/60">
                    <div className="flex items-start justify-between gap-3 !mb-3 border-b border-gray-800/80 !pb-3">
                      <div className="flex items-center gap-2.5">
                        <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-indigo-500 to-purple-600 flex items-center justify-center text-base shadow-sm shrink-0">
                          🏆
                        </div>
                        <div>
                          <div className="flex items-center gap-2">
                            <h4 className="text-xs font-black text-white uppercase tracking-wider">
                              KI-Turnieranalyse & Spielstil-Coach
                            </h4>
                            <span className="bg-purple-950/80 text-purple-300 text-[10px] font-bold !px-2 !py-0.5 rounded-full border border-purple-800/60">
                              Gemini AI
                            </span>
                          </div>
                          <p className="text-[11px] text-gray-400 mt-0.5">
                            Ganzheitliche Bewertung deiner Stärken, Leaks & Entwicklung im Vergleich zu früheren Turnieren
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        {tournamentAISummary && (
                          <button
                            onClick={() => handleGenerateTournamentSummary()}
                            disabled={isTournamentAILoading}
                            className="bg-gray-800 hover:bg-gray-700 text-gray-300 hover:text-white text-[11px] font-bold !px-2.5 !py-1 rounded-lg border border-gray-700 transition-colors disabled:opacity-50 cursor-pointer flex items-center gap-1"
                            title="Analyse neu generieren"
                          >
                            <span>🔄</span>
                            <span>Neu analysieren</span>
                          </button>
                        )}
                        <button
                          onClick={() => setIsTournamentAIModalOpen(true)}
                          className="bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-500 hover:to-indigo-500 text-white text-xs font-bold !px-3 !py-1.5 rounded-lg shadow-md transition-all flex items-center gap-1.5 cursor-pointer"
                        >
                          <span>💬</span>
                          <span>Chat öffnen</span>
                        </button>
                      </div>
                    </div>

                    {/* Content / States */}
                    {isTournamentAILoading ? (
                      <div className="bg-black/30 border border-purple-900/30 rounded-xl !p-6 flex flex-col items-center justify-center text-center text-purple-300">
                        <div className="w-6 h-6 border-2 border-purple-400 border-t-transparent rounded-full animate-spin !mb-3"></div>
                        <div className="text-xs font-bold text-white mb-1">Coach analysiert das gesamte Turnier...</div>
                        <div className="text-[11px] text-gray-400 max-w-sm">
                          Muster, Street-Accuracies, Leaks und historische Vergleiche werden ausgewertet.
                        </div>
                      </div>
                    ) : tournamentAIError ? (
                      <div className="bg-rose-950/40 border border-rose-800/50 rounded-xl !p-4 flex items-center justify-between text-xs text-rose-300">
                        <div>
                          <div className="font-bold text-rose-200 mb-0.5">Analyse nicht verfügbar</div>
                          <div className="text-[11px]">{tournamentAIError}</div>
                        </div>
                        <button
                          onClick={() => handleGenerateTournamentSummary()}
                          className="bg-rose-900/60 hover:bg-rose-800 text-white font-bold !px-3 !py-1.5 rounded-lg text-xs transition-colors cursor-pointer shrink-0 ml-3"
                        >
                          Erneut versuchen
                        </button>
                      </div>
                    ) : tournamentAISummary ? (
                      <div 
                        onClick={() => setIsTournamentAIModalOpen(true)}
                        className="group bg-black/40 hover:bg-black/60 border border-gray-800 hover:border-purple-800/60 rounded-xl !p-4 cursor-pointer transition-all flex flex-col gap-2"
                      >
                        <div className="max-h-[360px] overflow-y-auto text-xs text-gray-200 leading-relaxed pr-2">
                          <MarkdownRenderer content={tournamentAISummary} />
                        </div>
                        <div className="pt-2 border-t border-gray-800/80 flex items-center justify-between text-[11px] text-purple-300 group-hover:text-purple-200">
                          <span className="flex items-center gap-1.5">
                            <span>💡</span>
                            <span>Klicke hier für den interaktiven Chat mit dem KI-Coach zu deinen Leaks & Fragen.</span>
                          </span>
                          <span className="font-bold flex items-center gap-1">
                            <span>Chat starten</span>
                            <span>↗</span>
                          </span>
                        </div>
                      </div>
                    ) : (
                      <div className="bg-black/25 border border-gray-800 rounded-xl !p-5 flex items-center justify-between gap-4">
                        <div>
                          <h5 className="text-xs font-bold text-white mb-1">
                            Ganzheitliche KI-Turnieranalyse anfordern
                          </h5>
                          <p className="text-[11px] text-gray-400">
                            Erhalte eine strukturierte Übersicht deiner Stärken, wiederkehrenden Fehlerquellen und deinen Fortschritt im Vergleich zu früheren Turnieren.
                          </p>
                        </div>
                        <button
                          onClick={() => handleGenerateTournamentSummary()}
                          className="bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-500 hover:to-indigo-500 text-white text-xs font-bold !px-4 !py-2 rounded-xl shadow-lg transition-all flex items-center gap-1.5 shrink-0 cursor-pointer"
                        >
                          <span>✨</span>
                          <span>Analyse generieren</span>
                        </button>
                      </div>
                    )}
                  </div>
                </div>

                {/* Column 2 (Center 25%): Important Hands */}
                <div className="lg:col-span-3 relative min-h-[500px] lg:min-h-0">
                  <div className="h-full lg:absolute lg:inset-0 bg-gray-900 border border-gray-800 !p-5 rounded-2xl shadow-xl flex flex-col">
                    <div className="!mb-3.5 border-b border-gray-800 !pb-2.5 shrink-0">
                      <h3 className="text-sm font-black text-white flex items-center gap-1.5 uppercase tracking-wider">
                        <span>🔥</span> Important Hands ({analytics.importantHands.length})
                      </h3>
                      <p className="text-[11px] text-gray-400 mt-0.5">
                        Key hands: Big pots, swings, bluffs & knockouts.
                      </p>
                    </div>

                    <div className="flex-1 min-h-0 overflow-y-auto !space-y-3 !p-2">
                      {analytics.importantHands.length > 0 ? (
                        analytics.importantHands.map((item, idx) => (
                          <div
                            key={idx}
                            onMouseEnter={() => setHoveredMistakeHand(item.handNumber)}
                            onMouseLeave={() => setHoveredMistakeHand(null)}
                            onClick={() => {
                              setSelectedHandNumber(item.handNumber);
                              jumpToStreet('preflop');
                              setActiveTab('hands');
                            }}
                            className={`border !p-3.5 rounded-xl cursor-pointer transition-all group ${
                              hoveredMistakeHand === item.handNumber || hoveredChartHand === item.handNumber
                                ? 'relative z-20 bg-amber-950/40 border-amber-500 ring-2 ring-amber-500 shadow-2xl shadow-black/80 scale-[1.01]'
                                : 'relative z-0 bg-black/40 border-gray-800 hover:border-amber-500/70 hover:bg-black/60 shadow-md'
                            }`}
                          >
                            <div className="flex justify-between items-center !mb-1.5">
                              <div className="flex items-center gap-2">
                                <span className="font-bold text-white text-sm group-hover:text-amber-400 transition-colors">
                                  Hand #{item.handNumber}
                                </span>
                                <span className="text-xs font-mono text-gray-400 bg-gray-900 !px-2 !py-0.5 rounded border border-gray-800">
                                  Pot: ${item.pot}
                                </span>
                              </div>

                              <span className={`text-xs font-black font-mono !px-2 !py-0.5 rounded ${
                                item.swing > 0 
                                  ? 'bg-emerald-950 text-emerald-400 border border-emerald-800' 
                                  : item.swing < 0 
                                  ? 'bg-rose-950 text-rose-400 border border-rose-800'
                                  : 'bg-gray-800 text-gray-300'
                              }`}>
                                {item.swing > 0 ? `+${item.swing}` : item.swing} Chips
                              </span>
                            </div>

                            {/* Tags badges */}
                            <div className="flex flex-wrap gap-1 !mb-2">
                              {item.tags.map((t, ti) => (
                                <span key={ti} className={`text-[10px] !px-1.5 !py-0.5 rounded font-bold border ${t.color}`}>
                                  {t.label}
                                </span>
                              ))}
                            </div>

                            {/* Cards Preview */}
                            <div className="flex items-center justify-between !mb-2 text-xs bg-black/50 !p-1.5 rounded-lg border border-gray-800/80">
                              <div className="flex items-center gap-1.5">
                                <span className="text-gray-400 text-[10px] uppercase font-bold">Hole Cards:</span>
                                <div className="flex gap-1 font-mono font-bold text-xs">
                                  {item.heroCards.length > 0 ? (
                                    item.heroCards.map((c, ci) => (
                                      <span key={ci} className={c.suit === 'hearts' || c.suit === 'diamonds' ? 'text-rose-400' : 'text-slate-200'}>
                                        {c.rank}{c.suit === 'hearts' ? '♥' : c.suit === 'diamonds' ? '♦' : c.suit === 'clubs' ? '♣' : '♠'}
                                      </span>
                                    ))
                                  ) : (
                                    <span className="text-gray-500">—</span>
                                  )}
                                </div>
                              </div>

                              {item.boardCards.length > 0 && (
                                <div className="flex items-center gap-1 font-mono text-[11px] text-gray-300">
                                  <span className="text-gray-500 text-[10px] uppercase font-bold">Board:</span>
                                  {item.boardCards.map((c, ci) => (
                                    <span key={ci} className={c.suit === 'hearts' || c.suit === 'diamonds' ? 'text-rose-400' : 'text-slate-300'}>
                                      {c.rank}
                                    </span>
                                  ))}
                                </div>
                              )}
                            </div>

                            {/* Reason / Context */}
                            <p className="text-[11px] text-gray-300 bg-gray-950/70 !p-2 rounded-lg border border-gray-800/80 leading-relaxed">
                              {item.reason}
                            </p>

                            <div className="text-right !mt-1.5">
                              <span className="text-[10px] text-amber-400 font-bold group-hover:underline flex items-center justify-end gap-1">
                                Replay dieser Hand starten →
                              </span>
                            </div>
                          </div>
                        ))
                      ) : (
                        <div className="text-center !py-12 bg-black/20 rounded-2xl border border-gray-800/80 !p-6">
                          <span className="text-3xl block !mb-2">🃏</span>
                          <h5 className="font-bold text-gray-300 text-sm">Keine besonderen Hände</h5>
                          <p className="text-xs text-gray-400 !mt-1">In diesem Turnier gab es keine außergewöhnlichen Chip-Swings oder Bluffs.</p>
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                {/* Column 3 (Right 25%): Mistakes & Blunders */}
                <div className="lg:col-span-3 relative min-h-[500px] lg:min-h-0">
                  <div className="h-full lg:absolute lg:inset-0 bg-gray-900 border border-gray-800 !p-5 rounded-2xl shadow-xl flex flex-col">
                    <div className="!mb-3.5 border-b border-gray-800 !pb-2.5 shrink-0">
                      <h3 className="text-sm font-black text-white flex items-center gap-1.5 uppercase tracking-wider">
                        <span>🚨</span> Mistakes & Blunders ({analytics.mistakeDecisions.length})
                      </h3>
                      <p className="text-[11px] text-gray-400 mt-0.5">
                        Suboptimal, mistake & blunder decisions.
                      </p>
                    </div>

                    <div className="flex-1 min-h-0 overflow-y-auto !space-y-3 !p-2">
                      {analytics.mistakeDecisions.length > 0 ? (
                        analytics.mistakeDecisions.map((m, idx) => (
                          <div
                            key={idx}
                            onMouseEnter={() => setHoveredMistakeHand(m.handNumber)}
                            onMouseLeave={() => setHoveredMistakeHand(null)}
                            onClick={() => {
                              setSelectedHandNumber(m.handNumber);
                              jumpToStreet(m.street as any);
                              setActiveTab('hands');
                            }}
                            className={`border !p-3.5 rounded-xl cursor-pointer transition-all group ${
                              hoveredMistakeHand === m.handNumber || hoveredChartHand === m.handNumber
                                ? 'relative z-20 bg-rose-950/40 border-rose-500 ring-2 ring-rose-500 shadow-2xl shadow-black/80 scale-[1.01]'
                                : 'relative z-0 bg-black/40 border-rose-900/40 hover:border-rose-500/80 hover:bg-black/60 shadow-md'
                            }`}
                          >
                            <div className="flex justify-between items-center !mb-1.5">
                              <div className="flex items-center gap-2">
                                <span className="font-bold text-white text-sm group-hover:text-blue-400 transition-colors">
                                  Hand #{m.handNumber}
                                </span>
                                <span className="text-[10px] font-mono uppercase bg-gray-800 text-gray-300 !px-2 !py-0.5 rounded border border-gray-700">
                                  {m.street}
                                </span>
                              </div>

                              <span className={`text-[10px] !px-2 !py-0.5 rounded font-black uppercase ${
                                m.analysis?.rating === 'blunder' 
                                  ? 'bg-rose-950 text-rose-400 border border-rose-800' 
                                  : 'bg-orange-950 text-orange-400 border border-orange-800'
                              }`}>
                                {m.analysis?.rating} ({m.analysis?.ratingScore || 0}/100)
                              </span>
                            </div>

                            {/* Hand Cards & Action Context */}
                            <div className="flex items-center justify-between !mb-1.5 text-xs">
                              <div className="flex items-center gap-1.5 font-mono">
                                <span className="text-gray-400 text-[11px]">Deine Aktion:</span>
                                <span className="font-bold text-rose-400 capitalize">
                                  {m.action?.action} {m.invested > 0 ? `$${m.invested}` : ''}
                                </span>
                              </div>

                              {m.invested > 0 && (
                                <span className="text-[10px] font-bold text-amber-400 bg-black/50 !px-2 !py-0.5 rounded border border-gray-800">
                                  Investiert: ${m.invested}
                                </span>
                              )}
                            </div>

                            <div className="text-[11px] font-mono text-emerald-400 !mb-1.5">
                              Beste Aktion: <b className="capitalize">{m.analysis?.optimalAction}</b>
                            </div>

                            <p className="text-[11px] text-gray-300 bg-gray-950/70 !p-2 rounded-lg border border-gray-800/80 leading-relaxed line-clamp-2">
                              {m.analysis?.explanation}
                            </p>

                            <div className="text-right !mt-1.5">
                              <span className="text-[10px] text-blue-400 font-bold group-hover:underline flex items-center justify-end gap-1">
                                Replay dieser Hand ansehen →
                              </span>
                            </div>
                          </div>
                        ))
                      ) : (
                        <div className="text-center !py-12 bg-black/20 rounded-2xl border border-gray-800/80 !p-6">
                          <span className="text-3xl block !mb-2">🏆</span>
                          <h5 className="font-bold text-emerald-400 text-sm">Keine gravierenden Fehler!</h5>
                          <p className="text-xs text-gray-400 !mt-1">Du hast in diesem Turnier keine groben Schnitzer oder Blunder gemacht.</p>
                        </div>
                      )}
                    </div>
                  </div>
                </div>

              </div>

            </div>
          )}
        </div>
      )}

      {/* AI Coach Chat Modal */}
      {currentHand && (
        <AICoachModal
          hand={currentHand}
          tournament={tournament}
          activeDecision={activeStreetDecision}
          isOpen={isAICoachOpen}
          onClose={() => setIsAICoachOpen(false)}
        />
      )}

      {/* Tournament AI Coach Chat Modal */}
      {tournament && (
        <TournamentAICoachModal
          tournament={tournament}
          allTournaments={allSavedTournaments}
          isOpen={isTournamentAIModalOpen}
          onClose={() => setIsTournamentAIModalOpen(false)}
          initialSummary={tournamentAISummary}
        />
      )}

    </div>
  );
};
